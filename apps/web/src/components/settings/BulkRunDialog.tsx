// Adapted from T3 Code (https://github.com/pingdotgg/t3code), MIT License, Copyright (c) 2026 T3 Tools Inc.
// Sources: the confirm footer of components/ConfirmDialogHost.tsx and the dialog layout of
// components/AddProjectToMachineDialog.tsx. Local change: a confirmed bulk write (an
// earlier dashboard's "선택 삭제" and "전체 완전삭제") that lists every item it will take before the
// confirm, then calls the server one item at a time and lists each item's outcome, since the
// server's management calls take one session each. A job may read where each item goes before the
// confirm (`plan`: Trash or permanent, with the size that decided it), the run can be stopped
// after the item in flight, and the result can be narrowed to what failed or was skipped.
import { CheckIcon, MinusIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { describeError } from "~/projectsApi";
import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogAction,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { runSequential, type BulkResult } from "./manageModel";
import { formatSize } from "./parts";
import { plural } from "../../lib/plural.ts";

/** Where an item goes: the trash (recoverable) or gone for good. */
export type BulkTag = "trash" | "permanent";

/** What the confirm shows for one item before the run. */
export interface BulkPlan {
  /** Null when it could not be read; the item is then neither counted as Trash nor as permanent. */
  tag: BulkTag | null;
  /** The size that decided the tag. */
  bytes: number | null;
  /** Why it could not be read, or a fact about the item. */
  note?: string | null;
}

export interface BulkJob<T, R> {
  title: string;
  /** Facts the reader needs before confirming (permanence, the trash rule). */
  description?: ReactNode;
  /** The verb of the confirm button for a job with no plan ("Delete permanently 55"). */
  confirmLabel: string;
  items: readonly T[];
  /** The item's name in the lists. */
  label: (item: T) => string;
  /** A second line under the name before the run (account, size, folder). */
  sublabel?: (item: T) => string;
  /**
   * Reads where each item goes, in the order of `items`, before the confirm. The confirm then lists
   * it per item, totals it in the header and words the button by it.
   */
  plan?: (items: readonly T[]) => Promise<ReadonlyArray<BulkPlan>>;
  run: (item: T) => Promise<R>;
  /** The result line for an item that went through. */
  detail: (value: R) => string;
  /** Where an item that went through ended up, for the result's totals. */
  tag?: (value: R) => BulkTag;
  /** After the last item, with every result. */
  onFinished?: (results: ReadonlyArray<BulkResult<T, R>>) => void;
  /** Offered in the result when something went to the trash; closes the dialog first. */
  openTrash?: () => void;
}

type PlanState<T> = { state: "none" } | { state: "loading" } | { state: "ready"; plans: ReadonlyArray<BulkPlan> } | { state: "failed"; error: string };

function planCounts(plans: ReadonlyArray<BulkPlan>) {
  let trash = 0;
  let permanent = 0;
  let unknown = 0;
  for (const p of plans) {
    if (p.tag === "trash") trash++;
    else if (p.tag === "permanent") permanent++;
    else unknown++;
  }
  return { trash, permanent, unknown };
}

/** The header total before the run: `55 to Trash, 153 permanently deleted`. */
function planSummary(c: ReturnType<typeof planCounts>): ReactNode {
  const parts: ReactNode[] = [];
  if (c.trash) parts.push(<span key="t">{c.trash} to Trash</span>);
  if (c.permanent) {
    parts.push(
      <span key="p" className="font-medium text-destructive-foreground">
        {c.permanent} permanently deleted
      </span>,
    );
  }
  if (c.unknown) parts.push(<span key="u">{c.unknown} could not be checked</span>);
  return parts.flatMap((p, i) => (i === 0 ? [p] : [", ", p]));
}

/** The confirm button's words, from what the plan found. */
function confirmWords(job: { confirmLabel: string }, total: number, c: ReturnType<typeof planCounts> | null): string {
  if (!c || c.unknown > 0) return `${job.confirmLabel} ${total}`;
  if (c.permanent === total) return `Permanently delete ${total}`;
  if (c.trash === total) return `Move ${total} to Trash`;
  return `Delete ${total}, ${c.permanent} permanently`;
}

/** Mount with a fresh `key` per job; it closes only when no item is running (Escape and Cancel stop a running one). */
export function BulkRunDialog<T, R>(props: {
  open: boolean;
  job: BulkJob<T, R>;
  onClose: () => void;
  onClosed: () => void;
}) {
  const { job } = props;
  const [results, setResults] = useState<ReadonlyArray<BulkResult<T, R>> | null>(null);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const stopRequested = useRef(false);
  const total = job.items.length;

  // Where each item goes, read once when the dialog opens.
  const [plan, setPlan] = useState<PlanState<T>>(job.plan ? { state: "loading" } : { state: "none" });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads where each item goes from the server when the confirm opens
  useEffect(() => {
    if (!job.plan) return;
    let live = true;
    job
      .plan(job.items)
      .then((plans) => live && setPlan({ state: "ready", plans }))
      .catch((err: unknown) => live && setPlan({ state: "failed", error: describeError(err) }));
    return () => {
      live = false;
    };
    // The job is fixed for the life of the dialog (it mounts with a fresh key per job).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const plans = plan.state === "ready" ? plan.plans : null;
  const counts = plans ? planCounts(plans) : null;

  const start = async () => {
    stopRequested.current = false;
    setRunning(true);
    setResults([]);
    const all = await runSequential(job.items, job.run, describeError, (sofar) => setResults([...sofar]), () => stopRequested.current);
    setRunning(false);
    setStopping(false);
    job.onFinished?.(all);
  };
  const stop = () => {
    stopRequested.current = true;
    setStopping(true);
  };

  const skipped = results?.filter((r) => !r.ok && r.skipped).length ?? 0;
  const failed = results?.filter((r) => !r.ok && !r.skipped).length ?? 0;
  const done = results?.length ?? 0;
  const finished = results !== null && !running;
  const trashed = results?.filter((r) => r.ok && job.tag?.(r.value) === "trash").length ?? 0;
  const removed = results?.filter((r) => r.ok && job.tag?.(r.value) === "permanent").length ?? 0;
  const succeeded = (results?.length ?? 0) - failed - skipped;

  // The result follows the item in flight until the reader scrolls away from the end.
  const panelRef = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the newest result in view while the run goes on
  useEffect(() => {
    const el = panelRef.current;
    if (running && el && follow.current) el.scrollTop = el.scrollHeight;
  }, [done, running]);

  const shown = results && onlyProblems ? results.filter((r) => !r.ok) : results;
  const outcomeText = () => {
    const parts: string[] = [];
    if (job.tag) {
      if (trashed) parts.push(`${trashed} moved to Trash`);
      if (removed) parts.push(`${removed} permanently deleted`);
    } else {
      parts.push(`${succeeded} succeeded`);
    }
    parts.push(`${failed} failed`);
    if (skipped) parts.push(`${skipped} skipped`);
    return `${plural(total, "item")}: ${parts.join(", ")}`;
  };

  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (next) return;
        // Escape, a click outside or Cancel while items run asks to stop after the one in flight.
        if (running) stop();
        else props.onClose();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) props.onClosed();
      }}
    >
      <DialogPopup className="sm:max-w-xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{job.title}</DialogTitle>
          {results === null ? (
            <>
              {counts ? (
                <DialogDescription className="tabular-nums" aria-live="polite">
                  {planSummary(counts)}
                </DialogDescription>
              ) : plan.state === "loading" ? (
                <DialogDescription className="flex items-center gap-2" aria-live="polite">
                  <Spinner size="sm" />
                  Checking where each item goes
                </DialogDescription>
              ) : null}
              {plan.state === "failed" ? (
                <p role="alert" className="text-sm text-destructive-foreground">
                  Could not check where each item goes: {plan.error}
                </p>
              ) : null}
              {job.description ? <DialogDescription>{job.description}</DialogDescription> : null}
            </>
          ) : (
            <DialogDescription className="tabular-nums" aria-live="polite">
              {running ? (stopping ? `Stopping after this item, ${done} of ${total} done` : `${done} / ${total} processing`) : outcomeText()}
            </DialogDescription>
          )}
        </DialogHeader>
        {results === null && total > 0 ? (
          <DialogPanel className="max-h-[50vh] overflow-y-auto p-0">
            <ul aria-label="Items to process">
              {job.items.map((item, i) => {
                const p = plans?.[i] ?? null;
                return (
                  <li key={i} className="flex min-w-0 items-start gap-3 border-b border-border/60 px-6 py-2 text-sm last:border-b-0">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{job.label(item)}</span>
                      {job.sublabel ? <span className="truncate text-xs text-muted-foreground">{job.sublabel(item)}</span> : null}
                      {p?.note ? <span className="text-xs wrap-anywhere text-warning-foreground">{p.note}</span> : null}
                    </div>
                    {p && p.tag ? (
                      <div className="flex shrink-0 flex-col items-end gap-0.5">
                        <Badge variant={p.tag === "permanent" ? "error" : "outline"} size="sm">
                          {p.tag === "permanent" ? "Permanent" : "Trash"}
                        </Badge>
                        <span className="text-xs text-muted-foreground tabular-nums">{formatSize(p.bytes)}</span>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </DialogPanel>
        ) : null}
        {results !== null ? (
          <>
            {failed + skipped > 0 ? (
              <div className="flex items-center justify-end px-6 pb-1">
                <Button size="xs" variant="ghost-muted" aria-pressed={onlyProblems} onClick={() => setOnlyProblems((v) => !v)}>
                  {onlyProblems ? "Show all" : `Show only ${failed + skipped} not done`}
                </Button>
              </div>
            ) : null}
            <DialogPanel
              ref={panelRef}
              className="max-h-[50vh] overflow-y-auto p-0"
              onScroll={(e) => {
                const el = e.currentTarget;
                follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
              }}
            >
              <ul aria-label="Results">
                {(shown ?? []).map((r, i) => (
                  <li key={i} className="flex items-start gap-2 border-b border-border/60 px-6 py-2 text-sm">
                    {r.ok ? (
                      <CheckIcon aria-label="Succeeded" className="mt-0.5 size-3.5 shrink-0 text-success-foreground" />
                    ) : r.skipped ? (
                      <MinusIcon aria-label="Skipped" className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <XIcon aria-label="Failed" className="mt-0.5 size-3.5 shrink-0 text-destructive-foreground" />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{job.label(r.item)}</span>
                      <span
                        className={cn(
                          "text-xs",
                          r.ok || r.skipped ? "text-muted-foreground" : "wrap-anywhere text-destructive-foreground",
                        )}
                      >
                        {r.ok ? job.detail(r.value) : r.error}
                      </span>
                    </div>
                  </li>
                ))}
                {running && !stopping && job.items[done] !== undefined ? (
                  <li className="flex items-center gap-2 px-6 py-2 text-sm text-muted-foreground">
                    <Spinner size="sm" />
                    {job.label(job.items[done]!)}
                  </li>
                ) : null}
              </ul>
            </DialogPanel>
          </>
        ) : null}
        <DialogFooter>
          {finished ? (
            <>
              {job.openTrash && trashed > 0 ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    props.onClose();
                    job.openTrash?.();
                  }}
                >
                  Open Trash
                </Button>
              ) : null}
              <Button onClick={props.onClose}>Close</Button>
            </>
          ) : running ? (
            <Button variant="outline" disabled={stopping} onClick={stop}>
              {stopping ? "Stopping" : "Stop"}
            </Button>
          ) : (
            <>
              {/* The dialog's initial focus goes to its first action, so Enter cancels. */}
              <DialogClose render={<DialogAction variant="outline" />}>Cancel</DialogClose>
              <Button variant="destructive" disabled={total === 0 || plan.state === "loading"} onClick={() => void start()}>
                {plan.state === "loading" ? "Checking" : confirmWords(job, total, counts)}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
