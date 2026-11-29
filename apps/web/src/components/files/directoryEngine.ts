// Adapted from T3 Code (https://github.com/pingdotgg/t3code), MIT License, Copyright (c) 2026 T3 Tools Inc.
// Source: apps/web/src/components/files/useDirectoryEntries.ts (one listing per folder, read when
// the tree needs it, four reads at a time with the rest queued, one read per folder in flight and
// a refresh asked during one runs after it, a listing whose folder went away is dropped, refresh
// re-reads every folder read so far that the root still reaches, an error is shown for a folder
// the root reaches).
// Local changes: a folder is read with GET /api/file/tree (DESIGN.md 6e) instead of an Effect
// atom query, and the listings are fileTree.ts maps keyed by tree path. Answers are applied as
// they come and shown once per scheduled commit, so "expand all" over thousands of folders renders
// the tree a frame at a time rather than once per folder. A queued first read whose folder is no
// longer wanted (closed meanwhile) is skipped when its turn comes. Every listing is reported to
// the caller, which opens a lone child folder (fileTree.ts openSingleChild).
// This file is the reading engine without React or the DOM, so the web's tree (useDirectoryEntries.ts)
// and the Android app's tree (lib/useDirectoryEntries.ts) run the same reads: the owner supplies how a
// folder is read, when a commit runs and where a snapshot goes.
import { applyListingTo, type Listings, type TreeEntry } from "./fileTree.ts";
import type { ListingReader } from "./fileTreeApi.logic.ts";

/** T3's request cap: folders read at once; the rest wait in order. */
const CONCURRENT_READS = 4;

export interface DirectoryEntries {
  listings: Listings;
  /** Folders whose listing carries ignore labels (inside a repository). */
  checked: ReadonlySet<string>;
  /** Folders the root reaches whose ignore check got no answer from git, in tree order. */
  ignoreUnknown: readonly string[];
  /** Folders being read for the first time (a refresh does not mark its folder). */
  loading: ReadonlySet<string>;
  /** Folders whose last read failed; the tree does not retry them until a refresh. */
  failed: ReadonlySet<string>;
  /** Some read is in flight or queued, a refresh included. */
  pending: boolean;
  /** The root is listed. */
  ready: boolean;
  /** The first failure among folders the root reaches. */
  error: string | null;
  /** Reads a folder unless it is read or being read; `refresh` reads it again. */
  load: (dir: string, refresh?: boolean) => Promise<void>;
  /** Reads every folder read so far again, and retries the failed ones. */
  refresh: () => void;
  /** A folder's children as last read, before they reach the screen; undefined when not read. */
  listingOf: (dir: string) => readonly TreeEntry[] | undefined;
}

/** What the owner renders from: the engine's state as of the last commit. */
export interface DirectorySnapshot {
  listings: Listings;
  checked: ReadonlySet<string>;
  ignoreFailed: ReadonlySet<string>;
  loading: ReadonlySet<string>;
  errors: ReadonlyMap<string, string>;
  pending: number;
}

export interface DirectoryHost {
  /** The tree's root folder, absolute; every read is of a folder under it. */
  root: string;
  /** How a folder is read. */
  read: ListingReader;
  /** Whether the owner still shows the tree; a read that lands after it does not is dropped. */
  active: () => boolean;
  /** Asked when a queued first read gets its turn; false skips it. */
  wanted: (dir: string) => boolean;
  /** A folder's new listing, once its snapshot is out. */
  onListing: (dir: string, children: readonly TreeEntry[]) => void;
  /** Takes the snapshot of a commit. */
  publish: (snapshot: DirectorySnapshot) => void;
  /** Runs `commit` soon (an animation frame, or a timer while the page is hidden) and returns how to cancel it. */
  schedule: (commit: () => void) => () => void;
}

export function emptySnapshot(): DirectorySnapshot {
  return { listings: new Map(), checked: new Set(), ignoreFailed: new Set(), loading: new Set([""]), errors: new Map(), pending: 0 };
}

export interface DirectoryEngine {
  load: (dir: string, refresh?: boolean) => Promise<void>;
  retry: (dir: string) => Promise<void>;
  cancelFrame: () => void;
  listingOf: (dir: string) => readonly TreeEntry[] | undefined;
}

/**
 * Created once: the owner's effects and the tree hold on to it. Reads change this working state; a
 * commit later it is copied into the snapshot the owner renders.
 */
