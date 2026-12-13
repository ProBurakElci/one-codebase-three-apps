/*
 * Checks the built EPUB:  node build/check.js
 *
 * Not a full EPUB validator - that is epubcheck's job, and epubcheck needs
 * Java. This covers the handful of mistakes a hand-written builder actually
 * makes, each of which produces a file that opens in one reader and is
 * rejected by another:
 *
 *   - mimetype not first, or compressed
 *   - a manifest entry pointing at a file that is not in the archive
 *   - a spine entry with no manifest item
 *   - XML that does not parse
 *   - a cover declared but missing
 *
 * It reads the archive back off disk rather than trusting what the builder
 * believes it wrote.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const ROOT = path.resolve(__dirname, "..");
const BOOK = require(path.join(ROOT, "book.json"));
const FILE = path.join(ROOT, "dist", BOOK.slug + ".epub");

let passed = 0;
let failed = 0;

function ok(label, condition, detail) {
  if (condition) {
    passed++;
    console.log("  ok    " + label);
  } else {
    failed++;
    console.log("  FAIL  " + label + (detail ? "   (" + detail + ")" : ""));
  }
}

/* ---------------- read the archive ---------------- */

if (!fs.existsSync(FILE)) {
  console.error("No EPUB at " + FILE + " - run build/epub.js first.");
  process.exit(2);
}

const buf = fs.readFileSync(FILE);

/** Walks the local file headers in order, which is what a reader sniffing the start does. */
function readEntries(buffer) {
  const entries = [];
  let i = 0;

  while (i + 30 <= buffer.length && buffer.readUInt32LE(i) === 0x04034b50) {
    const method = buffer.readUInt16LE(i + 8);
    const compressedSize = buffer.readUInt32LE(i + 18);
    const nameLength = buffer.readUInt16LE(i + 26);
    const extraLength = buffer.readUInt16LE(i + 28);

    const name = buffer.toString("utf8", i + 30, i + 30 + nameLength);
    const start = i + 30 + nameLength + extraLength;
    const body = buffer.subarray(start, start + compressedSize);

    entries.push({
      name: name,
      method: method,
      extraLength: extraLength,
      data: method === 0 ? body : zlib.inflateRawSync(body),
    });

    i = start + compressedSize;
  }

  return entries;
}

const entries = readEntries(buf);
const byName = new Map(entries.map((e) => [e.name, e]));

console.log("\n" + path.basename(FILE) + "  " +
  (buf.length / 1024).toFixed(0) + " KB, " + entries.length + " entries\n");

/* ---------------- the fixed shape ---------------- */

ok("every entry was readable", entries.length > 0);

const first = entries[0];
ok("the first entry is mimetype", first && first.name === "mimetype", first && first.name);
ok("mimetype is stored, not deflated", first && first.method === 0,
  first && "method " + first.method);
ok("mimetype has no extra field", first && first.extraLength === 0);
ok("mimetype holds exactly the right string",
  first && first.data.toString("utf8") === "application/epub+zip",
  first && JSON.stringify(first.data.toString("utf8")));

ok("META-INF/container.xml is present", byName.has("META-INF/container.xml"));

/* ---------------- the package document ---------------- */

const container = byName.get("META-INF/container.xml");
const rootPath = container
  ? (/full-path="([^"]+)"/.exec(container.data.toString("utf8")) || [])[1]
  : null;

ok("container.xml names a package document", !!rootPath, rootPath);
ok("the package document is in the archive", rootPath && byName.has(rootPath), rootPath);

const opf = rootPath && byName.has(rootPath)
  ? byName.get(rootPath).data.toString("utf8")
  : "";

const base = rootPath ? path.posix.dirname(rootPath) : "";

/* every manifest item must exist */
const items = [...opf.matchAll(/<item\s([^>]+)\/>/g)].map((m) => {
  const attrs = m[1];
  const get = (name) => (new RegExp(name + '="([^"]*)"').exec(attrs) || [])[1];
  return { id: get("id"), href: get("href"), type: get("media-type"), props: get("properties") };
});

