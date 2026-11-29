// One file or folder of the Files panel (web components/files/FilePreview.tsx, DESIGN.md 6e). It reads the
// path with GET /api/file as the web does: pages of a text file load until the target line is in view, then
// on request ("Show more"); a folder lists its entries; a missing relative path that several files match lists
// the candidates; a picture shows; anything else says it cannot be previewed. The header has the path and
// size and the actions: Markdown preview or source, wrap, copy path, reload and download the original.
// Markdown shows as the chat does, with its pictures drawn as pictures (documentImages) and its file links
// opening the file in the panel. Left out: PDF, audio and video play inline on the web; the app has no player
// that can send its device token, so they say so and offer the download.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { CheckIcon, CopyIcon, DownloadIcon, EyeIcon, FileIcon, FolderIcon, RotateCwIcon, WrapTextIcon } from "lucide-react-native";
import * as Clipboard from "expo-clipboard";
import type { FileView as FileViewData } from "../../../../../packages/shared/src/files.ts";
import { fileRawUrl } from "../../../../../packages/shared/src/files.ts";
import { basenameOf, dirnameOf, failureOf, lineCount, type TextPage } from "../../../../web/src/components/files/filePreview.logic.ts";
import { formatBytes } from "../../../../web/src/components/settings/parts.logic.ts";
import { shortPath } from "../../../../web/src/model.ts";
import { plural } from "../../../../web/src/lib/plural.ts";
import type { FileTarget, FileTargetKind } from "../../../../web/src/rightPanel.logic.ts";
import { fetchFileView } from "../../lib/filesApi.ts";
import { downloadOriginal } from "../../lib/fileDownload.ts";
import { fitPreview, pictureSource } from "../../lib/fileImage.ts";
import { panelWidth } from "../../lib/sideSwipe.logic.ts";
import type { Pairing } from "../../lib/pairing.ts";
import { addToast } from "../../lib/toast.ts";
import { usePalette } from "../../theme.ts";
import { Markdown } from "../Markdown.tsx";
import { Press } from "../Press.tsx";
import { Btn } from "../ui/Btn.tsx";
import { Text } from "../ui/Text.tsx";
import { slopTo, ui } from "../ui/metrics.ts";
import { useChrome } from "../ui/useChrome.ts";
import { FullScreenImage } from "../FileImage.tsx";
import { CodeLines } from "./CodeLines.tsx";

type Loaded =
  | { status: "loading" }
  | { status: "error"; error: string; detail: string | null }
  | { status: "ready"; view: Exclude<FileViewData, TextPage> }
  | { status: "text"; pages: TextPage[]; loadingMore: boolean };

