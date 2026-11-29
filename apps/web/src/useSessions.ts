import { useEffect, useState, useSyncExternalStore } from "react";
import type { Project, SessionSummary } from "@maru/shared";

import {
  clearLegacyCollapsedGroups,
  readCollapsedGroupsCache,
  readLegacyCollapsedGroups,
  withFolded,
  writeCollapsedGroupsCache,
} from "./lib/collapsedGroups.ts";
import { socketHub, type Connection } from "./lib/socket.ts";
import { settleSessions } from "./lib/settledSessions.ts";
import { importGroupFolds, setGroupFolded } from "./projectsApi.ts";

export type { Connection };

/** The shared /ws connection state. */
export function useConnection(): Connection {
  const hub = socketHub();
  return useSyncExternalStore(hub.subscribeConnection, hub.getConnection);
}

/** The session list with every change, quiet ones included, as an external store. */
export interface LiveSessions {
  get: () => ReadonlyMap<string, SessionSummary>;
  set: (next: ReadonlyMap<string, SessionSummary>) => void;
  subscribe: (listener: () => void) => () => void;
}

function createLiveSessions(): LiveSessions {
  let current: ReadonlyMap<string, SessionSummary> = new Map();
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next) => {
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const NO_SUBSCRIPTION = () => () => {};

/**
 * `live`'s list while `enabled` (a screen that draws times and sizes is open), else `settled`, so
 * the page re-renders for a quiet change only while such a screen shows.
 */
export function useLiveSessions(
  live: LiveSessions,
  settled: ReadonlyMap<string, SessionSummary>,
  enabled: boolean,
): ReadonlyMap<string, SessionSummary> {
  return useSyncExternalStore(enabled ? live.subscribe : NO_SUBSCRIPTION, enabled ? live.get : () => settled);
}

/**
 * Live session index and project list over the shared /ws connection (lib/socket.ts). The server
 * resends a full `hello` after every reconnect. Project writes go over HTTP (projectsApi.ts) and
 * land here as the server's `projects` message and session upserts, so the server's values are
 * the only state.
 */
export function useSessions(): {
  /** The list without quiet changes (lib/settledSessions.ts). */
  sessions: ReadonlyMap<string, SessionSummary>;
  /** Every change, for a screen that draws times and sizes (useLiveSessions). */
  live: LiveSessions;
  projects: Project[];
  connection: Connection;
  /** The first `hello` has arrived; before it, an empty list says nothing about the server's. */
  loaded: boolean;
  /** The folded sidebar folders (fold keys, DESIGN.md 6v): the server's list, shared by every client. */
  folded: ReadonlySet<string>;
  /** Folds or unfolds one folder: shown at once, sent as that one key, and settled by the server's list. */
  setFolded: (key: string, folded: boolean) => void;
} {
  // `sessions` drops quiet changes (lib/settledSessions.ts): a streaming session's writes move only
  // its time and size, and re-rendering the page for each one made typing heavy. `live` holds every
  // change for the screens that draw those (settings, the dashboard).
  const [live] = useState(createLiveSessions);
  const [sessions, setSessions] = useState<ReadonlyMap<string, SessionSummary>>(live.get);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Until the server answers, the copy of its last list (first paint without a flash of open folders).
  const [folded, setFoldedState] = useState<ReadonlySet<string>>(readCollapsedGroupsCache);
  const adoptFolded = (keys: Iterable<string>) => {
    const next = new Set(keys);
    writeCollapsedGroupsCache(next);
    setFoldedState(next);
  };
  const connection = useConnection();

  useEffect(
    () =>
      socketHub().onMessage((msg) => {
        if (msg.type === "hello") {
          const all = new Map(msg.sessions.map((s) => [s.key, s]));
          live.set(all);
          setSessions(all);
          // A server built before the projects contract sends no list.
          setProjects(msg.projects ?? []);
          setLoaded(true);
          if (msg.foldedGroups) {
            adoptFolded(msg.foldedGroups);
            // The list an earlier build kept in this browser goes to the server once; the server
            // takes it only while it holds none, and the answer is the list to show.
            const older = readLegacyCollapsedGroups();
            if (older) {
              importGroupFolds({ keys: older })
                .then((keys) => {
                  clearLegacyCollapsedGroups();
                  adoptFolded(keys);
                })
                .catch(() => {
                  // Server unreachable: the older list stays and goes with the next connect.
                });
            }
          }
        } else if (msg.type === "index") {
          const e = msg.event;
          const next = new Map(live.get());
          if (e.type === "upsert") next.set(e.session.key, e.session);
          else next.delete(e.key);
          live.set(next);
          setSessions((prev) => settleSessions(prev, next));
        } else if (msg.type === "projects") {
          setProjects(msg.projects);
        } else if (msg.type === "foldedGroups") {
          adoptFolded(msg.keys);
        }
      }),
    [],
  );

  const setFolded = (key: string, value: boolean) => {
    setFoldedState((prev) => {
      const next = withFolded(prev, key, value);
      writeCollapsedGroupsCache(next);
      return next;
    });
    setGroupFolded({ key, folded: value }).catch(() => {
      // Not saved: the folder goes back to what it was, unless the server's list already said otherwise.
      setFoldedState((prev) => {
        const next = withFolded(prev, key, !value);
        writeCollapsedGroupsCache(next);
        return next;
      });
    });
  };

  return { sessions, live, projects, connection, loaded, folded, setFolded };
}
