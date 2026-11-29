// How one folder's listing is read and worded (`GET /api/file/tree`), shared by the web's tree
// (useDirectoryEntries.ts reads it from the page's own origin) and the Android app's tree (which
// reads it with the device token). Pure, so node tests run it.
import type { FileTreeListing } from "@maru/shared";

/** Reads one folder's listing: `dir` under `root`, "" being the root itself. */
export type ListingReader = (root: string, dir: string) => Promise<FileTreeListing>;

/** The listing an answer carries, or the server's short label (with its detail) as an Error. */
export async function listingFromResponse(res: Response): Promise<FileTreeListing> {
  const body = (await res.json().catch(() => null)) as (FileTreeListing & { error?: string; detail?: string }) | null;
  if (!res.ok || !body) {
    const label = body?.error ?? `HTTP ${res.status}`;
    throw new Error(body?.detail ? `${label}: ${body.detail}` : label);
  }
  return body;
}
