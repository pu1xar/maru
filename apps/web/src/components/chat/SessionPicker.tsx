// The picker maru opens for /model, /effort, /permissions, /mcp, /output-style and /fast
// (DESIGN.md 6m), in the place of the `/` menu above the composer and with its looks
// (ComposerCommandMenu.tsx, from T3 Code). The rows follow Claude Code 2.1.325's own screens: a
// title with the current value, the list with the current row checked, and for /model an effort
// slider under it (stops for auto and the model's levels) that a click, tap or drag picks at once
// (a phone has no arrow keys). Claude's model list is grouped: a row per family with its versions as
// chips (groupModelRows). A chip tap or a slider move only stages the choice (the staged chip is
// filled, the session's own keeps an outline and a dot); the check button in the header (or Enter)
// sends it, Esc and a press outside discard it (lib/sessionPicker.stage.ts).
// The state and keys are lib/sessionPicker.ts.
import { CheckIcon, ChevronRightIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from "react";

import type { SessionPicker as Picker } from "~/lib/sessionPicker";
import type { ModelChip, PickerRow } from "~/lib/sessionPicker.logic";
import { effortSlider, sliderFraction, sliderNamesFit, sliderStopAt } from "~/lib/sessionPicker.logic";
import { effectiveRow, isSelectedCell } from "~/lib/sessionPicker.stage";
import { cn } from "~/lib/utils";
import type { ModelOption, ProviderId } from "@maru/shared";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

export function pickerOptionId(listId: string, index: number): string {
  return `${listId}-p${index}`;
}

/** A family row's name column; its height is a chip's, so the name sits on the chips' middle line. */
const NAME_COLUMN = "flex h-8 w-14 shrink-0 items-center font-medium text-[13px] text-muted-foreground sm:h-6 sm:w-[52px] sm:text-xs";

export function SessionPicker(props: { picker: Picker; provider: ProviderId; listId: string }) {
  const { picker, provider, listId } = props;
  const listRef = useRef<HTMLDivElement>(null);
  const rows = picker.list?.rows ?? [];

  // Keeps the highlighted row in view.
  useLayoutEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`#${CSS.escape(pickerOptionId(listId, picker.active))}`);
    el?.scrollIntoView({ block: "nearest" });
  }, [picker.active, listId, rows]);

  // The slider belongs to the staged model, else the session's (the hook picks it: `effortStep` is -1 when there is none).
  const option = picker.kind === "model" ? (picker.confirm ? effectiveRow(rows, picker.stage)?.option : picker.list?.rows[picker.active]?.option) : undefined;
  // Codex's model rows are stacked as ChatGPT's (the display name, its description under it).
  const stacked = provider === "codex" && picker.kind === "model";
  const groups = picker.kind === "model" ? picker.list?.groups : undefined;
  const title = picker.list?.title ?? picker.view?.title ?? "";

  /** One plain row: the check, the label and its description (or the Codex two-line form). */
  const renderRow = (row: PickerRow, index: number, text?: { label: string; description: string }): ReactElement => {
    const isActive = picker.active === index;
    const selected = picker.confirm ? isSelectedCell(rows, undefined, picker.stage, index) : row.current;
    const markedCurrent = row.current && !selected;
    const label = text?.label ?? row.label;
    const description = text?.description ?? row.description;
    const item = (
      <div
        id={pickerOptionId(listId, index)}
        role="option"
        aria-selected={isActive}
        aria-disabled={row.disabled ? true : undefined}
        data-active={isActive || undefined}
        data-current={row.current || undefined}
        className={cn(
          "flex min-h-8 cursor-pointer select-none items-center gap-2 rounded-lg px-2 py-1.5 text-base outline-none sm:min-h-7 sm:text-sm",
          isActive && "bg-accent text-accent-foreground",
          row.disabled && "cursor-default opacity-50",
        )}
        onMouseMove={() => {
          if (!isActive) picker.highlight(index);
        }}
        // Keeps the focus in the composer's textarea.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => picker.pick(index)}
      >
        <span className="flex size-4 shrink-0 items-center justify-center text-foreground">
          {selected ? (
            <CheckIcon aria-label={row.current ? "Current" : "Selected"} className="size-3.5" />
          ) : markedCurrent ? (
            // The session's own row while another is staged.
            <span aria-label="Current" className="size-1.5 rounded-full bg-foreground/50" data-current-mark="" />
          ) : null}
        </span>
        {stacked ? (
          // ChatGPT's menu row: the name, the one-line description under it.
          <span className="flex min-w-0 flex-1 flex-col" data-model-row-text="">
            <span className="truncate font-medium text-sm">{label}</span>
            {description ? <span className="truncate text-secondary-label text-xs">{description}</span> : null}
          </span>
        ) : (
          <>
            <span className="min-w-0 max-w-[45%] shrink-0 truncate font-medium text-xs">{label}</span>
            <span className="min-w-0 flex-1 truncate text-secondary-label text-xs">{description}</span>
          </>
        )}
        {row.next ? <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> : null}
      </div>
    );
    return row.disabled ? (
      <Tooltip key={row.id}>
        <TooltipTrigger render={item} />
        <TooltipPopup side="right">{row.disabled}</TooltipPopup>
      </Tooltip>
    ) : (
      <div key={row.id}>{item}</div>
    );
  };

  /**
   * One version chip of a family row; hover and keys highlight it, a click (or Space) stages it. The
   * staged chip is filled; the session's own, while another is staged, keeps an outline.
   */
  const renderChip = (chip: ModelChip): ReactElement => {
    const isActive = chip.indexes.includes(picker.active);
    const selected = picker.confirm ? isSelectedCell(rows, groups, picker.stage, chip.index) : chip.current;
    const markedCurrent = chip.current && !selected;
    const item = (
      <div
        id={pickerOptionId(listId, chip.index)}
        role="option"
        aria-selected={selected}
        aria-disabled={chip.disabled ? true : undefined}
        data-active={isActive || undefined}
        data-current={chip.current || undefined}
        data-staged={picker.confirm && selected && !chip.current ? "" : undefined}
        data-model-chip={chip.row.id}
        aria-label={`${chip.row.option?.label ?? chip.version}${chip.current ? ", current" : ""}`}
        className={cn(
          // One width for every version chip ("5" and "5.5" alike), so the chips line up in columns (user request 2026-11-27).
          "inline-flex h-8 w-10 cursor-pointer select-none items-center justify-center whitespace-nowrap rounded-md text-sm font-normal text-foreground tabular-nums outline-none sm:h-6 sm:w-9 sm:text-[13px]",
          markedCurrent && "font-medium ring-1 ring-inset ring-foreground/35",
          isActive && !selected && "bg-accent",
          // --control-surface keeps the real canvas colour where the desktop backdrop makes --background see-through.
          selected && "bg-foreground font-medium text-control-surface",
          chip.disabled && "cursor-default opacity-50",
        )}
        onMouseMove={() => {
          if (!isActive) picker.highlight(chip.index);
        }}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => picker.pick(chip.index)}
      >
        {chip.version}
      </div>
    );
    return chip.tip ? (
      <Tooltip key={chip.row.id}>
        <TooltipTrigger render={item} />
        <TooltipPopup side="top">{chip.tip}</TooltipPopup>
      </Tooltip>
    ) : (
      <div key={chip.row.id} className="flex">{item}</div>
    );
  };

  // The pending badge and the check button that sends the staged choice (dimmed while nothing differs from
  // the session). The model picker has no header line: they sit at the end of its slider row.
  const showApply = picker.confirm && !picker.loading && !picker.error && rows.length > 0;
  const compactModel = picker.kind === "model" && picker.confirm;
  const pending = picker.view?.pending && picker.list?.title === picker.view.title;
  const applyEnd: ReactElement | null =
    pending || showApply ? (
      <>
        {pending ? (
          // Claude keeps it for the session's next start, Codex for this server's next turn/start.
          <Badge variant="secondary" className="shrink-0">{provider === "codex" ? "Next turn" : "Next start"}</Badge>
        ) : null}
        {showApply ? (
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Apply"
            title="Apply"
            disabled={!picker.canApply}
            data-picker-apply=""
            className="rounded-md disabled:opacity-100"
            // Keeps the focus in the composer's textarea.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => picker.apply()}
          >
            <CheckIcon aria-hidden strokeWidth={2} className={cn("size-3.5", picker.canApply ? "text-foreground" : "text-muted-foreground opacity-40")} />
          </Button>
        ) : null}
      </>
    ) : null;

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[0_8px_24px_-12px_rgb(0_0_0/22%)] dark:shadow-[0_18px_44px_-18px_rgb(0_0_0/80%)]",
        compactModel ? "w-fit min-w-[18rem] max-w-full sm:max-w-md" : "w-full sm:max-w-md",
      )}
      data-session-picker={picker.kind ?? ""}
    >
      {compactModel ? null : (
        <div className="flex min-h-9 min-w-0 items-center gap-2 border-b border-border px-3 py-1 sm:min-h-8">
          <span className="shrink-0 font-medium text-xs">{title}</span>
          {picker.view?.current && picker.list?.title === picker.view.title ? (
            <span className="min-w-0 truncate text-secondary-label text-xs">{picker.view.current}</span>
          ) : null}
          {applyEnd ? <div className="ms-auto flex shrink-0 items-center gap-2">{applyEnd}</div> : null}
        </div>
      )}
      {picker.loading ? (
        <div className="flex items-center gap-2 px-3 py-2 text-secondary-label text-xs">
          <Spinner size="sm" aria-hidden />
          <span>Loading</span>
        </div>
      ) : picker.error ? (
        <p role="alert" className="px-3 py-2 text-error-foreground text-xs">{picker.error}</p>
      ) : rows.length === 0 ? (
        <p className="px-3 py-2 text-secondary-label text-xs">{picker.kind === "mcp" ? "No MCP servers" : "Nothing to choose"}</p>
      ) : (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={title}
          className={cn("max-h-[min(20rem,50dvh)] min-h-0 scroll-py-2 overflow-y-auto", compactModel ? "px-3 pb-2 pt-3" : "px-3 py-1.5")}
          // Without staging, the pointer leaving puts the highlight back on the current model (the slider below follows it).
          onMouseLeave={() => {
            if (!picker.confirm) picker.highlight(-1);
          }}
        >
          {groups ? (
            <>
              {groups.families.map((family) => (
                <div key={family.family} role="group" aria-label={family.name} data-model-family={family.family} className="flex items-start gap-2 py-px">
                  <span className={NAME_COLUMN}>{family.name}</span>
                  <div className="flex min-w-0 flex-1 flex-wrap gap-1">{family.chips.map(renderChip)}</div>
                </div>
              ))}
              {groups.others.map((other) => renderRow(other.row, other.index))}
            </>
          ) : (
            rows.map((row, index) => renderRow(row, index))
          )}
        </div>
      )}
      {picker.kind === "model" && !picker.loading && !picker.error && rows.length > 0 && (option || compactModel) ? (
        <EffortStrip picker={picker} provider={provider} option={option} end={compactModel ? applyEnd : null} />
      ) : null}
    </div>
  );
}

