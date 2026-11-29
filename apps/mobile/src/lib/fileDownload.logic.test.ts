import assert from "node:assert/strict";
import { test } from "node:test";
import { mimeOfName } from "./fileDownload.logic.ts";

test("a file is saved with the media type of its extension, any case, and the generic type when unknown", () => {
  assert.equal(mimeOfName("README.md"), "text/markdown");
  assert.equal(mimeOfName("Shot.PNG"), "image/png");
  assert.equal(mimeOfName("a.b.tar"), "application/x-tar");
  assert.equal(mimeOfName("report.pdf"), "application/pdf");
  assert.equal(mimeOfName("Makefile"), "application/octet-stream");
  assert.equal(mimeOfName(".gitignore"), "application/octet-stream", "a leading dot is a name, not an extension");
  assert.equal(mimeOfName("x.weird"), "application/octet-stream");
});
