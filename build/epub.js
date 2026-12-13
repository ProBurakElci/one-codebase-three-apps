/*
 * Builds the EPUB:  node build/epub.js
 *
 * An EPUB is a ZIP with a fixed shape, and the shape has one rule that trips
 * every general-purpose zip tool: the first entry must be a file called
 * "mimetype", stored uncompressed, with no extra field. Reading software is
 * allowed to sniff the first thirty-odd bytes of the archive to decide what
 * it is holding, so a deflated mimetype entry produces a file that some
 * readers open and others reject.
 *
 * That is why this writes the ZIP itself rather than shelling out. zlib is in
 * Node already, so the whole build needs nothing installed.
 *
 * Out: dist/<slug>.epub
 */
"use strict";

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const ROOT = path.resolve(__dirname, "..");
const BOOK = require(path.join(ROOT, "book.json"));

/* ---------------- a minimal zip writer ---------------- */

/*
 * Only what an EPUB needs: store or deflate, no directory entries, no zip64.
 * A book of a few hundred kilobytes never comes near the limits that would
 * make those necessary.
 */
function zip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, "utf8");

    const stored = entry.store === true;
    const body = stored ? raw : zlib.deflateRawSync(raw, { level: 9 });
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);               // version needed
    local.writeUInt16LE(0, 6);                // flags
    local.writeUInt16LE(stored ? 0 : 8, 8);   // 0 = store, 8 = deflate
    local.writeUInt16LE(0, 10);               // time
    local.writeUInt16LE(0, 12);               // date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);               // no extra field

    chunks.push(local, name, body);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);                 // version made by
    dir.writeUInt16LE(20, 6);                 // version needed
    dir.writeUInt16LE(0, 8);
    dir.writeUInt16LE(stored ? 0 : 8, 10);
    dir.writeUInt16LE(0, 12);
    dir.writeUInt16LE(0, 14);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(body.length, 20);
    dir.writeUInt32LE(raw.length, 24);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt16LE(0, 30);
    dir.writeUInt16LE(0, 32);
    dir.writeUInt16LE(0, 34);
    dir.writeUInt16LE(0, 36);
    dir.writeUInt32LE(0, 38);
    dir.writeUInt32LE(offset, 42);

    central.push(dir, name);
    offset += local.length + name.length + body.length;
  }

  const dirBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dirBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...chunks, dirBuf, end]);
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

/* ---------------- markdown, only what the book uses ---------------- */

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Inline spans. Code first, so nothing inside backticks is re-read. */
function inline(text) {
  const code = [];
  let out = text.replace(/`([^`]+)`/g, (_, body) => {
    code.push("<code>" + escapeHtml(body) + "</code>");
    return "\u0000" + (code.length - 1) + "\u0000";
  });

  out = escapeHtml(out);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');

  // en dashes and quotes, so the text reads like a book rather than a README
  out = out.replace(/ - /g, " — ");
  out = out.replace(/\.\.\./g, "…");

  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => code[Number(i)]);
}

function markdown(src) {
  const lines = src.split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) { i++; continue; }

    /* fenced code */
    if (line.startsWith("```")) {
      const body = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) body.push(lines[i++]);
      i++;
      out.push("<pre><code>" + escapeHtml(body.join("\n")) + "</code></pre>");
      continue;
    }

    /* headings */
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      out.push("<h" + level + ">" + inline(heading[2]) + "</h" + level + ">");
      i++;
      continue;
    }

    /* an aside, for the short asides between sections */
    if (line.startsWith("> ")) {
      const body = [];
      while (i < lines.length && lines[i].startsWith("> ")) body.push(lines[i++].slice(2));
      out.push('<blockquote><p>' + inline(body.join(" ")) + "</p></blockquote>");
      continue;
    }

    /* lists */
    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push("<li>" + inline(lines[i].replace(/^[-*]\s+/, "")) + "</li>");
        i++;
      }
      out.push("<ul>" + items.join("") + "</ul>");
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push("<li>" + inline(lines[i].replace(/^\d+\.\s+/, "")) + "</li>");
        i++;
      }
      out.push("<ol>" + items.join("") + "</ol>");
      continue;
    }

    /* a paragraph runs until a blank line */
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|[-*]\s|\d+\.\s|> )/.test(lines[i])) {
      para.push(lines[i++]);
    }
    out.push("<p>" + inline(para.join(" ")) + "</p>");
  }

  return out.join("\n");
}