export function createDirectoryEngine(host: DirectoryHost): DirectoryEngine {
  const work = {
    listings: new Map<string, readonly TreeEntry[]>(),
    checked: new Set<string>(),
    ignoreFailed: new Set<string>(),
    loading: new Set<string>([""]),
    errors: new Map<string, string>(),
    pending: 0,
  };
  // The snapshot shares `listings` until a read changes it after a commit; then it is copied.
  let listingsShared = false;
  const requests = new Map<string, Promise<void>>();
  // Which read of a folder is current. A newer read, or the folder leaving its parent's
  // listing, makes an older read's answer stale.
  const owners = new Map<string, object>();
  const followUps = new Map<string, Promise<void>>();
  const listed: Array<[string, readonly TreeEntry[]]> = [];
  let running = 0;
  const waiting: Array<() => void> = [];
  // The pending commit, if one is scheduled.
  let cancelScheduled: (() => void) | null = null;

  const commit = () => {
    cancelScheduled = null;
    if (!host.active()) return;
    listingsShared = true;
    host.publish({
      listings: work.listings,
      checked: new Set(work.checked),
      ignoreFailed: new Set(work.ignoreFailed),
      loading: new Set(work.loading),
      errors: new Map(work.errors),
      pending: work.pending,
    });
    for (const [dir, children] of listed.splice(0)) host.onListing(dir, children);
  };
  const schedule = () => {
    if (cancelScheduled !== null) return;
    cancelScheduled = host.schedule(commit);
  };
  const ownListings = () => {
    if (listingsShared) {
      work.listings = new Map(work.listings);
      listingsShared = false;
    }
    return work.listings;
  };

  const start = (dir: string, refresh: boolean): Promise<void> => {
    work.pending++;
    if (!refresh) work.loading.add(dir);
    schedule();
    const owner = {};
    owners.set(dir, owner);
    const request: Promise<void> = (async () => {
      if (running >= CONCURRENT_READS) await new Promise<void>((resolve) => waiting.push(resolve));
      else running++;
      try {
        if (!host.active() || owners.get(dir) !== owner) return;
        if (!refresh && !host.wanted(dir)) return;
        const listing = await host.read(host.root, dir);
        if (!host.active() || owners.get(dir) !== owner) return;
        const listings = ownListings();
        const removed = applyListingTo(listings, dir, listing.entries);
        if (listing.ignoreChecked) work.checked.add(dir);
        else work.checked.delete(dir);
        if (listing.ignoreFailed) work.ignoreFailed.add(dir);
        else work.ignoreFailed.delete(dir);
        for (const p of [dir, ...removed]) work.errors.delete(p);
        for (const p of removed) {
          owners.delete(p);
          work.loading.delete(p);
          work.checked.delete(p);
          work.ignoreFailed.delete(p);
        }
        listed.push([dir, listings.get(dir) ?? []]);
      } catch (err) {
        if (!host.active() || owners.get(dir) !== owner) return;
        work.errors.set(dir, err instanceof Error ? err.message : "Could not read folder");
      } finally {
        const next = waiting.shift();
        if (next) next();
        else running--;
      }
    })().finally(() => {
      if (owners.get(dir) === owner) {
        owners.delete(dir);
        work.loading.delete(dir);
      }
      if (requests.get(dir) === request) requests.delete(dir);
      work.pending--;
      schedule();
    });
    requests.set(dir, request);
    return request;
  };
  const load = (dir: string, refresh = false): Promise<void> => {
    const existing = requests.get(dir);
    if (existing) {
      if (!refresh) return existing;
      let followUp = followUps.get(dir);
      if (!followUp) {
        const queued: Promise<void> = existing.then(() => {
          if (followUps.get(dir) !== queued) return;
          followUps.delete(dir);
          if (host.active()) return load(dir, true);
        });
        followUps.set(dir, queued);
        followUp = queued;
      }
      return followUp;
    }
    if (!refresh && work.listings.has(dir)) return Promise.resolve();
    return start(dir, refresh);
  };
  // A folder read before reads again; one never read reads for the first time.
  const retry = (dir: string) => {
    work.errors.delete(dir);
    schedule();
    return load(dir, work.listings.has(dir));
  };
  const cancelFrame = () => {
    cancelScheduled?.();
    cancelScheduled = null;
  };
  const listingOf = (dir: string) => work.listings.get(dir);
  return { load, retry, cancelFrame, listingOf };
}

/** Folders the root reaches through the listings, the root included. */
function reachable(listings: Listings): Set<string> {
  const out = new Set<string>([""]);
  const visit = (dir: string) => {
    for (const e of listings.get(dir) ?? []) {
      if (e.kind !== "directory") continue;
      out.add(e.path);
      visit(e.path);
    }
  };
  visit("");
  return out;
}

/** What a tree renders from a snapshot, with the engine's reads for the actions. */
export function entriesOf(snapshot: DirectorySnapshot, engine: DirectoryEngine): DirectoryEntries {
  const { listings, checked, ignoreFailed, loading, errors, pending } = snapshot;
  const reach = reachable(listings);
  const failed = new Set([...errors.keys()].filter((p) => reach.has(p)));
  const refresh = () => {
    for (const dir of new Set([...listings.keys(), ...failed])) {
      if (!reach.has(dir)) continue;
      void (failed.has(dir) ? engine.retry(dir) : engine.load(dir, true));
    }
  };
  return {
    listings,
    checked,
    ignoreUnknown: [...reach].filter((p) => ignoreFailed.has(p)),
    loading,
    failed,
    pending: pending > 0,
    ready: listings.has(""),
    error: [...errors].find(([p]) => reach.has(p))?.[1] ?? null,
    load: engine.load,
    refresh,
    listingOf: engine.listingOf,
  };
}
