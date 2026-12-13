# Running code you did not write

The editor's whole purpose is to run code a stranger typed. That sentence should make you uncomfortable, and the discomfort is the right starting point.

There are two questions, and most projects only think about the first.

The first is **what can it reach**. If a snippet can read the page, it can read the user's draft, the file they have open, and on the desktop build the bridge to their filesystem.

The second is **what happens when it never stops**. This one is less discussed and more likely. Nobody writes a credential stealer into a scratch editor. Everybody, eventually, writes this:

```js
while (true) {
  n = n + 1;
}
```

Usually by accident, usually by getting a loop condition backwards.

## Why the second question is the harder one

An infinite loop on the main thread is unrecoverable. Not slow — unrecoverable. JavaScript is single-threaded, so while that loop runs nothing else does. The page stops painting. Your carefully placed Cancel button stops responding, because responding would require running an event handler, and the thread is busy. Your five-second timeout never fires, because timers also need the thread.

There is no clever escape. You cannot interrupt a running function from inside the same thread. The only remaining action belongs to the user: close the tab and lose their work.

So the code must not run on the thread that draws the interface. That is not a hardening measure; it is the only way the feature works at all.

## The worker

A Web Worker is a separate thread with its own global scope. It has no `document`, no `window`, no access to the page. And — the property everything here depends on — it can be terminated from the outside:

```js
worker.terminate();
```

The thread stops. Whatever it was doing, however tight the loop, however much it would like to continue. The page was never blocked, so the page is still there to notice.

Both questions get the same answer. The snippet cannot touch the page because the worker has no page to touch, and the snippet cannot hang the app because the worker is not the app's thread.

## The timer

```js
const stop = function (reason) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  worker.terminate();
  if (reason) {
    handlers.line("error", reason);
    handlers.done({ ms: Date.now() - started, failed: true });
  }
};

// The only way to stop a busy loop is to kill the worker it is running in.
const timer = setTimeout(function () {
  stop("Stopped after " + (limit / 1000) + " seconds - it was still running.");
}, limit);
```

Five seconds. Long enough for anything a person types into a scratch editor, short enough that the wait does not feel like a crash.

Note the `finished` flag. Three things race to end a run: the worker finishing normally, the timer firing, and the user pressing Stop. Without the guard, a snippet that finishes at 4.999 seconds gets its result printed and then, a millisecond later, an error saying it was stopped. The flag is two lines and it is the difference between a tool that is trustworthy and a tool that occasionally lies about what happened.

## Collecting output

`console.log` inside a worker goes to the developer console, where nobody is looking. The worker replaces it before running anything:

```js
const send = (kind, parts) => postMessage({ kind, text: parts.map(render).join(" ") });

console.log = (...parts) => send("log", parts);
console.warn = (...parts) => send("warn", parts);
console.error = (...parts) => send("error", parts);
```

`render` is the part that takes care. `String(value)` turns every object into `[object Object]`, which is useless for the main thing people do in a scratch editor: look at a value. So objects and arrays are formatted, circular references are caught rather than thrown on, and functions print as functions.

The value of the last expression is printed too, the way a REPL does, because typing `people.map(p => p.name)` and getting nothing back is a small betrayal of expectations.

## What the sandbox is not

A worker is an isolation boundary, not a security boundary against a determined attacker. A snippet in a worker can still spin the CPU for five seconds, allocate memory, and — in a browser with network access — make requests. The worker cannot touch the page, which is the property this design needs, and it is worth being precise about what is being claimed rather than hand-waving the word "sandbox".

In the Android build the question is settled more firmly, because the app has no network permission at all. There is no promise to evaluate; the capability is absent. That chapter is coming.

## HTML is a different problem

HTML cannot run in a worker, because the point of running HTML is to see it rendered. It goes into an iframe:

```js
frame.setAttribute("sandbox", "allow-scripts");
```

One attribute, and the thing it leaves out is the point. `allow-scripts` without `allow-same-origin` gives the frame a unique opaque origin: its scripts run, its CSS applies, and it cannot reach the parent document, read its cookies, or touch its storage. Add `allow-same-origin` next to `allow-scripts` and you have handed it everything back — a combination the HTML specification explicitly warns about, and one that appears in a great deal of production code.

The content goes in through `srcdoc` rather than a `blob:` URL, because a blob URL inherits the creating origin and would undo the isolation that the sandbox attribute just established.

## Python, and admitting what you do not have

Python runs through Pyodide: CPython compiled to WebAssembly, about ten megabytes, fetched on first use.

That is a real cost and the editor is honest about it. The runtime is not bundled, not loaded at startup, and not fetched until you press Run on Python the first time. You are told it is downloading. On a platform where it cannot be fetched at all — which, for reasons the Android chapter explains, is one of the three — the language is marked as not runnable before the interface is built, and every part of the UI that mentions running corrects itself from the same table.

That is the design pattern worth taking from this chapter, more than any of the sandbox details: **when a capability is missing, remove the affordance, do not let the user discover it by waiting.** A Run button that hangs forever is worse than a Run button that says "not here, and here is why".
