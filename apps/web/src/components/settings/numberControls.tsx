// The Appearance rows that take a number (DESIGN.md 6g, "입력 컨트롤"): a whole number typed or
// stepped, and a size that can follow the conversation's. The ranges are the rows' own
// (lib/settingControl.logic.ts rangeOfSteps over the wheel's steps).
import { useEffect, useId, useState } from "react";

import { clampInt, type IntRange } from "~/lib/settingControl.logic";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "../ui/number-field";
import { Switch } from "../ui/switch";
import { useControlDescriptionId } from "./choiceControls";

/**
 * A whole number typed or stepped: Up and Down move by one, Enter or leaving the field applies it,
 * and a number outside the range, a decimal or an empty field becomes the nearest allowed number
 * (or the value it had) and shows that. The unit sits after the field. The field is as wide as
 * three digits, the two steppers and a hundredth of padding need (a phone's 100% showed "10", user
 * review A1), and its range is announced as the field's description and shown as its tooltip.
 */
export function NumberSetting(props: {
  label: string;
  value: number;
  range: IntRange;
  unit: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(props.value);
  const rangeId = useId();
  const describedBy = [useControlDescriptionId(), rangeId].filter(Boolean).join(" ");
  const rangeText = `${props.range.min} to ${props.range.max}${props.unit}`;
  // The value moves from outside too (a reset, the wheel, another tab).
  useEffect(() => setDraft(props.value), [props.value]);
  const commit = (typed: number | null) => {
    if (typed === null || !Number.isFinite(typed)) {
      setDraft(props.value);
      return;
    }
    const next = clampInt(typed, props.range);
    setDraft(next);
    if (next !== props.value) props.onChange(next);
  };
  return (
    <div className="flex items-center gap-1.5">
      <NumberField
        size="sm"
        className="w-32 shrink-0"
        value={draft}
        min={props.range.min}
        max={props.range.max}
        step={1}
        disabled={props.disabled}
        format={{ maximumFractionDigits: 0, useGrouping: false }}
        onValueChange={(next) => setDraft(next)}
        onValueCommitted={commit}
      >
        <NumberFieldGroup title={`Range ${rangeText}`}>
          <NumberFieldDecrement aria-label={`Decrease ${props.label}`} className="px-2 in-data-[size=sm]:px-2" />
          <NumberFieldInput
            aria-label={props.label}
            aria-describedby={describedBy || undefined}
            aria-valuetext={draft === null ? undefined : `${draft}${props.unit === "%" ? " percent" : ` ${props.unit}`}`}
            inputMode="numeric"
            className="px-0 in-data-[size=sm]:px-0"
            onKeyDown={(event) => {
              // Enter applies what is typed and leaves the field, which then shows the applied number
              // (the field applies on blur and on a step by itself).
              if (event.key === "Enter") {
                commit(draft);
                event.currentTarget.blur();
              }
            }}
          />
          <NumberFieldIncrement aria-label={`Increase ${props.label}`} className="px-2 in-data-[size=sm]:px-2" />
        </NumberFieldGroup>
      </NumberField>
      <span aria-hidden className="w-6 text-xs text-muted-foreground">
        {props.unit}
      </span>
      <span id={rangeId} className="sr-only">
        {`Range ${rangeText}`}
      </span>
    </div>
  );
}

/**
 * A size that can follow the conversation's: a switch for "Same as conversation" and the number
 * beside it. While the switch is on the number is plain text (the field's steppers looked pressable
 * through a dimmed field, review A6); turning it off starts from the conversation's size. The
 * pieces start-align when the row stacks and end-align beside the title (A10).
 */
export function FollowableNumberSetting(props: {
  label: string;
  /** Null follows the conversation. */
  value: number | null;
  conversationValue: number;
  range: IntRange;
  unit: string;
  onChange: (value: number | null) => void;
}) {
  const follows = props.value === null;
  const describedBy = useControlDescriptionId();
  return (
    <div className="flex flex-wrap items-center justify-start gap-x-4 gap-y-2 @min-[32rem]/settings-row:justify-end">
      <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
        <Switch
          size="sm"
          aria-label={`${props.label}: same as conversation`}
          aria-describedby={describedBy}
          checked={follows}
          onCheckedChange={(checked) => props.onChange(checked ? null : props.conversationValue)}
        />
        Same as conversation
      </label>
      {follows ? (
        <span className="flex h-7.5 w-[calc(8rem+0.375rem+1.5rem)] items-center justify-end text-xs text-muted-foreground tabular-nums sm:h-6.5">
          {props.conversationValue} {props.unit}
        </span>
      ) : (
        <NumberSetting
          label={props.label}
          value={props.value ?? props.conversationValue}
          range={props.range}
          unit={props.unit}
          onChange={(next) => props.onChange(next)}
        />
      )}
    </div>
  );
}