export function FileView(props: {
  pairing: Pairing;
  target: FileTarget;
  onOpen: (t: FileTarget) => void;
  onKind: (kind: FileTargetKind) => void;
}) {
  const { pairing, target, onOpen } = props;
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  // Markdown opens as a preview, and as source when the link names a line.
  const [preview, setPreview] = useState(target.line === undefined);
  const [previewLine, setPreviewLine] = useState(target.line);
  if (previewLine !== target.line) {
    setPreviewLine(target.line);
    setPreview(target.line === undefined);
  }
  const [wrap, setWrap] = useState(false);
  // The "Show more" request in flight; a reload or a new target abandons it.
  const moreCtrl = useRef<AbortController | null>(null);
  // The parent passes a new closure for this same path on every render, so the effect reads it here.
  const onKind = useRef(props.onKind);
  onKind.current = props.onKind;

  // Fetches the file whenever the path changes or the user reloads.
  useEffect(() => {
    const ctrl = new AbortController();
    setLoaded({ status: "loading" });
    (async () => {
      try {
        const first = await fetchFileView(pairing, target.path, 0, ctrl.signal, target.lookup);
        if (first.kind === "directory") onKind.current("directory");
        else if (first.kind !== "ambiguous") onKind.current("file");
        if (first.kind !== "text") return setLoaded({ status: "ready", view: first });
        const pages = [first];
        // Bring the target line into the loaded pages. Later pages read the path the lookup found.
        while (target.line !== undefined && pages.at(-1)!.nextOffset !== null && lineCount(pages) < target.line) {
          pages.push((await fetchFileView(pairing, first.path, pages.at(-1)!.nextOffset!, ctrl.signal)) as TextPage);
        }
        setLoaded({ status: "text", pages, loadingMore: false });
      } catch (err) {
        if (!ctrl.signal.aborted) setLoaded({ status: "error", ...failureOf(err) });
      }
    })();
    return () => {
      ctrl.abort();
      moreCtrl.current?.abort();
    };
  }, [pairing, target.path, target.line, target.lookup?.lookup, target.lookup?.root, reloadKey]);

  const loadMore = async () => {
    if (loaded.status !== "text" || loaded.loadingMore) return;
    const next = loaded.pages.at(-1)?.nextOffset;
    if (next == null) return;
    const ctrl = new AbortController();
    moreCtrl.current = ctrl;
    setLoaded((prev) => (prev.status === "text" ? { ...prev, loadingMore: true } : prev));
    try {
      const page = (await fetchFileView(pairing, loaded.pages[0]!.path, next, ctrl.signal)) as TextPage;
      if (ctrl.signal.aborted) return;
      setLoaded((prev) => (prev.status === "text" ? { status: "text", pages: [...prev.pages, page], loadingMore: false } : prev));
    } catch (err) {
      if (!ctrl.signal.aborted) setLoaded({ status: "error", ...failureOf(err) });
    }
  };
  const reload = () => setReloadKey((k) => k + 1);

  const size = loaded.status === "text" ? loaded.pages[0]!.size : loaded.status === "ready" && "size" in loaded.view ? loaded.view.size : null;
  // A lookup can read a file somewhere else than the link said; the header shows where.
  const shownPath = loaded.status === "text" ? loaded.pages[0]!.path : loaded.status === "ready" ? loaded.view.path : target.path;
  const isMarkdown = loaded.status === "text" && loaded.pages[0]!.language === "markdown";
  const showsLines = loaded.status === "text" && !(isMarkdown && preview);

  return (
    <View style={styles.fill}>
      <FileHeader
        pairing={pairing}
        path={shownPath}
        size={size}
        canDownload={loaded.status === "text" || (loaded.status === "ready" && "size" in loaded.view)}
        onReload={reload}
        preview={isMarkdown ? { on: preview, set: setPreview } : null}
        wrap={showsLines ? { on: wrap, set: setWrap } : null}
      />
      <View style={styles.fill}>
        {loaded.status === "loading" ? (
          <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.center}>
            <ActivityIndicator size="small" />
          </View>
        ) : loaded.status === "error" ? (
          <Message tone="error" label={loaded.error} detail={loaded.detail} onRetry={reload} />
        ) : loaded.status === "text" ? (
          <TextBody
            path={shownPath}
            pages={loaded.pages}
            target={target}
            preview={isMarkdown && preview}
            wrap={wrap}
            loadingMore={loaded.loadingMore}
            onLoadMore={loadMore}
          />
        ) : (
          <ViewBody pairing={pairing} view={loaded.view} onOpen={onOpen} onDownload={() => void save(pairing, shownPath)} />
        )}
      </View>
    </View>
  );
}

/** Asks for a folder and saves the original there; says what happened in a toast, as the web's download starts in the browser. */
async function save(pairing: Pairing, path: string): Promise<void> {
  const name = basenameOf(path);
  try {
    const saved = await downloadOriginal(pairing, path, name);
    if (saved !== null) addToast({ type: "success", title: "File saved", description: saved });
  } catch (err) {
    addToast({ type: "error", title: "Could not save the file", description: err instanceof Error ? err.message : String(err) });
  }
}

interface Switch {
  on: boolean;
  set: (on: boolean) => void;
}

