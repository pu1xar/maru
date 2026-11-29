// What the file view reads and says about one file, as pure functions (FilePreview.tsx draws it, and
// the Android app's file view reads and words it the same way): the server's answer to
// `GET /api/file`, a failed request's label and detail, and the lines a loaded text holds.
import type { FileView } from "@maru/shared";

export type TextPage = Extract<FileView, { kind: "text" }>;

/** A failed file request: the server's short label, and more about it where the server has more. */
export class FileFetchError extends Error {
  readonly detail: string | null;
  constructor(message: string, detail: string | null) {
    super(message);
    this.detail = detail;
  }
}

/** The view an answer carries, or a FileFetchError with the server's label (`HTTP <status>` when it sent none). */
export async function viewFromResponse(res: Response): Promise<FileView> {
  const body = (await res.json().catch(() => null)) as (FileView & { error?: string; detail?: string }) | null;
  if (!res.ok || !body) throw new FileFetchError(body?.error ?? `HTTP ${res.status}`, body?.detail ?? null);
  return body;
}

export function failureOf(err: unknown): { error: string; detail: string | null } {
  if (err instanceof FileFetchError) return { error: err.message, detail: err.detail };
  return { error: "Failed to load", detail: err instanceof Error ? err.message : String(err) };
}

/** The line breaks in the loaded pages. */
export function lineCount(pages: readonly TextPage[]): number {
  let n = 0;
  for (const p of pages) for (let i = 0; i < p.text.length; i++) if (p.text.charCodeAt(i) === 10) n++;
  return n;
}

export function dirnameOf(p: string): string {
  const i = p.lastIndexOf("/");
  return i <= 0 ? "/" : p.slice(0, i);
}

export function basenameOf(p: string): string {
  return p.slice(p.lastIndexOf("/") + 1) || p;
}
