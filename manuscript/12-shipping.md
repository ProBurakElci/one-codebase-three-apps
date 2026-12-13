# Shipping it

Three applications, three distribution systems, three sets of mechanics that have nothing to do with the code. This chapter is the part most books leave out, and it is where a surprising share of the time goes.

## Continuous integration that needs nothing

The web build's entire test workflow:

```yaml
jobs:
  test:
    runs-on: ${{ matrix.os }}
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest, macos-latest]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      # Nothing to install: the tests are plain Node and the app has no
      # runtime dependencies. Electron is only needed to open a window.
      - run: node test/run-tests.js
```

No `npm install` step, because there is nothing to install. The tests are plain Node against plain JavaScript. They finish in twelve seconds on three operating systems, and there is no lockfile to drift, no cache to warm, and no supply chain between a commit and a result.

Zero dependencies is a constraint with running costs — you write your own base64 URL encoding, your own EPUB writer, your own ZIP — and this is one of the places it pays back.

## The Android toolchain fights back

Three failures, in order, none of them about the app:

**The Gradle plugin needed a newer Gradle than the one cached**, and said so as `NoClassDefFoundError: org/gradle/features/binding/ProjectTypeBinding` — a missing internal class, which is what a version mismatch looks like when it is not caught properly.

**Android Gradle Plugin 9 has Kotlin support built in**, and adding `org.jetbrains.kotlin.android` fails the build outright. Every tutorial written before that change includes the line.

**`local.properties` with Windows backslashes is an invalid properties file.** `sdk.dir=C:\Users\...` fails because `\U` is not a valid escape. Forward slashes work on Windows and are what the file should contain.

And one that was a genuine landmine for other people: Git was going to check out `gradlew` with CRLF line endings, which produces "bad interpreter" on Linux and macOS — exactly where the CI runs it. The repository needs:

```
* text=auto eol=lf
gradlew text eol=lf
*.sh text eol=lf
gradlew.bat text eol=crlf
```

Without it the project builds on the author's machine and nowhere else, and the error message points at the shell rather than at the checkout.

The CI also needed one removal: the usual action for installing the Android SDK tries to fetch a package Google retired years ago and dies before anything is built. The runners already ship an SDK, so the step came out and a comment went in explaining why, so the next person does not add it back.

## Building installers you cannot build

Electron packaging is per-platform, and cross-building mostly does not work. The answer is to not build them locally:

```yaml
on:
  push:
    tags: ["v*"]

jobs:
  build:
    runs-on: ${{ matrix.os }}
    strategy:
      fail-fast: false
      matrix:
        os: [windows-latest, macos-latest, ubuntu-latest]
```

Tag a commit, push the tag, and three machines build three sets of installers and attach them to a release. `fail-fast: false` matters: without it, one platform failing cancels the other two and you learn about one problem per round trip instead of three.

The packaging tool is fetched at build time rather than vendored:

```json
"dist": "npx --yes electron-builder"
```

It is a large dependency used on three machines a year. Keeping it out of the repository means a clone stays small and `npm test` still needs nothing installed.

## Publishing is a different kind of work

The web build deploys on push and the URL is live a minute later. Nobody reviews it, nobody approves it, and nothing can reject it.

The other two are not like that. A desktop installer that is not code-signed shows a warning on Windows and is refused outright by macOS Gatekeeper, and signing certificates cost money annually and are tied to a legal identity. An Android app needs a signing key — which, lost, means you can never update your own app again — and a store listing, and a privacy declaration, and review.

None of that is engineering, and all of it stands between a finished build and a user. It is worth knowing before you start that the last ten per cent is a different job from the first ninety, and that it is mostly paperwork.

## What the three builds actually cost

Honest accounting, for a program that is mostly shared:

- **Web**: an afternoon. One HTML file, a static host, a workflow.
- **Desktop**: a few days. Menus, dialogs, the dirty-state handling, the bridge, and understanding Electron's security model properly rather than copying a template.
- **Android**: about a week. The permission design, the document picker, the `file://` discovery, the toolchain, the theme seam, the device testing.

The editor itself — the part this book spends six chapters on — was a smaller share of the total than any of those numbers suggest. **Most of the work in shipping software three times is not the software.**

## The part that is never finished

The three builds are in step today because of a test. The themes agree because of a rule. The permissions are absent because of two assertions.

Every one of those is a decision that decays unless something defends it. The code does not remember why it is the way it is, and neither will you in eighteen months. What survives is what you wrote down — in a comment that says *why* rather than *what*, in a failure message addressed to a stranger, in a test that fails loudly when the reasoning stops holding.

That is the whole method, and it is smaller than it sounds:

> Decide deliberately. Write down why. Make something fail when the why stops being true.