function FileHeader(props: {
  pairing: Pairing;
  path: string;
  size: number | null;
  canDownload: boolean;
  onReload: () => void;
  preview: Switch | null;
  wrap: Switch | null;
}) {
  const p = usePalette();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(timer);
  }, [copied]);
  const shown = shortPath(props.path);
  const dir = dirnameOf(shown);
  return (
    <View style={styles.header}>
      {/* Cut from the left so the folders next to the name stay and the name is cut last. */}
      <Text style={[ui.xs, { flex: 1, minWidth: 0, color: p.text }]} numberOfLines={1} ellipsizeMode="head" accessibilityLabel={props.path}>
        {dir === "/" ? null : <Text style={{ color: p.muted }}>{`${dir}/`}</Text>}
        {basenameOf(shown)}
        {props.size !== null ? <Text style={{ color: p.muted }}>{`  ${formatBytes(props.size)}`}</Text> : null}
      </Text>
      <View style={styles.actions}>
        {props.preview ? (
          <Action label="Preview" pressed={props.preview.on} onPress={() => props.preview!.set(!props.preview!.on)}>
            <EyeIcon size={16} color={p.muted} />
          </Action>
        ) : null}
        {props.wrap ? (
          <Action label="Wrap" pressed={props.wrap.on} onPress={() => props.wrap!.set(!props.wrap!.on)}>
            <WrapTextIcon size={16} color={p.muted} />
          </Action>
        ) : null}
        <Action
          label={copied ? "Copied" : "Copy path"}
          onPress={() =>
            void Clipboard.setStringAsync(props.path)
              .then(() => setCopied(true))
              .catch(() => undefined)
          }
        >
          {copied ? <CheckIcon size={16} color={p.muted} /> : <CopyIcon size={16} color={p.muted} />}
        </Action>
        <Action label="Reload" onPress={props.onReload}>
          <RotateCwIcon size={16} color={p.muted} />
        </Action>
        {props.canDownload ? (
          <Action label="Download original" onPress={() => void save(props.pairing, props.path)}>
            <DownloadIcon size={16} color={p.muted} />
          </Action>
        ) : null}
      </View>
    </View>
  );
}

/** One of the header's icon buttons: 32 wide, the touch target reached by the slop; a pressed one wears the accent fill. */
function Action(props: { label: string; pressed?: boolean; onPress: () => void; children: ReactNode }) {
  const c = useChrome();
  return (
    <Press
      onPress={props.onPress}
      hitSlop={slopTo(32, 32)}
      accessibilityRole={props.pressed === undefined ? "button" : "togglebutton"}
      accessibilityLabel={props.label}
      accessibilityState={props.pressed === undefined ? {} : { selected: props.pressed }}
      android_ripple={{ color: c.accent, borderless: true, radius: 18 }}
      style={[styles.action, props.pressed ? { backgroundColor: c.accent } : null]}
    >
      {props.children}
    </Press>
  );
}

/** The web's FileSurfaceFailure, also for states that are not errors (an unsupported file). */
function Message(props: { tone: "error" | "muted"; label: string; detail?: string | null; onRetry?: () => void; action?: ReactNode }) {
  const c = useChrome();
  const p = usePalette();
  return (
    <View accessibilityRole={props.tone === "error" ? "alert" : undefined} style={[styles.center, { gap: 12, paddingHorizontal: 24 }]}>
      <View style={{ gap: 4 }}>
        <Text style={[ui.xs, { textAlign: "center", color: props.tone === "error" ? c.errorForeground : p.muted }]}>{props.label}</Text>
        {props.detail ? <Text style={[ui.xs, { textAlign: "center", color: p.muted }]} selectable>{props.detail}</Text> : null}
      </View>
      {props.onRetry ? <Btn size="xs" variant="outline" label="Try again" onPress={props.onRetry} /> : null}
      {props.action}
    </View>
  );
}

