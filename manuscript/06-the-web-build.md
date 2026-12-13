# The web build

The web version is the simplest of the three and the one the others are measured against. It is one HTML file, six scripts, one stylesheet, one worker. No build step. No bundler. No dependencies. You can open the folder with a static file server and it runs.

That is not nostalgia. It is a set of choices with consequences, and this chapter is about the consequences.

## No build step

The source that runs in the browser is the source in the repository. There is no transpilation, no minification, no source map that may or may not be accurate.

What you give up: JSX, TypeScript, modern syntax that older browsers lack, automatic dead code elimination, and the convenience of `npm install anything`.

What you get is subtler and, for this project, worth more. Someone who distrusts an editor that runs their code can press View Source and read the thing that is actually running. With a bundler they would be reading a build artefact and taking on faith that it corresponds to the repository. For an app whose entire pitch is "nothing leaves your machine", the ability to verify that claim in the browser's own developer tools is the feature.

The scripts load in order with plain tags:

```html
<script src="js/highlight.js"></script>
<script src="js/samples.js"></script>
<script src="js/share.js"></script>
<script src="js/runner.js"></script>
<script src="js/editor.js"></script>
<script src="js/app.js"></script>
```

Each attaches one object to `window`. This is the module system everyone abandoned, and at six files it has a property ES modules do not: there is nothing to configure and nothing to serve differently in development and production.

It also has a real cost, and the cost is order. Load `app.js` before `highlight.js` and the page breaks. There is no import statement to encode the dependency, so nothing enforces it — except a test that reads the HTML:

```js
assertTrue(
  "highlight.js must come before offline.js, which edits its table",
  html.indexOf("js/highlight.js") in 1 until html.indexOf("js/offline.js"),
)
```

Where ordering is load-bearing, write the order down as an assertion. The Android chapter has three such orderings and all three are tested, because each one produces a page that looks fine and is subtly wrong.

## Sharing a snippet without a server

The editor has no backend. There is nowhere to put a snippet, and no account to attach it to. So a shared snippet travels inside its own URL:

```js
function encode(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
```

Three details, each the result of something going wrong.

`TextEncoder` first, because `btoa` throws on any character above U+00FF. Encode to UTF-8 bytes, then base64 the bytes.

The three replacements turn standard base64 into the URL-safe alphabet. Without them, a `+` in the payload becomes a space when the URL is parsed, and the snippet comes back corrupted — intermittently, depending on content, which is the worst way for a bug to behave.

Decoding is where the care goes, because the input is now whatever was in somebody's address bar:

```js
function decode(payload) {
  if (typeof payload !== "string") return null;
  if (!/^[A-Za-z0-9_-]*$/.test(payload)) return null;

  try {
    const binary = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (err) {
    return null;
  }
}
```

The character check matters more than it looks. `atob` silently ignores characters outside its alphabet, so `ab*cd` decodes to whatever `abcd` decodes to — garbage, returned confidently. And `TextDecoder` without `fatal: true` replaces invalid UTF-8 with U+FFFD instead of throwing, which means a corrupted link produces a snippet full of replacement characters rather than an error.

Both defaults fail quietly. Both are overridden. The tests cover them one by one:

```js
eq("rubbish decodes to null instead of throwing", decode("!!!not base64!!!"), null);
eq("characters a base64 decoder would silently skip are rejected", decode("ab*cd"), null);
eq("bytes that are not text are rejected", decode("_____w"), null);
eq("an empty payload is an empty snippet", decode(""), "");
eq("a missing payload is null", decode(null), null);
```

Note the fourth. An empty string is a valid snippet — someone clearing the editor and sharing it — and must survive the round trip as `""`, not `null`. An earlier version used a truthiness check and lost that case; the test exists because the bug did.

## The draft

Anything not shared is kept in `localStorage`, and every access is wrapped:

```js
function safeStorage() {
  try {
    return window.localStorage;
  } catch (err) {
    return null; // a private window, or storage blocked entirely
  }
}
```

Reading `window.localStorage` can throw. Not `getItem` — the property access itself, in a private window or with site data blocked. A great many sites break in exactly this way, having tested only the happy path.

Writing can throw separately, when the quota is full. The save function returns `false` rather than propagating, because failing to cache a draft is not an error worth interrupting someone's typing for. The tests cover both: a full store and no store at all.

## What the web build cannot do

It cannot open a file from your disk, and it cannot save back to one. A download produces a copy in the downloads folder; there is no path and no second save.

That gap is the entire justification for the other two builds, and it is the subject of the next two chapters.
