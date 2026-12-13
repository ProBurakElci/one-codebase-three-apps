# Highlighting without a parser

The honest way to colour source code is to parse it. A real grammar, a real lexer, a syntax tree, and then every token is coloured by what it actually is. That is how an IDE does it, and it is why an IDE knows that `foo` on line 90 is the same variable as `foo` on line 12.

A code editor that fits in a browser tab cannot carry a parser for seventeen languages. So it does not parse. It scans.

This chapter is about the difference, about the two invariants that make a scanner safe to ship, and about why those two invariants are the only ones the tests really care about.

## A table, not seventeen parsers

Seventeen languages do not need seventeen implementations. Nearly everything that differs between them fits in a record:

```js
javascript: {
  name: "JavaScript",
  run: "js",
  ext: "js",
  line: "//", blockStart: "/*", blockEnd: "*/",
  quotes: ["\"", "'", "`"],
  keywords: "const let var function return if else for while do switch ...",
  literals: "true false null undefined NaN Infinity",
  builtins: "console Math JSON Object Array String Number Boolean ...",
},
```

Python differs by having `#` for comments, no block comment, and a different word list. SQL differs by being case-insensitive. HTML differs enough to need its own branch. That is the whole range: one scanner, one table, a couple of special cases.

The table earns its keep in a way that is not obvious until later. Because every part of the program reads it — the language menu, the file-extension mapping, the "can this run" badge, the message you get when you press Run on something that cannot — a single edit to one record corrects all of them at once. Chapter nine turns on exactly this property.

## Invariant one: never lose a character

The scanner walks the text and emits tokens:

```js
[{ type: "keyword", value: "const" },
 { type: "text",    value: " x = " },
 { type: "number",  value: "1" },
 { type: "text",    value: ";" }]
```

Concatenate every `value` and you must get the input back. Exactly. Byte for byte, including the weird ones.

This is not an aesthetic preference. The tokens become the highlighted layer, and the highlighted layer sits underneath a textarea holding the original text. Lose one character and every glyph after it is shifted; the caret and the colours stop agreeing, and the editor feels broken in the way described in the previous chapter.

So the first test is a round trip, run against every language with deliberately awful input:

```js
const AWKWARD = [
  "", "\n", "a", "const x = 1;", "// just a comment",
  "/* unterminated block comment", "\"unterminated string", "'\"`",
  "const s = \"he said \\\"hi\\\"\";", "a\n\n\nb", "\t\tindented",
  "emoji ünï 🙂 code", "x = 0x1F + 1e10 + 3.14;",
  "<div class=\"a\">text</div>", "# heading\n- item\n> quote",
  "SELECT * FROM t WHERE a = 'b';", "a".repeat(5000),
];

for (const id of LANGUAGE_IDS) {
  for (const input of AWKWARD) {
    if (plainText(tokenize(input, id)) !== input) { /* fail */ }
  }
}
```

Seventeen languages times seventeen inputs. The unterminated string and the unterminated block comment are the two that catch real bugs, because the natural way to write a string scanner is "advance until the closing quote" and the natural way is wrong when there is no closing quote: it runs off the end and silently drops the rest.

The emoji is there for a different reason. JavaScript strings are UTF-16, and an emoji is two code units. Any scanner that advances by a fixed number of units, or that uses a regular expression without the `u` flag and then slices on the match index, can split one in half and produce a lone surrogate. The round trip catches it.

## Invariant two: nothing reaches innerHTML unescaped

The tokens become HTML, and the HTML goes into the document:

```js
html += token.type === "text"
  ? safe
  : '<span class="t-' + token.type + '">' + safe + "</span>";
```

Where `safe` had better be escaped, because the input is whatever the user typed, and users of a code editor type this:

```html
<script>alert(1)</script>
```

If that reaches `innerHTML` as written, typing it into the editor executes it in the page. Not in the sandbox — in the page, with access to everything the page has. For this app the page holds the user's draft and the bridge to the desktop file system, so the worst case is not a popup.

Escaping is four lines and the order matters:

```js
function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")    // first, or it re-escapes the ones below
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
```

Ampersand first. Do `<` first and `&lt;` becomes `&amp;lt;` on the next pass.

The test does not check that `escapeHtml` is called. It checks the output, for every language, which is the difference between testing an implementation and testing a property:

```js
for (const id of LANGUAGE_IDS) {
  for (const input of DANGEROUS) {
    const html = toHtml(input, id);
    // the only angle brackets allowed are the ones this module wrote
    const withoutOurSpans = html.replace(/<\/?span[^>]*>/g, "");
    if (withoutOurSpans.includes("<") || withoutOurSpans.includes(">")) {
      /* fail */
    }
  }
}
```

Strip the spans the highlighter generated. If a single angle bracket remains, something got through. A future contributor who adds an eighteenth language and forgets to escape its one special case does not need to know this test exists; it will fail for them.

## What the scanner is allowed to get wrong

It will mis-colour things. A regular expression literal in JavaScript that contains a quote. A word that is a keyword in one context and an identifier in another. Nested template literals.

All of these are acceptable, and saying so out loud is what keeps the scope from growing. The editor is not a compiler. A wrong colour is a cosmetic defect that a user notices and shrugs at. A lost character is a broken caret. An unescaped bracket is a vulnerability.

Rank your failure modes, write tests for the two that matter, and let the third go.

## Speed

The whole document is re-highlighted on every keystroke. That sounds wasteful and it is, and for the sizes involved it is also the right call: no incremental parse to get wrong, no stale state.

The budget is written down as a test rather than left to opinion:

```js
const big = Samples.get("javascript").repeat(200);
const started = Date.now();
Highlight.toHtml(big, "javascript");
const took = Date.now() - started;

ok("highlighting " + Math.round(big.length / 1024) +
   " KB takes under 400 ms (took " + took + " ms)", took < 400);
```

Twenty-odd kilobytes in a few milliseconds, which is the size of a file people actually paste. If someone opens a two-megabyte log, it is slow, and the Android build refuses files over two megabytes for exactly this reason — a refusal with an explanation beats a frozen app, a theme the next chapter takes much further.
