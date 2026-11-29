// The file view's "Download original" (web FilePreview: a link to GET /api/file/raw with `download`): the user
// picks a folder with Android's own folder picker, and the original bytes land in a file made there. The
// download itself cannot write to the picked folder (a content URI), so it goes to the app's cache first,
// the device token in the request headers, and is then streamed into a file made in the picked folder. expo-file-system is
// already in the APK (it comes with expo), so this needs no new native code.
import { Directory, File, Paths } from "expo-file-system";
import { fileRawUrl } from "../../../../packages/shared/src/files.ts";
import { authHeaders, type Pairing } from "./api.ts";
import { mimeOfName } from "./fileDownload.logic.ts";

/** Saves the file at `path` into a folder the user picks; resolves to its name, or null when the picker is dismissed. */
export async function downloadOriginal(pairing: Pairing, path: string, name: string): Promise<string | null> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch (err) {
    // A dismissed picker rejects; anything else is a real failure.
    if (/cancel|dismiss/i.test(err instanceof Error ? err.message : String(err))) return null;
    throw err;
  }
  const temp = new File(Paths.cache, `download-${Date.now()}-${name}`);
  try {
    await File.downloadFileAsync(`${pairing.server}${fileRawUrl(path)}`, temp, { headers: authHeaders(pairing), idempotent: true });
    const target = dir.createFile(name, mimeOfName(name));
    try {
      // Chunk by chunk, so a large file is not held in memory.
      const reader = temp.readableStream().getReader();
      const writer = target.writableStream().getWriter();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          await writer.write(value);
        }
        await writer.close();
      } finally {
        reader.releaseLock();
      }
    } catch (err) {
      // Nothing is left half made in the user's folder.
      try {
        target.delete();
      } catch {
        // Already gone.
      }
      throw err;
    }
    return target.name || name;
  } finally {
    try {
      temp.delete();
    } catch {
      // The cache is cleared by the system anyway.
    }
  }
}
