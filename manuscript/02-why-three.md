# Why three apps and not three codebases

The usual way to have a program on three platforms is to write it three times. A web team, a desktop team, an Android team; three repositories, three bug trackers, three interpretations of what the product is. Large organisations do this and it works, because they can afford the one thing it costs: the same feature built three times and wrong in three different ways.

A single person cannot afford that. So the question is not whether to share code but how much, and the honest answer is: share the part that is genuinely the same, and stop sharing at the first point where the platforms actually differ.

## What is genuinely the same

Strip a code editor down and most of it has nothing to do with the platform.

Syntax highlighting is a function from text to coloured spans. Indentation is a function from a keystroke and a cursor position to new text and a new cursor position. The rules for which bracket closes which, what a comment looks like in Rust, whether a string can span lines — none of that changes because the program is in a window instead of a tab.

The same goes for running code. A snippet of JavaScript either produces output or it throws, and the logic for collecting that output, timing it, and giving up after five seconds is identical everywhere.

That is most of the program. In the editor this book describes, the shared part is six files and the platform-specific parts are three small shells around them.

## Where they genuinely differ

Three things, and they are the three things each chapter later in the book is about.

**Where the files live.** A web page has no files. A desktop app has a filesystem and a native dialog. Android has a document picker that hands you one file and nothing else. These are not three flavours of the same API; they are three different models of what a file even is, and pretending otherwise produces an abstraction that is wrong on all three.

**What the sandbox is.** The browser gives you a tab. Electron gives you a renderer process that you have to deliberately cripple, because by default it is more powerful than the page deserves. Android gives you a WebView whose defaults are also wrong, and in a different direction.

**What you are allowed to promise.** This is the one most projects never think about. A web page can be inspected by anyone with developer tools. A desktop binary mostly cannot. An Android app has a manifest that states, in a file anyone can read, exactly what it may touch. Those are three different levels of verifiability, and they let you make three different promises.

## The shape that falls out

Share the core. Write a thin shell per platform. Make the shell's job exactly one thing: translating between the platform's model of files and permissions and the core's model, which is "here is some text, here is a language".

Concretely, in this project:

```
shared       highlight.js   the tokeniser and the language table
             editor.js      the editing surface
             runner.js      running code and collecting output
             samples.js     an example per language
             share.js       encoding a snippet into a link
             app.js         wiring, plus a small API for the shells

web          index.html     loads the above and nothing else

desktop      main.js        menus, dialogs, the privileged half
             preload.js     the only bridge into the window
             desktop.js     a layer in the page, inert without the app

Android      MainActivity   the WebView and the system file pickers
             Documents.kt   reading and writing the chosen file
             FileTypes.kt   extension to language, kept testable
             android.js     a layer in the page, inert without the app
```

The two files named `desktop.js` and `android.js` are the hinge of the whole design, and they share a property worth stating plainly: each one returns immediately if the app it belongs to is not around it.

```js
const bridge = window.desktop;
if (!bridge || !bridge.isDesktop) return;
```

Six lines into the desktop layer and the question "are we in the desktop app?" has already been answered. If the answer is no, nothing below runs, and the page is exactly the web page. That is what lets one copy of the editor be opened in Chrome, packaged into an Electron window, and served inside an APK without a build step, a flag, or a conditional anywhere in the core.

## The thing that keeps it honest

Shared code drifts. Someone fixes a highlighting bug in the desktop copy at midnight, and six weeks later the web version still has it. The usual answer is discipline, and discipline is not an answer.

The answer that works is a test that reads both copies and fails when they differ:

```js
const shared = ["js/highlight.js", "js/editor.js", "js/runner.js",
  "js/samples.js", "js/share.js", "js/app.js", "worker.js", "styles.css"];

const drifted = shared.filter((file) =>
  read(here, file) !== read(webApp, file));

ok("no bundled editor file has drifted from the web app", drifted.length === 0);
```

It is eight lines and it is the reason the claim at the top of this chapter — that the three are the same editor — is still true months later. A claim about a codebase that nothing checks is a claim about the day it was written.

> Whenever this book says two things are kept in step, there is a test doing the keeping. Where there is no test, the book says that too.