function TextBody(props: {
  path: string;
  pages: TextPage[];
  target: FileTarget;
  preview: boolean;
  wrap: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  const { pages, target } = props;
  const { width: screen } = useWindowDimensions();
  const text = useMemo(() => pages.map((p) => p.text).join(""), [pages]);
  const more = pages.at(-1)!.nextOffset !== null;
  const remaining = more ? pages[0]!.size - pages.at(-1)!.nextOffset! : 0;
  const footer = more ? (
    <View style={styles.more}>
      <Btn size="xs" variant="outline" disabled={props.loadingMore} label={props.loadingMore ? "Loading" : `Show more (${formatBytes(remaining)} left)`} onPress={props.onLoadMore} />
    </View>
  ) : null;
  if (props.preview) {
    return (
      <ScrollView style={styles.fill} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        <Markdown text={text} cwd={dirnameOf(props.path)} documentImages width={panelWidth("right", screen) - 32} />
        {footer}
      </ScrollView>
    );
  }
  return <CodeLines path={props.path} text={text} line={target.line} endLine={target.endLine} wrap={props.wrap} footer={footer} />;
}

function ViewBody({ pairing, view, onOpen, onDownload }: { pairing: Pairing; view: Exclude<FileViewData, TextPage>; onOpen: (t: FileTarget) => void; onDownload: () => void }) {
  const p = usePalette();
  const c = useChrome();
  if (view.kind === "directory") {
    return (
      <ScrollView style={styles.fill} contentContainerStyle={{ paddingVertical: 4 }}>
        {view.entries.length === 0 ? <Text style={[ui.sm, { paddingHorizontal: 16, paddingVertical: 12, color: p.muted }]}>Empty folder</Text> : null}
        {view.entries.map((e) => (
          <Press
            key={e.name}
            onPress={() => onOpen({ path: `${view.path === "/" ? "" : view.path}/${e.name}`, ...(e.kind === "other" ? {} : { kind: e.kind }) })}
            accessibilityRole="button"
            accessibilityLabel={e.kind === "directory" ? `${e.name}, folder` : e.name}
            android_ripple={{ color: c.accent, foreground: true }}
            style={styles.entry}
          >
            {e.kind === "directory" ? <FolderIcon size={16} color={p.muted} /> : <FileIcon size={16} color={p.muted} />}
            <Text style={[ui.sm, { flex: 1, minWidth: 0, color: p.text }]} numberOfLines={1}>{e.name}</Text>
            {e.size !== null ? <Text style={[ui.xs, { color: p.muted }]}>{formatBytes(e.size)}</Text> : null}
          </Press>
        ))}
      </ScrollView>
    );
  }
  if (view.kind === "ambiguous") {
    return (
      <ScrollView style={styles.fill} contentContainerStyle={{ paddingBottom: 8 }}>
        <Text style={[ui.xs, { paddingHorizontal: 12, paddingBottom: 4, color: p.muted }]}>{plural(view.candidates.length, "candidate")}</Text>
        {view.candidates.map((candidate) => (
          <Press
            key={candidate}
            onPress={() => onOpen({ path: candidate })}
            accessibilityRole="button"
            accessibilityLabel={shortPath(candidate)}
            android_ripple={{ color: c.accent, foreground: true }}
            style={styles.entry}
          >
            <FileIcon size={16} color={p.muted} />
            <Text style={[ui.xs, { flex: 1, minWidth: 0, color: p.text }]} numberOfLines={1} ellipsizeMode="head">
              {candidate.startsWith(`${view.root}/`) ? candidate.slice(view.root.length + 1) : shortPath(candidate)}
            </Text>
          </Press>
        ))}
      </ScrollView>
    );
  }
  if (view.kind === "binary") return <Message tone="muted" label="File cannot be previewed" />;
  if (view.media === "image") return <PictureBody pairing={pairing} path={view.path} />;
  // PDF, audio and video play inline on the web; the app cannot send its device token to a player.
  return (
    <Message
      tone="muted"
      label={`A ${view.media} file cannot be shown in the app`}
      action={<Btn size="xs" variant="outline" label="Download original" icon={<DownloadIcon size={16} color={p.text} />} onPress={onDownload} />}
    />
  );
}

/** A picture file at its own size within the panel, never larger; a tap shows it full screen. */
function PictureBody({ pairing, path }: { pairing: Pairing; path: string }) {
  const { width: screen } = useWindowDimensions();
  const source = useMemo(() => pictureSource(pairing, fileRawUrl(path)), [pairing, path]);
  const [size, setSize] = useState<{ width: number; height: number } | "failed" | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    setSize(null);
    Image.getSizeWithHeaders(
      source.uri,
      source.headers,
      (width, height) => live && setSize({ width, height }),
      () => live && setSize("failed"),
    );
    return () => {
      live = false;
    };
  }, [source]);
  const onClose = useCallback(() => setOpen(false), []);
  if (size === null) {
    return (
      <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.center}>
        <ActivityIndicator size="small" />
      </View>
    );
  }
  if (size === "failed") return <Message tone="error" label="Could not load the image" />;
  const box = fitPreview(size.width, size.height, panelWidth("right", screen) - 32, 100_000);
  return (
    <ScrollView style={styles.fill} contentContainerStyle={{ padding: 16, alignItems: "center" }}>
      <Press onPress={() => setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel={`Enlarge ${basenameOf(path)}`} style={{ borderRadius: 2, overflow: "hidden" }}>
        <Image source={source} accessibilityLabel={basenameOf(path)} style={{ width: box.width, height: box.height }} resizeMode="contain" accessibilityIgnoresInvertColors />
      </Press>
      {open ? <FullScreenImage source={source} name={basenameOf(path)} onClose={onClose} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, minHeight: 36, marginBottom: 4 },
  actions: { flexDirection: "row", alignItems: "center", gap: 2 },
  action: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  more: { paddingHorizontal: 12, paddingVertical: 12, alignItems: "flex-start" },
  entry: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, paddingHorizontal: 12 },
});
