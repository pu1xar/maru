// How a file path in the conversation opens its file: the web's FileOpenContext (rightPanel.ts) for the
// app. The session screen provides it (it opens the Files panel's file view); outside a session view
// there is none, and a file chip only copies its path.
import { createContext, useContext } from "react";
import type { FileTarget } from "../../../../web/src/rightPanel.logic.ts";

export const FileOpenCtx = createContext<((target: FileTarget) => void) | null>(null);

export function useFileOpen(): ((target: FileTarget) => void) | null {
  return useContext(FileOpenCtx);
}