ok("the manifest has items", items.length > 0, items.length + " items");

const missing = items
  .map((it) => path.posix.join(base, it.href))
  .filter((p) => !byName.has(p));
ok("every manifest item is in the archive" +
  (missing.length ? " (missing: " + missing.join(", ") + ")" : ""), missing.length === 0);

/* every spine entry must have a manifest item */
const ids = new Set(items.map((it) => it.id));
const spine = [...opf.matchAll(/<itemref\s+idref="([^"]+)"/g)].map((m) => m[1]);
const orphan = spine.filter((id) => !ids.has(id));

ok("the spine has entries", spine.length > 0, spine.length + " entries");
ok("every spine entry has a manifest item" +
  (orphan.length ? " (orphan: " + orphan.join(", ") + ")" : ""), orphan.length === 0);

/* EPUB 3 requires a nav document, declared with properties="nav" */
ok("a navigation document is declared",
  items.some((it) => (it.props || "").includes("nav")));

/* ---------------- metadata ---------------- */

ok("the title is set", opf.includes("<dc:title>" + escapeForCheck(BOOK.title)));
ok("a language is set", /<dc:language>\w/.test(opf));
ok("a unique identifier is set", /<dc:identifier id="book-id">\S/.test(opf));
ok("a modified timestamp is set", /dcterms:modified/.test(opf));
ok("the creator is the imprint, not a person",
  opf.includes("<dc:creator id=\"creator\">" + escapeForCheck(BOOK.imprint)));

function escapeForCheck(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* ---------------- the cover ---------------- */

const coverItem = items.find((it) => (it.props || "").includes("cover-image"));
ok("a cover image is declared", !!coverItem);
if (coverItem) {
  const coverPath = path.posix.join(base, coverItem.href);
  const cover = byName.get(coverPath);
  ok("the cover file is in the archive", !!cover);
  ok("the cover is a JPEG",
    cover && cover.data[0] === 0xff && cover.data[1] === 0xd8,
    cover && cover.data.subarray(0, 2).toString("hex"));
  ok("the cover is at least 50 KB, so it is not a placeholder",
    cover && cover.data.length > 50 * 1024,
    cover && (cover.data.length / 1024).toFixed(0) + " KB");
}

/* ---------------- the content ---------------- */

const xhtml = entries.filter((e) => e.name.endsWith(".xhtml"));
ok("there are content documents", xhtml.length > 0, xhtml.length + " files");

let unclosed = null;
let undeclared = null;
let words = 0;

for (const file of xhtml) {
  const text = file.data.toString("utf8");

  if (!/<\?xml/.test(text)) undeclared = file.name;

  /* the tags this builder emits, each of which it must close */
  for (const tag of ["html", "body", "head", "p", "h1", "h2", "ul", "ol", "pre"]) {
    const open = (text.match(new RegExp("<" + tag + "[\\s>]", "g")) || []).length;
    const close = (text.match(new RegExp("</" + tag + ">", "g")) || []).length;
    if (open !== close) unclosed = file.name + ": " + tag + " " + open + "/" + close;
  }

  words += text.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
}

ok("every content document declares XML", !undeclared, undeclared);
ok("every tag that is opened is closed", !unclosed, unclosed);
ok("the book has a plausible amount of text",
  words > 8000, words.toLocaleString("en-US") + " words");

/* no absolute paths or file:// left in the markup */
const leaked = xhtml.filter((f) =>
  /(src|href)="(file:|[A-Za-z]:\\|\/[A-Za-z])/.test(f.data.toString("utf8")));
ok("nothing links to a local path", leaked.length === 0,
  leaked.map((f) => f.name).join(", "));

console.log("\n" + passed + " passed, " + failed + " failed.\n");
process.exit(failed ? 1 : 0);
