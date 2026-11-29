// The usage line over the input once the message is `/name ` and a command's argumentHint is known:
// `/name` and the hint's parts, the part the caret is in in the foreground and medium weight, the
// rest muted (commandArgumentHint.ts). It sits in the slot over the input where the `/` menu is, so
// nothing moves when it shows; a long hint wraps within two lines and scrolls from there, with the
// active part kept in view.
import { memo, useLayoutEffect, useRef } from "react";

import type { ArgumentGuide } from "./commandArgumentHint";

export const ComposerArgumentLine = memo(function ComposerArgumentLine(props: { guide: ArgumentGuide }) {
  const { guide } = props;
  const boxRef = useRef<HTMLDivElement>(null);
  // Keeps the active part inside the line's two visible rows.
  useLayoutEffect(() => {
    const box = boxRef.current;
    const part = box?.querySelector<HTMLElement>("[data-active-part]");
    if (!box || !part) return;
    if (part.offsetTop < box.scrollTop) box.scrollTop = part.offsetTop;
    else if (part.offsetTop + part.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = part.offsetTop + part.offsetHeight - box.clientHeight;
  }, [guide.active, guide.parts]);

  return (
    <div
      ref={boxRef}
      data-composer-argument-line=""
      role="note"
      aria-label={`Usage: ${guide.command} ${guide.parts.map((p) => p.text).join(" ")}`}
      className="max-h-[2.75rem] overflow-y-auto rounded-xl border border-border bg-card px-3 py-1.5 text-xs leading-4 break-words text-secondary-label shadow-[0_8px_24px_-16px_rgb(0_0_0/45%)]"
    >
      <span>{guide.command}</span>
      {guide.parts.map((part, index) => (
        <span
          // The hint can repeat a part's text, so the index is part of the key.
          key={`${index}:${part.text}`}
          data-active-part={index === guide.active ? "" : undefined}
          className={index === guide.active ? "font-medium text-foreground" : undefined}
        >
          {" "}
          {part.text}
        </span>
      ))}
    </div>
  );
});
