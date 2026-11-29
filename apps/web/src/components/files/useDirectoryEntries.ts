// Adapted from T3 Code (https://github.com/pingdotgg/t3code), MIT License, Copyright (c) 2026 T3 Tools Inc.
// Source: apps/web/src/components/files/useDirectoryEntries.ts. The reads, the queue and the
// listings are directoryEngine.ts (shared with the Android app's tree); this hook is the page's
// owner of it: it reads from the page's own origin with GET /api/file/tree (DESIGN.md 6e) and
// commits once per animation frame, or from a timer while the page is hidden (a hidden page gets no
// frames; the timer keeps the tree current for its return).
import { fileTreeApiUrl } from "@maru/shared";
import { useEffect, useRef, useState } from "react";

import {
  createDirectoryEngine,
  emptySnapshot,
  entriesOf,
  type DirectoryEntries,
  type DirectorySnapshot,
} from "./directoryEngine.ts";
import type { TreeEntry } from "./fileTree.ts";
import { listingFromResponse, type ListingReader } from "./fileTreeApi.logic.ts";

export type { DirectoryEntries } from "./directoryEngine.ts";

const fetchListing: ListingReader = async (root, dir) => listingFromResponse(await fetch(fileTreeApiUrl(root, dir)));

function scheduleCommit(commit: () => void): () => void {
  if (typeof document !== "undefined" && document.hidden) {
    const id = window.setTimeout(commit, 0);
    return () => window.clearTimeout(id);
  }
  const id = window.requestAnimationFrame(commit);
  return () => window.cancelAnimationFrame(id);
}

export function useDirectoryEntries(
  root: string,
  options: {
    /** A folder's new listing, once it is on screen. */
    onListing: (dir: string, children: readonly TreeEntry[]) => void;
    /** Asked when a queued first read gets its turn; false skips it. */
    wanted: (dir: string) => boolean;
    /** How a folder is read; the page's own fetch when absent. */
    read?: ListingReader;
  },
): DirectoryEntries {
  const [snapshot, setSnapshot] = useState<DirectorySnapshot>(emptySnapshot);
  const opts = useRef(options);
  opts.current = options;
  const active = useRef(true);

  const [engine] = useState(() =>
    createDirectoryEngine({
      root,
      read: (r, d) => (opts.current.read ?? fetchListing)(r, d),
      active: () => active.current,
      wanted: (dir) => opts.current.wanted(dir),
      onListing: (dir, children) => opts.current.onListing(dir, children),
      publish: setSnapshot,
      schedule: scheduleCommit,
    }),
  );

  // Reads the root on mount; a read that lands after unmount is dropped.
  useEffect(() => {
    active.current = true;
    void engine.load("");
    return () => {
      active.current = false;
      engine.cancelFrame();
    };
  }, [engine]);

  return entriesOf(snapshot, engine);
}
