# The editor that is not a framework

The first instinct, writing a code editor, is to reach for one that exists. CodeMirror and Monaco are both excellent, both maintained by people who have thought about this far longer than you have, and both are the right answer for most projects.

They were the wrong answer for this one, and the reason is worth more than the conclusion.

Monaco is roughly five megabytes. CodeMirror 6, configured for a handful of languages, lands in the high hundreds of kilobytes. For an app whose entire pitch is that it is small, offline and inspectable, a dependency larger than everything else combined is not a detail. It also puts a large amount of code you did not write inside the process that runs code your users paste, which is the one place you want to understand every line.

So: write it. The question is how much of it.

## What a textarea already does

Here is the part most hand-written editors get wrong. They reimplement the caret.

Once you draw your own caret you have signed up for selection, for double-click-to-select-word, for triple-click, for shift-arrow, for Home and End, for right-to-left text, for input method editors — which is how a billion people type Chinese, Japanese and Korean — for the Android keyboard's autocorrect, for screen readers, and for undo. Undo alone is a research project. People get three of these right and ship, and the result is an editor that is subtly hostile in ways its author never notices because its author types English on a laptop.

A `<textarea>` has all of it, correct, for free, in every browser, on every platform, tested by a billion users.

So the editor keeps the textarea and solves the only problem the textarea has: it cannot colour text.

## Two layers, one geometry

The trick is old and it is still the best one. Put a `<pre>` underneath holding a syntax-highlighted copy of the same text. Put the textarea on top with transparent text and a visible caret. Scroll them together.

```
.layer, .code textarea {
  margin: 0;
  padding: 14px 16px;
  border: 0;
  font-family: var(--code-font);
  font-size: var(--code-size);
  line-height: var(--code-line);
  tab-size: 2;
  white-space: pre;
  word-wrap: normal;
  overflow: auto;
  position: absolute;
  inset: 0;
}

.layer { pointer-events: none; z-index: 1; }

.code textarea {
  z-index: 2;
  background: transparent;
  color: transparent;
  caret-color: var(--accent);
}
```

Read that block again, because the comment above it in the real file is the most important comment in the project:

> The textarea and the highlighted layer must agree on every metric that moves a glyph, or the caret drifts away from the text under it.

Every metric. Font family, size, line height, letter spacing, padding, border, tab size, white-space handling, word wrap. Get one wrong by a pixel and the caret sits a pixel off at character one and a hundred pixels off at character four hundred. Users will not report this as "the layers disagree". They will report that the editor feels broken, and they will be right.

This is why both selectors are written as one rule with one body. Not two rules that happen to match — one rule, so that changing the font means changing it in a place where you cannot change it for only one of them. The shared declaration is the enforcement mechanism.

## Painting

Painting is three lines of real work.

```js
function paint() {
  const code = textarea.value;

  // A trailing newline would otherwise collapse and the last line would
  // sit half a row out of step with the textarea.
  layer.innerHTML = global.Highlight.toHtml(code + "\n", language);

  lineCount = code.split("\n").length;
  markCaret();
  sync();
}
```

The appended newline is the kind of detail that costs an afternoon. HTML collapses a trailing newline inside `<pre>`; a textarea does not. Without it, the last line of the highlighted layer sits half a line-height above the last line of the text, and only when the file ends in a newline, which it does roughly always.

`sync()` copies the textarea's scroll position onto the layer. It runs on every scroll event, so it must do nothing but assign:

```js
function sync() {
  layer.scrollTop = textarea.scrollTop;
  layer.scrollLeft = textarea.scrollLeft;
  gutter.scrollTop = textarea.scrollTop;
  placeBand(shownRow < 0 ? 0 : shownRow);
}
```

## The three things worth adding

A plain textarea is wrong for code in exactly three ways, and fixing them is the entire value the editor adds over the browser.

**Tab should indent, not leave.** Tab moves focus out of a form field, which is correct for forms and maddening for code. Intercept it, insert two spaces, and make Shift+Tab remove them. With a selection, indent every line in it.

**Enter should keep the indentation.** Measure the leading whitespace of the current line and insert it after the newline. Three lines of code, and without it the editor is unusable for anything longer than a snippet.

**Brackets and quotes should close themselves** — and, less obviously, typing the closing character when it is already there should step over it rather than inserting a second one.

All three mutate text, and here is where the earlier decision pays back. The naive way to change a textarea's value is assignment:

```js
textarea.value = before + inserted + after;   // wrong
```

That works, and it destroys the undo stack. One `Ctrl+Z` and the user's last twenty minutes are gone, because as far as the browser is concerned the whole document was replaced by a different document.

The way that preserves undo is a deprecated API with no replacement:

```js
if (document.execCommand) {
  // deprecated, and still the only way to insert text without throwing
  // away the undo history in every browser that matters
  document.execCommand("insertText", false, text);
} else {
  textarea.setRangeText(text, start, end, "end");
}
```

`execCommand` has been formally deprecated for years. `setRangeText` is the modern replacement and it does not participate in the undo stack in several browsers. So the editor calls the deprecated one first and falls back to the modern one, which is the opposite of what a linter will tell you to do, and it is correct. When the standards and the users disagree, the users win; leave a comment saying why so the next person does not "fix" it.

## What this buys

The whole editing surface is about two hundred lines. It supports every keyboard on earth, every input method, undo, accessibility, and text selection, because it did not reimplement any of them. It has no dependencies, so there is no version to bump and no supply chain to audit.

And it is small enough to read in a sitting, which matters more than it sounds: this is the code wrapped around a sandbox that runs strangers' JavaScript. Everything the next chapters do about safety rests on the assumption that you can know what this file does. Five megabytes of someone else's editor would make that assumption a lie.
