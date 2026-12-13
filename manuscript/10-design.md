# Colours that come from somewhere

The editor used to be navy and cyan. It looked fine. If you had asked why any particular colour was that colour, the answer was that it looked fine.

That is not a design system. It is a set of decisions with no source, which means no way to settle the next one except by having the same argument again.

## Borrowing a theme on purpose

The replacement is Xcode's Default (Dark) and Default (Light) syntax themes, value for value, with macOS chrome around them.

Not an approximation. The actual values:

```
--t-keyword: #fc5fa3;
--t-literal: #d0a8ff;
--t-builtin: #5dd8ff;
--t-call:    #67b7a4;
--t-string:  #fc6a5d;
--t-number:  #d0bf69;
--t-comment: #6c7986;
```

Taking an existing theme is not a lack of imagination; it is picking a reference that has been tested by millions of people over a decade, on real code, in both appearances, by people who measured contrast. Every colour now has a source, and "why is a keyword pink" has an answer that is not "I liked it".

The practical benefit arrives on the next decision. A new token type needs a colour; you look at what the reference does with that category rather than inventing one and hoping it harmonises.

## One rule that makes light and dark possible

Every colour is a token defined twice, and nothing below the top of the stylesheet names a colour at all.

```css
:root {
  --bg: #1f1f24;
  --text: #e8e8ea;
  --accent: #0a84ff;
  /* ... */
}

@media (prefers-color-scheme: light) {
  :root:not([data-theme="dark"]) {
    --bg: #ffffff;
    --text: #1d1d1f;
    --accent: #007aff;
  }
}

:root[data-theme="light"] { /* the same light values */ }
```

The rule — *no literal colours below the token block* — is the entire mechanism. Light and dark cannot drift apart because there is no second place to edit. It is also why adding a third appearance later is a block of values rather than an audit.

The three-state switch follows the platform convention: follow the system, or pin it. "Auto" is the *absence* of a saved preference rather than a stored value, so somebody who never touches the switch keeps following their system forever, including through a change of mind a year later.

```js
const THEMES = ["auto", "light", "dark"];

function applyTheme(name) {
  if (name === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = name;
}
```

## The seam between the page and the platform

A page can paint itself. It cannot paint the status bar above it, or the window behind it before it loads.

On Android that means the theme has to exist twice: once as CSS tokens and once as Android resources, in `values/` and `values-night/`, with matching values and a comment in each saying so. A white page under a dark status bar looks broken in a way users cannot name but do notice.

```xml
<style name="Theme.Codepad" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:statusBarColor">@color/bar</item>
    <item name="android:windowBackground">@color/window</item>
    <item name="android:windowLightStatusBar">true</item>
</style>
```

`windowLightStatusBar` is what makes the clock and battery icon readable: true in the light resources, false in the night ones. Forget it and half your users have a white clock on a white bar.

On the desktop the same seam is the window's background colour, mentioned in chapter seven. It is shown for the instant before the page paints, so a stale value there flashes the wrong appearance on every single launch.

Both are places where "the design" is not a stylesheet but an agreement between two systems, and agreements need to be written down in both.

## A repaint is an audit

Two real bugs surfaced during the recolouring, and neither was a colour.

The desktop window's background was still the old navy, hard-coded. Invisible against a dark palette; obvious the moment the app could be light.

And a button on Android had never been given its CSS class. It had been falling back to the browser's default button the whole time — a light grey slab that was unremarkable against the old dark palette and unmistakable against the new one.

Neither was caused by the repaint. Both were found by it. Changing something that touches everything is an unusually cheap way to discover what was never quite right, which is an argument for doing it deliberately now and then.

## Small things, stated once

A few details that read as polish and are really correctness:

**The caret line.** A band behind the line being edited, and a brighter line number. The gutter is only rebuilt when the caret actually changes line, so holding an arrow key along one line costs nothing. Performance work hidden inside a cosmetic feature is the usual shape of a cosmetic feature that survives.

**Tabular numerals** in the gutter and status bar, so numbers do not shift horizontally as they change.

**The first paragraph after a heading is not indented.** A typesetting convention old enough that breaking it reads as a mistake rather than a choice — and the reason this book's own stylesheet has a rule for it.

**No colour on `body` in the EPUB.** A reader's night mode has to win, and a hard-coded white page defeats it. The one place a designer's control is wrong is a surface the reader already owns.

## What the system is for

None of this makes the editor better at editing. What it does is make the next decision cheaper: there is a place to look, the two appearances cannot diverge, and the platform chrome has a stated agreement with the page.

A design system is not a look. It is the set of decisions you do not have to make again.