/* ---------------- the book ---------------- */

const CSS = `
html { font-size: 100%; }

body {
  margin: 0 5%;
  line-height: 1.6;
  font-family: Georgia, "Iowan Old Style", "Times New Roman", serif;
  /* no colour and no background: a reader's own theme, night mode included,
     has to win, and a hard-coded white page defeats it */
  text-align: left;
  widows: 2;
  orphans: 2;
}

h1, h2, h3, h4 {
  font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
  line-height: 1.25;
  font-weight: 600;
  page-break-after: avoid;
  break-after: avoid;
}

h1 {
  font-size: 1.7em;
  margin: 2.2em 0 1.2em;
  text-align: left;
}

h2 { font-size: 1.22em; margin: 2em 0 0.7em; }
h3 { font-size: 1.05em; margin: 1.6em 0 0.5em; }

p { margin: 0 0 0.3em; text-indent: 1.2em; }

/* the first paragraph after any heading is not indented - a typesetting
   convention old enough that breaking it looks like a mistake */
h1 + p, h2 + p, h3 + p, blockquote + p, pre + p, ul + p, ol + p {
  text-indent: 0;
  margin-top: 0.9em;
}

pre {
  font-family: "SF Mono", Menlo, Consolas, "Courier New", monospace;
  font-size: 0.78em;
  line-height: 1.45;
  white-space: pre-wrap;
  word-wrap: break-word;
  margin: 1.3em 0;
  padding: 0.9em 1em;
  border-left: 3px solid #999;
  page-break-inside: avoid;
}

code {
  font-family: "SF Mono", Menlo, Consolas, "Courier New", monospace;
  font-size: 0.85em;
}

pre code { font-size: 1em; }

blockquote {
  margin: 1.4em 1.5em;
  font-style: italic;
}
blockquote p { text-indent: 0; }

ul, ol { margin: 1.1em 0; padding-left: 1.6em; }
li { margin-bottom: 0.45em; }

a { text-decoration: underline; }

.title-page { margin-top: 22%; text-align: center; }
.title-page h1 { font-size: 2.3em; margin-bottom: 0.3em; text-align: center; }
.title-page .sub {
  font-size: 1.05em;
  font-style: italic;
  margin-bottom: 4em;
  text-indent: 0;
  display: block;
}
.title-page .imprint {
  font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
  font-size: 0.85em;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  text-indent: 0;
}

.front p { text-indent: 0; margin-bottom: 1em; }
.front { font-size: 0.92em; }

nav ol { list-style: none; padding-left: 0; }
nav li { margin-bottom: 0.7em; }
nav a { text-decoration: none; }
`;

