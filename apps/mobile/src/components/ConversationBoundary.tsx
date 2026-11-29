// The conversation under the web's boundary (ThreadView: "Could not render the conversation" and a
// "Render again" button). A row that throws while the conversation draws used to take the whole screen
// down; now only the conversation is replaced, and the composer and the header keep working.
import { useState, type ReactNode } from "react";
import { EmptyState } from "./ui/EmptyState.tsx";
import { Btn } from "./ui/Btn.tsx";
import { RenderErrorBoundary } from "./RenderErrorBoundary.ts";

/**
 * The conversation under the web's boundary: another thread starts clean (`threadId` is a reset
 * key), and "Render again" tries the same one once more.
 */
export function ConversationBoundary({ threadId, scale = "chat", children }: { threadId: string; scale?: "chat" | "ui"; children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <RenderErrorBoundary
      resetKeys={[threadId, attempt]}
      fallback={
        <EmptyState scale={scale} title="Could not render the conversation">
          <Btn variant="outline" size="sm" label="Render again" onPress={() => setAttempt((n) => n + 1)} />
        </EmptyState>
      }
    >
      {children}
    </RenderErrorBoundary>
  );
}
