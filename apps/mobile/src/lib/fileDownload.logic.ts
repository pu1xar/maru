// What the file view's "Download original" needs to know about a file before it is saved to a folder the
// user picks (lib/fileDownload.ts): the media type to create it with (Android's folder picker names the
// file from it, and an unknown type can get a ".bin" suffix). React Native-free, so node tests run it.

const MIME: Readonly<Record<string, string>> = {
  md: "text/markdown", markdown: "text/markdown", txt: "text/plain", log: "text/plain", csv: "text/csv", tsv: "text/tab-separated-values",
  json: "application/json", xml: "application/xml", yml: "application/yaml", yaml: "application/yaml",
  html: "text/html", htm: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript", ts: "text/plain", tsx: "text/plain",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp",
  pdf: "application/pdf", zip: "application/zip", gz: "application/gzip", tar: "application/x-tar",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
};

/** The media type to save `name` as, from its extension; the generic binary type for an unknown one. */
export function mimeOfName(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return MIME[ext] ?? "application/octet-stream";
}
