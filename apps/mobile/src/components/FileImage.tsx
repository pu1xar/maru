// A picture a message names by file path (DESIGN.md 2d, 6e): a small preview under its paragraph,
// and a tap opens it full screen. The bytes come from the paired server's GET /api/file/raw with
// the device token in the request headers. The same preview draws the pictures an agent opened with
// a tool (ViewedImagePreview): the transcript's copy from GET /api/file/blob first, the file second. The size is read first (Image.getSizeWithHeaders), so a
// missing or unreadable file draws nothing instead of a broken box, and a picture takes the room it
// needs. Only the rows the timeline list has mounted hold a preview, which is the app's lazy load.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Image, Modal, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "./ui/Text.tsx";
import { FileIcon, ImageOffIcon, TriangleAlertIcon, XIcon } from "lucide-react-native";
import type { SentAttachment } from "../../../web/src/lib/composerAttachments.logic.ts";
import { fileRawUrl } from "../../../../packages/shared/src/files.ts";
import { fitPreview, pictureSource } from "../lib/fileImage.ts";
import type { FileImageRef } from "../lib/markdownFiles.ts";
import type { Pairing } from "../lib/pairing.ts";
import { usePalette } from "../theme.ts";
import { type } from "../typography.ts";
import { withAlpha } from "./markdownModel.ts";
import { tones } from "../lib/timelineTones.ts";
import { Press } from "./Press.tsx";
import { useFileOpen } from "./files/FileOpenContext.ts";

/** The pairing the pictures load with; null outside a paired session view (no preview then). */
export const FilePairingCtx = createContext<Pairing | null>(null);

/** The widest and tallest a preview draws (the web's 20rem by 12rem), further limited by the screen. */
const PREVIEW_MAX_WIDTH = 320;
const PREVIEW_MAX_HEIGHT = 192;
/** Width taken by the conversation's side padding and the message column. */
const SCREEN_MARGIN = 48;

export function FileImagePreview({ image }: { image: FileImageRef }) {
  const urls = useMemo(() => [fileRawUrl(image.path)], [image.path]);
  return <PicturePreview urls={urls} name={image.name} />;
}

