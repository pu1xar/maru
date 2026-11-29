// The Files panel's tree reads, as a hook: the web's reading engine (components/files/directoryEngine.ts:
// one listing per folder, four reads at a time, a refresh after the read in flight, a gone folder's
// listings dropped) with the app's reader (the device token) and a commit per animation frame. The web's
// own hook (useDirectoryEntries.ts) wires the same engine to the page.
import { useEffect, useRef, useState } from "react";
import {
  createDirectoryEngine,
  emptySnapshot,
  entriesOf,
  type DirectoryEntries,
  type DirectorySnapshot,
} from "../../../web/src/components/files/directoryEngine.ts";
import type { TreeEntry } from "../../../web/src/components/files/fileTree.ts";
import type { ListingReader } from "../../../web/src/components/files/fileTreeApi.logic.ts";

function scheduleCommit(commit: () => void): () => void {
  const id = requestAnimationFrame(commit);
  return () => cancelAnimationFrame(id);
}

export function useDirectoryEntries(
  root: string,
  options: {
    /** A folder's new listing, once it is on screen. */
    onListing: (dir: string, children: readonly TreeEntry[]) => void;
    /** Asked when a queued first read gets its turn; false skips it. */
    wanted: (dir: string) => boolean;
    /** How a folder is read. */
    read: ListingReader;
  },
): DirectoryEntries {
  const [snapshot, setSnapshot] = useState<DirectorySnapshot>(emptySnapshot);
  const opts = useRef(options);
  opts.current = options;
  const active = useRef(true);
  const [engine] = useState(() =>
    createDirectoryEngine({
      root,
      read: (r, d) => opts.current.read(r, d),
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
