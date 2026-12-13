# The trade

The Android app has no internet permission. Python needs to download ten megabytes to run.

Those two facts cannot both be satisfied, and this chapter is about choosing between them honestly rather than finding a clever way to avoid choosing.

## Why the permission is the thing being protected

An app holding `INTERNET` *could* send what you type somewhere. Not would — could. And no user can tell the difference between an app that does not and an app that will not admit it does. Network traffic is invisible on a phone without tools nobody installs.

"We don't collect your data" is a promise. Promises depend on the character of whoever made them, survive only as long as the current owner, and cannot be checked.

"The app cannot reach the network" is a fact. It is enforced by the operating system, stated in a file inside the APK, and verifiable by a stranger in ten seconds. The sentence that captures the whole decision is:

> "We don't" is a promise. "We can't" is a fact.

A capability you do not hold cannot be misused by you, by a future maintainer, by a buyer, or by anyone who compromises your signing key.

## What it cost

Python in this editor is Pyodide — CPython compiled to WebAssembly, roughly ten megabytes, fetched on first use. With no internet permission that fetch cannot happen, so the Android build cannot run Python.

That is a real feature, removed. Not a nice-to-have: one of the three languages the editor actually executes.

Bundling it was considered and rejected. Ten megabytes in the APK for a language most users of a phone scratchpad will never choose makes the download worse for everyone to serve a minority — and the point of the app is to be small.

## Removing an affordance properly

Here is where the design from chapter four pays for itself.

The wrong way to remove Python is to find each place it is mentioned and special-case it: the language menu, the badge, the run handler, the message, the sample. Five places, and a sixth added next year by someone who never read this chapter.

The right way is to edit the table everything reads, once, before the interface is built:

```js
(function (global) {
  "use strict";

  if (!global.AndroidHost) return; // opened in a browser: nothing to take away
  if (!global.Highlight || !global.Highlight.LANGUAGES) return;

  const python = global.Highlight.LANGUAGES.python;
  if (python) python.run = null;
})(typeof window !== "undefined" ? window : globalThis);
```

Three lines of effect. Everything downstream reads `run` from the same record, so all of it corrects itself:

- the language menu stops drawing the marker next to Python
- the badge says "highlighting only" instead of "runs here"
- pressing Run produces the not-supported message instead of attempting a fetch
- and the list of what *does* run, which is built from the table rather than written out, becomes "JavaScript and HTML" by itself

That last one is the detail that proves the pattern. The message used to be a sentence: *"JavaScript, Python and HTML do run."* On a build without Python it was a lie. The fix was to stop writing the list down:

```js
/** "JavaScript, Python and HTML" - whichever of them this build can run. */
function runnableLanguages() {
  const names = Highlight.list().filter((l) => l.run).map((l) => l.name);
  if (names.length === 0) return "Nothing here";
  if (names.length === 1) return names[0];
  return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
}
```

**A build that drops a capability should stop advertising it without anyone remembering to update the copy.** Derive the sentence from the table and it does.

## Contradicting yourself in your own example

One thing survived the first pass. The Python example in the editor opened with:

```python
# Runs for real. Python is downloaded the first time you press Run.
```

True in two builds and a straight lie in the third — sitting in the editor, on the first screen, directly contradicting the badge two inches above it.

An app that contradicts itself on its own first screen is worse than one that is simply missing a feature, because the first teaches the user that its messages are decorative. So the same file rewrites the sample's opening comment:

```js
samples.SAMPLES.python = samples.SAMPLES.python.replace(
  /^#[^\n]*\n/,
  "# Highlighted here, not run: this app has no internet permission, and\n" +
  "# Python is a 10 MB download, so it cannot be fetched.\n" +
  "# The browser version runs it: proburakelci.github.io/codepad\n"
);
```

It names the alternative. Somebody who wants Python on a phone is told, in the app, where to get it.

## Testing a promise

The reasoning has two halves and both must hold: Python really is unrunnable, *and* the manifest really has no permission. If someone adds `INTERNET` later for a crash reporter, the first half becomes pointless and the removal of Python becomes pure loss.

So the test asserts both:

```kotlin
assertTrue(
    "offline.js no longer marks python as not runnable",
    Regex("""python[\s\S]{0,80}\.run\s*=\s*null""").containsMatchIn(offline),
)

val declarations = manifest.readText().replace(Regex("""<!--[\s\S]*?-->"""), "")
assertFalse(
    "the app asks for a permission - the rest of this reasoning no longer holds",
    declarations.contains("uses-permission"),
)
```

The failure message is written for the person who will see it: not *"assertion failed"* but *"the rest of this reasoning no longer holds."* A test that fires in two years should explain the argument it is defending, because the person reading it will not have been in the room.

And the comment-stripping is there for a reason that is almost funny. The manifest explains at length *why* there is no permission in it, and the explanation contains the words `uses-permission`. The first version of the test failed on the app's own documentation.

## Checking the installed thing

Reading the manifest proves what the source says. A separate script proves what the device received:

```bash
granted=$("$ADB" shell dumpsys package "$PKG" | grep -c 'permission.*granted=true')
ok "the installed app holds no permissions" "$([ "$granted" -eq 0 ] && echo yes || echo no)"
```

The install uses `adb install -g`, which grants every runtime permission the app requests. If it requests none there is nothing to grant, and `dumpsys` reports zero against the installed package rather than against a file in the repository.

That is the difference between a claim about your source and a claim about your product.

## When this trade is wrong

It would be dishonest to present this as a rule. The trade is right here because:

- the lost feature has a free alternative one tap away
- the audience is technical enough to check the manifest, which is what makes the fact worth anything
- the app has no server, no accounts and no business model that needs telemetry

Change any of those and the arithmetic changes. An app that genuinely needs the network should ask for the network and say what it does with it. The transferable part is not "ship without permissions". It is: **know which of your promises are facts, and be precise in public about which are which.**