/** The picture an agent opened with a tool; `urls` are the server-relative sources in the order tried (viewedImageUrls). */
export function PicturePreview({ urls, name }: { urls: readonly string[]; name: string }) {
  const pairing = useContext(FilePairingCtx);
  const p = usePalette();
  const { width: screenWidth } = useWindowDimensions();
  // The next source is tried when one cannot be read; the last failure draws nothing.
  const [attempt, setAttempt] = useState(0);
  const urlsKey = urls.join("\n");
  useEffect(() => setAttempt(0), [urlsKey]);
  const url = urls[attempt];
  const source = useMemo(() => (pairing && url !== undefined ? pictureSource(pairing, url) : null), [pairing, url]);
  const [size, setSize] = useState<{ width: number; height: number } | "failed" | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!source) return;
    let live = true;
    setSize(null);
    Image.getSizeWithHeaders(
      source.uri,
      source.headers,
      (width, height) => live && setSize({ width, height }),
      () => {
        if (!live) return;
        setSize("failed");
        setAttempt((n) => n + 1);
      },
    );
    return () => {
      live = false;
    };
  }, [source]);
  if (!source || size === null || size === "failed") return null;
  const box = fitPreview(size.width, size.height, Math.min(PREVIEW_MAX_WIDTH, screenWidth - SCREEN_MARGIN), PREVIEW_MAX_HEIGHT);
  if (box.width === 0) return null;
  return (
    <View style={styles.wrap}>
      <Press
        onPress={() => setOpen(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={`View ${name} larger`}
        style={[styles.thumb, { width: box.width, height: box.height, borderColor: p.border }]}
      >
        <Image source={source} style={{ width: box.width, height: box.height }} resizeMode="contain" accessibilityIgnoresInvertColors />
      </Press>
      {open ? <FullScreenImage source={source} name={name} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

/**
 * A picture a Markdown document names by file path, drawn as the picture itself at the width of the text and never
 * larger than its own size (web MarkdownDocumentImage in the file view), where a message draws a chip with a small
 * preview. A tap opens it full screen. A file that is missing or unreadable draws `fallback` (the file chip) instead.
 */
export function DocumentImage({ path, name, alt, maxWidth, fallback }: { path: string; name: string; alt: string; maxWidth: number; fallback: ReactNode }) {
  const pairing = useContext(FilePairingCtx);
  const p = usePalette();
  const source = useMemo(() => (pairing ? pictureSource(pairing, fileRawUrl(path)) : null), [pairing, path]);
  const [size, setSize] = useState<{ width: number; height: number } | "failed" | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!source) {
      setSize("failed");
      return;
    }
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
  if (size === "failed") return <>{fallback}</>;
  if (size === null || !source) return null;
  const box = fitPreview(size.width, size.height, maxWidth, 100_000);
  if (box.width === 0) return <>{fallback}</>;
  return (
    <View style={{ marginVertical: 8, alignItems: "flex-start" }}>
      <Press onPress={() => setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel={`Enlarge ${name}`} style={{ borderRadius: 6, overflow: "hidden", width: box.width, height: box.height, borderColor: p.border }}>
        <Image source={source} accessibilityLabel={alt || name} style={{ width: box.width, height: box.height }} resizeMode="contain" accessibilityIgnoresInvertColors />
      </Press>
      {open ? <FullScreenImage source={source} name={name} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

/** Where a picture URL loads from: a server-relative one with the device token, a web address as it is. */
function attachmentSource(pairing: Pairing | null, url: string): { uri: string; headers: Record<string, string> } | null {
  if (/^https?:\/\//i.test(url)) return { uri: url, headers: {} };
  return pairing ? pictureSource(pairing, url) : null;
}

/** A sent message's picture tile: 4:3 and cropped in a grid, a lone one 192 tall at its own shape (web MessageAttachments). */
function AttachmentTile({ url, name, lone, onFailed }: { url: string; name: string; lone: boolean; onFailed: () => void }) {
  const pairing = useContext(FilePairingCtx);
  const p = usePalette();
  const [open, setOpen] = useState(false);
  const [aspect, setAspect] = useState<number | null>(null);
  const source = useMemo(() => attachmentSource(pairing, url), [pairing, url]);
  useEffect(() => {
    if (!source) {
      onFailed();
      return;
    }
    if (!lone) return;
    let live = true;
    Image.getSizeWithHeaders(source.uri, source.headers, (w, h) => live && h > 0 && setAspect(w / h), () => live && onFailed());
    return () => {
      live = false;
    };
  }, [source, lone, onFailed]);
  if (!source || (lone && aspect === null)) return null;
  const box = lone
    ? { height: 192, width: Math.max(96, Math.round(192 * (aspect ?? 1))), maxWidth: "100%" as const, borderRadius: 12 }
    : { width: "100%" as const, aspectRatio: 4 / 3, borderRadius: 8, borderWidth: 1, borderColor: withAlpha(p.border, 0.8) };
  return (
    <>
      <Press onPress={() => setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel={`Enlarge ${name}`} style={[{ overflow: "hidden", backgroundColor: withAlpha(p.bg, 0.7) }, box]}>
        <Image source={source} style={{ width: "100%", height: "100%" }} resizeMode="cover" onError={onFailed} accessibilityIgnoresInvertColors />
      </Press>
      {open ? <FullScreenImage source={source} name={name} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/**
 * The pictures a sent message carries: two columns of 4:3 tiles up to 210 wide, or one picture at its own
 * shape when the message has no words (web MessageAttachments). A picture that cannot load is reported
 * through `onFailed` so its name draws as a row instead.
 */
export function AttachmentPictures({ pictures, standalone, onFailed }: { pictures: ReadonlyArray<{ key: string; url: string; name: string }>; standalone: boolean; onFailed: (key: string) => void }) {
  const lone = standalone && pictures.length === 1;
  return (
    <View style={lone ? { maxWidth: "100%", alignSelf: "flex-start" } : { maxWidth: 210, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {pictures.map((a) => (
        <View key={a.key} style={lone ? undefined : { width: "48%", flexGrow: 1 }}>
          <AttachmentTile url={a.url} name={a.name} lone={lone} onFailed={() => onFailed(a.key)} />
        </View>
      ))}
    </View>
  );
}

/**
 * What a message carries (web MessageAttachments): its pictures as tiles (a picture the server has no copy of,
 * or one that fails to load, draws as a row with its name) and its files one row each, icon and name.
 */
export function AttachmentRows({ attachments, standalone }: { attachments: readonly SentAttachment[]; standalone: boolean }) {
  const p = usePalette();
  const open = useFileOpen();
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const onFailed = useCallback((key: string) => setFailed((prev) => (prev.has(key) ? prev : new Set(prev).add(key))), []);
  const pictures = attachments.filter((a) => a.kind === "image" && a.url !== null && !failed.has(a.key));
  const rows = attachments.filter((a) => !pictures.includes(a));
  return (
    <View style={{ gap: 4 }}>
      {pictures.length > 0 ? <AttachmentPictures pictures={pictures.map((a) => ({ key: a.key, url: a.url!, name: a.name }))} standalone={standalone} onFailed={onFailed} /> : null}
      {rows.map((a) => {
        const Icon = a.kind === "image" ? ImageOffIcon : FileIcon;
        const label = (
          <>
            <Icon size={16} color={p.muted} />
            <Text numberOfLines={1} style={[type.row, { color: p.text, flex: 1 }]}>{a.name}</Text>
          </>
        );
        // A file row with a path opens the file in the Files panel (web MessageAttachments).
        const path = a.path;
        return path && open ? (
          <Press key={a.key} onPress={() => open({ path })} accessibilityRole="button" accessibilityLabel={`Open ${a.name}`} style={styles.attachmentRow}>
            {label}
          </Press>
        ) : (
          <View key={a.key} style={styles.attachmentRow}>
            {label}
          </View>
        );
      })}
    </View>
  );
}

/**
 * A picture a message's markdown loads from a web address, under its paragraph at its own size up to 30rem
 * (web ChatMarkdownImage). One that cannot be read draws the web's notice in its place.
 */
export function RemoteImage({ src, alt }: { src: string; alt: string }) {
  const p = usePalette();
  const { width: screenWidth } = useWindowDimensions();
  const [size, setSize] = useState<{ width: number; height: number } | "failed" | null>(null);
  useEffect(() => {
    let live = true;
    setSize(null);
    Image.getSize(src, (width, height) => live && setSize({ width, height }), () => live && setSize("failed"));
    return () => {
      live = false;
    };
  }, [src]);
  if (size === null) return null;
  if (size === "failed") {
    return (
      <View style={[styles.imageNotice, { borderColor: withAlpha(p.border, 0.4), backgroundColor: withAlpha(tones(p).muted, 0.4) }]}>
        <TriangleAlertIcon size={14} color={p.muted} />
        <Text style={[type.small, { color: p.muted, flexShrink: 1 }]}>{["Image cannot be shown", alt].filter(Boolean).join(", ")}</Text>
      </View>
    );
  }
  const box = fitPreview(size.width, size.height, Math.min(480, screenWidth - SCREEN_MARGIN), 480);
  if (box.width === 0) return null;
  return <Image source={{ uri: src }} accessibilityLabel={alt} style={[styles.remote, { width: box.width, height: box.height }]} resizeMode="contain" accessibilityIgnoresInvertColors />;
}

export function FullScreenImage(props: { source: { uri: string; headers: Record<string, string> }; name: string; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={props.onClose}>
      <View style={styles.full}>
        <Pressable style={StyleSheet.absoluteFill} onPress={props.onClose} accessibilityLabel="Close" />
        {failed ? (
          <Text style={[type.body, styles.failed]}>Could not load the image. The file may have been moved or deleted</Text>
        ) : (
          <Image
            source={props.source}
            style={styles.fullImage}
            resizeMode="contain"
            onError={() => setFailed(true)}
            pointerEvents="none"
            accessibilityIgnoresInvertColors
          />
        )}
        <Text style={[type.tiny, styles.name]} numberOfLines={1}>
          {props.name}
        </Text>
        <Press onPress={props.onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
          <XIcon size={22} color="#ffffff" />
        </Press>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 8, alignItems: "flex-start" },
  attachmentRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  remote: { marginTop: 8, borderRadius: 0 },
  imageNotice: { marginTop: 8, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 6, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4 },
  thumb: { borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  full: { flex: 1, backgroundColor: "rgba(0,0,0,0.94)", justifyContent: "center", paddingTop: 48, paddingBottom: 56 },
  fullImage: { flex: 1, width: "100%" },
  failed: { color: "#ffffff", textAlign: "center", paddingHorizontal: 32 },
  name: { position: "absolute", left: 16, right: 16, bottom: 24, color: "rgba(255,255,255,0.8)", textAlign: "center" },
  close: { position: "absolute", top: 40, right: 16, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.16)" },
});
