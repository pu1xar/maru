// The file reads of the Files panel (DESIGN.md 6e), as the app makes them: the web's own routes,
// `GET /api/file` (the text view of a path), `GET /api/file/tree` (one folder's listing) and
// `GET /api/file/raw` (the bytes), with the device token in `Authorization`. The URLs, the answers'
// shape and the wording of a failure are the web's (packages/shared files.ts, filePreview.logic.ts,
// fileTreeApi.logic.ts). Plain fetch and no native module, so node tests run it.
import type { FileLookup, FileView } from "../../../../packages/shared/src/files.ts";
import { fileApiUrl, fileTreeApiUrl } from "../../../../packages/shared/src/files.ts";
import { listingFromResponse, type ListingReader } from "../../../web/src/components/files/fileTreeApi.logic.ts";
import { viewFromResponse } from "../../../web/src/components/files/filePreview.logic.ts";
import { auth, type Pairing } from "./api.ts";

/** One page of the file at `path` from byte `offset` (or the folder's entries, a media or binary answer). Throws a FileFetchError for a refused read. */
export async function fetchFileView(p: Pairing, path: string, offset: number, signal?: AbortSignal, lookup?: FileLookup): Promise<FileView> {
  const res = await fetch(`${p.server}${fileApiUrl(path, offset, lookup)}`, { headers: auth(p.token), ...(signal ? { signal } : {}) });
  return viewFromResponse(res);
}

/** The reader the shared tree hook (useDirectoryEntries) takes: a folder's listing with the device token. */
export function treeReader(p: Pairing): ListingReader {
  return async (root, dir) => listingFromResponse(await fetch(`${p.server}${fileTreeApiUrl(root, dir)}`, { headers: auth(p.token) }));
}
