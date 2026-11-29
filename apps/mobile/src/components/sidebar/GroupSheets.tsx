// The Group dialogs of the drawer (web ProjectDialogs.tsx) as phone sheets: the form that creates or
// renames a Group, and the delete confirmation that says how many sessions move to Unsorted. A write
// that fails shows its reason inline under the field, as the web dialog does; the list itself changes
// when the server's `projects` message arrives over /ws.
import { useState } from "react";
import type { Project } from "@maru/shared";
import { groupDeleteDescription, groupFormCopy, inlineFailure, type GroupForm } from "../../lib/sessionMenu.logic.ts";
import { Btn } from "../ui/Btn.tsx";
import { Field, TextField } from "../ui/Fields.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { Text } from "../ui/Text.tsx";
import { ui } from "../ui/metrics.ts";
import { useChrome } from "../ui/useChrome.ts";

const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** New group / Rename group: one Name field; the sheet closes when the server accepts the write. */
export function GroupFormSheet(props: { form: GroupForm; onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
  const c = useChrome();
  const copy = groupFormCopy(props.form);
  const [name, setName] = useState(props.form.kind === "rename" ? props.form.project.name : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = !busy && name.trim() !== "";
  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await props.onSubmit(name.trim());
      props.onClose();
    } catch (err) {
      setError(inlineFailure(copy.failure, reason(err)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={() => !busy && props.onClose()}
      title={copy.title}
      closeButton={false}
      footer={
        <>
          <Btn variant="outline" label="Cancel" fill disabled={busy} onPress={props.onClose} />
          <Btn label={busy ? copy.busy : copy.submit} fill disabled={!canSubmit} onPress={() => void submit()} />
        </>
      }
    >
      <Field label="Name">
        <TextField
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(null);
          }}
          autoFocus
          selectTextOnFocus
          autoCorrect={false}
          editable={!busy}
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
        />
      </Field>
      {error ? <Text accessibilityRole="alert" style={[ui.sm, { color: c.errorForeground }]}>{error}</Text> : null}
    </Sheet>
  );
}

/** Delete group "...": the server moves its sessions back to Unsorted; `sessionCount` was taken when it opened. */
export function DeleteGroupSheet(props: { project: Project; sessionCount: number; onClose: () => void; onDelete: () => Promise<void> }) {
  const c = useChrome();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await props.onDelete();
      props.onClose();
    } catch (err) {
      setError(inlineFailure("Could not delete the group", reason(err)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={() => !busy && props.onClose()}
      title={`Delete group "${props.project.name}"?`}
      description={groupDeleteDescription(props.sessionCount)}
      closeButton={false}
      footer={
        <>
          <Btn variant="outline" label="Cancel" fill disabled={busy} onPress={props.onClose} />
          <Btn variant="destructive" label={busy ? "Deleting" : "Delete"} fill disabled={busy} onPress={() => void run()} />
        </>
      }
    >
      {error ? <Text accessibilityRole="alert" style={[ui.sm, { color: c.errorForeground }]}>{error}</Text> : null}
    </Sheet>
  );
}
