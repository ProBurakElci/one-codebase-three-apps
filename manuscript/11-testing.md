# Testing what has no interface

Most of this program's dangerous properties are invisible. Open a `.rs` file and get JavaScript highlighting, and nothing anywhere complains — not a crash, not a warning, not a log line. The file opens. The colours are wrong. You find out when you notice, or you never do.

This chapter is about the tests that catch that class of failure, and about three kinds of test that are usually considered bad practice and are, for this, exactly right.

## The test that reads another file

Two things must agree: the extensions the Android app offers to open, and the languages the editor actually has. Nothing structural connects them. One is a Kotlin table, the other a JavaScript object, and a rename on either side produces a silent fallback.

So the test reads the editor's own table out of the assets and compares:

```kotlin
val block = Regex("""const LANGUAGES = \{([\s\S]*?)\n  \};""")
    .find(highlight)?.groupValues?.get(1) ?: ""

val editorIds = Regex("""^\s+(\w+):\s*\{""", RegexOption.MULTILINE)
    .findAll(block).map { it.groupValues[1] }.toSet()

assertTrue("the language table could not be read out of highlight.js",
    editorIds.size > 10)

assertEquals("these are offered for opening but the editor has no such language",
    emptySet<String>(), claimed - editorIds)
assertEquals("the editor has these languages but no file extension opens them",
    emptySet<String>(), editorIds - claimed)
```

Parsing another language's source with a regular expression is exactly the sort of thing a reviewer should object to. It is correct here because the alternative is no check at all, and because of the guard on the third line.

That guard is the whole reason this test is trustworthy. Without it, a regex that stops matching — because the file was reformatted, say — finds zero languages, both set differences are empty, and the test passes while checking nothing. **A test that reads something must assert that it read something.** The first version of this one used two-space indentation; the file uses four. It found nothing. The guard is why that was a failure and not a false pass.

## The test that asserts about source code

Several properties in this project are about the shape of a file rather than its behaviour:

- the preload exposes exactly seven channels
- the preload never requires `fs`
- `openOutputStream` is called with `"wt"`
- there is exactly one place that runs JavaScript with a payload in it

Each could in principle be tested behaviourally, and each would need machinery out of proportion to the property. Proving the truncation bug behaviourally means a real content provider, a longer file, a shorter write and a reopen. Proving the channel allowlist means a renderer that probes every channel name you can think of — and the property is about the ones you *cannot* think of.

So they are asserted directly against the text. These tests are brittle: reformat the file and they fail. For a property whose violation is silent data loss, a test that occasionally needs rewording is a good trade.

## The test that compares two copies

Eight shared files exist in three repositories. The test that keeps them identical is in chapter two, and it is the single highest-value test in the project, because the thing it protects — *these are the same editor* — is a claim the whole design rests on and one that decays by default.

## Failure messages are written for a stranger

Compare:

```
assertion failed: declarations.contains("uses-permission") was true
```

with:

```
the app asks for a permission - the rest of this reasoning no longer holds
```

The second explains what it is defending. Whoever sees it will not have read the chapter, will not know why Python was removed, and is probably mid-way through adding a crash reporter with a deadline. The message is the only chance to tell them that a decision is at stake rather than a lint rule.

Write the message for the person who will see it, in a year, in a hurry.

## What unit tests cannot do

They cannot tell you the app opens.

The Android unit tests all passed on a build that had never been installed on anything. The desktop tests passed with an Electron binary that had never finished downloading. Both suites were green and neither application had been seen to start.

So each build has a second kind of test that needs a real machine.

On the desktop, a script starts Electron, loads a file, presses Run, reads the output panel back, and checks that the window cannot reach `require`, and that it is still answering during an endless loop:

```
ok    the window loads the editor page
ok    the page cannot reach Node
ok    the snippet runs inside the app
ok    Rust admits it is not run here
ok    the window is still answering during an endless loop
```

On Android, a shell script installs the APK and asks the device:

```
ok    the installed app holds no permissions
ok    and requests none either
ok    the app opens and stays open
ok    nothing crashed on the way up
ok    opening a file does not crash it
```

Neither runs in continuous integration, because neither has a screen there. Both run before a release.

## The four things an emulator caught

Run on a real device and you find the things that are correct in principle and wrong in practice. All four of these passed every unit test:

**The editor opened scrolled down**, because the web build focuses the text area on load. On a phone that also throws the keyboard over half the screen before the user has asked for anything.

**Back closed the whole app** while a sheet was open. The page cannot see a hardware key, so the sheet now tells the activity it is up, and Back dismisses the sheet first.

**The Python sample still claimed "Runs for real"** — the contradiction from chapter nine, which was visible in a screenshot and invisible to every assertion.

**Choosing a language popped the keyboard over the output pane** — hiding the very explanation the app had just written there.

Not one of these is a logic error. All four are the application being wrong at a person.

## The shape of it

Three layers, each catching what the one below cannot:

1. **Unit tests**, running anywhere, asserting properties that have no interface — including, where justified, properties of the source text itself.
2. **A real run on a real machine**, before a release, proving the thing starts and survives abuse.
3. **Looking at it**, on a device, as a user — which is not a test, is not automatable, and is where the last four defects came from.

Skip the third and you ship an app that passes everything and opens scrolled to line five with the keyboard up.