/** Half the thumb's width: the first and last stops sit this far in from the track's ends, so the thumb's edges line up with the chips' column. */
const SLIDER_PAD = 7;

/**
 * The model picker's effort slider, right under the chips and as wide as they are (no label: the
 * stops' names under it say what it is): it shows the state only, the chosen stop's name
 * emphasized, with the pending badge and the check button at its end. The stops are auto and the shown model's levels (Codex: the model's own);
 * a model that takes none gets a line saying so. A click, tap or drag snaps to the nearest stop and
 * stages it when the pointer lifts; the session's own stop keeps a hollow mark while another is
 * staged. With the focus on the slider, ← → Home End move the stop, Enter applies, Esc closes.
 */
function EffortStrip(props: { picker: Picker; provider: ProviderId; option: ModelOption | undefined; end: ReactElement | null }) {
  const { picker, provider, option, end } = props;
  const trackRef = useRef<HTMLDivElement>(null);
  // The stop under the pointer while it is down.
  const [drag, setDrag] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const slider = effortSlider(provider, option, drag ?? picker.effortStep);
  const count = slider.stops.length;
  const inner = Math.max(0, width - SLIDER_PAD * 2);
  // Every stop's name when they fit (text-xs is about 6.5px a character), else only the chosen one.
  const allNames = sliderNamesFit(slider.stops, inner, 6.5);
  const mark = picker.effortCurrent >= 0 && picker.effortCurrent !== slider.index ? picker.effortCurrent : -1;

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(() => setWidth(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [count]);

  const stopAt = (clientX: number): number => {
    const r = trackRef.current?.getBoundingClientRect();
    return r ? sliderStopAt(clientX - r.left - SLIDER_PAD, r.width - SLIDER_PAD * 2, count) : 0;
  };
  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    if (slider.disabled || count === 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag(stopAt(event.clientX));
  };
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag !== null) setDrag(stopAt(event.clientX));
  };
  const onUp = (event: PointerEvent<HTMLDivElement>) => {
    if (drag === null) return;
    const level = slider.stops[stopAt(event.clientX)];
    setDrag(null);
    if (level !== undefined) picker.pickEffort(level);
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (slider.disabled || count === 0) return;
    const at = slider.index;
    const to = event.key === "ArrowLeft" ? at - 1 : event.key === "ArrowRight" ? at + 1 : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : null;
    if (to !== null) {
      event.preventDefault();
      picker.setEffortStep(to);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (picker.confirm) picker.apply();
      else picker.pick(picker.active);
    } else if (event.key === "Escape") {
      event.preventDefault();
      picker.close();
    }
  };

  const x = (i: number): number => SLIDER_PAD + sliderFraction(i, count) * inner;
  const track = (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={slider.disabled ? -1 : 0}
      aria-label="Effort"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, count - 1)}
      aria-valuenow={Math.max(0, slider.index)}
      aria-valuetext={slider.disabled ?? slider.label}
      aria-disabled={slider.disabled ? true : undefined}
      data-effort-slider=""
      data-effort-level={slider.label || undefined}
      // Keeps the focus (and the picker) in the composer's textarea, also for a tap.
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={onKey}
      className="relative h-7 touch-pan-y cursor-pointer select-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9"
    >
      <div className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-border" style={{ insetInline: SLIDER_PAD }} />
      <div className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-foreground/70" style={{ insetInlineStart: SLIDER_PAD, width: sliderFraction(slider.index, count) * inner }} />
      {slider.stops.map((stop, i) => (
        <span
          key={stop}
          className={cn(
            "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full",
            i === mark ? "size-2.5 border-[1.5px] border-foreground/60 bg-card" : cn("size-1", i <= slider.index ? "bg-foreground/70" : "bg-muted-foreground/40"),
          )}
          style={{ insetInlineStart: x(i) }}
          data-current-stop={i === mark ? "" : undefined}
        />
      ))}
      <div
        className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground shadow-sm ring-2 ring-card transition-[inset-inline-start] duration-100"
        style={{ insetInlineStart: x(slider.index) }}
        data-effort-thumb=""
      />
    </div>
  );

  return (
    <div className="flex items-start gap-3 px-3 pb-3" data-effort-strip="">
      <div className="min-w-0 flex-1">
        {count > 0 ? (
          <>
            {track}
            <div className="relative mt-0.5 h-4 text-muted-foreground text-xs sm:text-[11px]" aria-hidden data-effort-names="">
              {slider.stops.map((stop, i) =>
                allNames || i === slider.index ? (
                  <span
                    key={stop}
                    className={cn("absolute top-0 whitespace-nowrap leading-4", i > 0 && i < count - 1 && "-translate-x-1/2", i === slider.index && "font-medium text-foreground")}
                    // The first label starts at the row's start and the last ends at its end (the padding line); the others centre on their stop.
                    style={i === 0 ? { insetInlineStart: 0 } : i === count - 1 ? { insetInlineEnd: 0 } : { insetInlineStart: x(i) }}
                  >
                    {stop}
                  </span>
                ) : null,
              )}
            </div>
          </>
        ) : (
          <p className="flex h-7 items-center text-secondary-label text-xs" data-effort-detail="">{slider.disabled}</p>
        )}
      </div>
      {end ? <div className="flex h-7 shrink-0 items-center gap-2 pointer-coarse:h-9">{end}</div> : null}
    </div>
  );
}