function page(title, body, extraClass) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${BOOK.language}">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body${extraClass ? ' class="' + extraClass + '"' : ""}>
${body}
</body>
</html>`;
}

function build() {
  const files = [];
  const chapters = [];

  /* the manuscript, in file-name order */
  const names = fs.readdirSync(path.join(ROOT, "manuscript"))
    .filter((n) => n.endsWith(".md"))
    .sort();

  if (!names.length) {
    console.error("No chapters in manuscript/");
    process.exit(1);
  }

  let words = 0;

  for (const name of names) {
    const src = fs.readFileSync(path.join(ROOT, "manuscript", name), "utf8");
    const titleLine = /^#\s+(.*)$/m.exec(src);
    const title = titleLine ? titleLine[1] : name.replace(/\.md$/, "");
    const id = name.replace(/\.md$/, "").replace(/[^a-z0-9]+/gi, "-");

    words += src.split(/\s+/).filter(Boolean).length;

    /*
     * Front matter is listed in book.json, not guessed from the file name.
     * It was once /^0/, which quietly swept up every chapter from 02 to 09
     * and rendered two thirds of the book in the smaller front-matter style.
     */
    const isFront = BOOK.frontMatter.indexOf(name.replace(/\.md$/, "")) !== -1;
    chapters.push({ id, title, href: id + ".xhtml", inToc: !/^00-title/.test(name) });
    files.push({
      name: "OEBPS/" + id + ".xhtml",
      data: page(title, markdown(src), isFront ? "front" : null),
    });
  }

  /* cover */
  const coverPath = path.join(ROOT, "cover", "cover.jpg");
  const hasCover = fs.existsSync(coverPath);
  if (hasCover) {
    files.push({ name: "OEBPS/cover.jpg", data: fs.readFileSync(coverPath) });
    files.push({
      name: "OEBPS/cover.xhtml",
      data: page("Cover",
        '<div style="text-align:center;margin:0;padding:0;">' +
        '<img src="cover.jpg" alt="' + escapeHtml(BOOK.title) + '" style="max-width:100%;height:auto;"/>' +
        "</div>"),
    });
  }

  /* the table of contents, which EPUB 3 wants as a real page */
  const tocItems = chapters
    .filter((c) => c.inToc)
    .map((c) => '<li><a href="' + c.href + '">' + escapeHtml(c.title) + "</a></li>")
    .join("\n");

  files.push({
    name: "OEBPS/nav.xhtml",
    data: `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${BOOK.language}">
<head><meta charset="utf-8"/><title>Contents</title>
<link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
<nav epub:type="toc" id="toc"><h1>Contents</h1>
<ol>
${tocItems}
</ol>
</nav>
</body>
</html>`,
  });

  files.push({ name: "OEBPS/style.css", data: CSS });

  /* the package document */
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="style.css" media-type="text/css"/>',
  ];
  if (hasCover) {
    manifest.push('<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>');
    manifest.push('<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>');
  }
  for (const c of chapters) {
    manifest.push('<item id="' + c.id + '" href="' + c.href + '" media-type="application/xhtml+xml"/>');
  }

  const spine = [];
  if (hasCover) spine.push('<itemref idref="cover"/>');
  for (const c of chapters) spine.push('<itemref idref="' + c.id + '"/>');
  spine.splice(hasCover ? 1 : 0, 0, '<itemref idref="nav"/>');

  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  files.push({
    name: "OEBPS/content.opf",
    data: `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${BOOK.language}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">${escapeHtml(BOOK.identifier)}</dc:identifier>
    <dc:title>${escapeHtml(BOOK.title)}</dc:title>
    <dc:creator id="creator">${escapeHtml(BOOK.imprint)}</dc:creator>
    <dc:publisher>${escapeHtml(BOOK.imprint)}</dc:publisher>
    <dc:language>${BOOK.language}</dc:language>
    <dc:description>${escapeHtml(BOOK.description)}</dc:description>
    <dc:rights>${escapeHtml(BOOK.rights)}</dc:rights>
    <dc:date>${BOOK.published}</dc:date>
${BOOK.subjects.map((s) => "    <dc:subject>" + escapeHtml(s) + "</dc:subject>").join("\n")}
    <meta property="dcterms:modified">${now}</meta>
    <meta refines="#creator" property="role" scheme="marc:relators">aut</meta>
${hasCover ? '    <meta name="cover" content="cover-image"/>' : ""}
  </metadata>
  <manifest>
${manifest.map((m) => "    " + m).join("\n")}
  </manifest>
  <spine>
${spine.map((s) => "    " + s).join("\n")}
  </spine>
</package>`,
  });

  /* the two fixed files every EPUB has */
  files.push({
    name: "META-INF/container.xml",
    data: `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  });

  /* mimetype goes first and uncompressed, or some readers refuse the file */
  const entries = [{ name: "mimetype", data: "application/epub+zip", store: true }, ...files];

  const out = path.join(ROOT, "dist", BOOK.slug + ".epub");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, zip(entries));

  const size = fs.statSync(out).size;
  console.log("  " + chapters.length + " sections, " + words.toLocaleString("en-US") + " words");
  console.log("  cover: " + (hasCover ? "yes" : "NO - run cover/make-cover.js"));
  console.log("  " + path.relative(ROOT, out) + "  " + (size / 1024).toFixed(0) + " KB");
}

build();
