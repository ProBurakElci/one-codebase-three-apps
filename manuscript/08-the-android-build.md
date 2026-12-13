# The Android build

The Android app is the same editor in a WebView, plus about four hundred lines of Kotlin. Most of those lines are about files. The interesting part is a single decision made before any of them were written.

**The app declares no permissions. None.**

Not storage. Not internet. There is not one `<uses-permission>` line in `AndroidManifest.xml`, and anyone can open the file and check in ten seconds.

This chapter is how that is possible. The next one is what it cost.

## Files without a storage permission

The assumption nearly everyone starts with is that reading a file on Android requires a storage permission. For `java.io.File` and a path, that is true. But the modern way to open a file is not a path at all.

`ACTION_OPEN_DOCUMENT` launches the system's own document picker. The user — not the app — chooses a file. The app receives a `content://` URI that grants access to that single document and nothing else:

```kotlin
private val openDocument =
    registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) load(uri, persist = true)
    }
```

No permission is involved because no permission is needed. The user's act of choosing *is* the grant. Your app cannot enumerate the filesystem, cannot read the file next to it, and cannot come back for more later — unless you ask for the grant to survive a restart:

```kotlin
contentResolver.takePersistableUriPermission(
    uri,
    Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
)
```

Without that call, Save works today and turns into Save As tomorrow, because the grant died with the process. With it, the app can write back to the same file after a reboot. Not every provider offers a lasting grant, so it is wrapped in a `try` and the failure is logged rather than shown — the file still opens; it just will not be remembered.

The filter is deliberately wide:

```kotlin
// Almost every code file has a type Android calls
// application/octet-stream, so narrowing this only hides the
// files people actually want.
openDocument.launch(arrayOf("*/*"))
```

Filtering by MIME type sounds tidier and makes `.rs`, `.kt` and `.toml` files invisible in the picker, because the provider has no idea what those are.

## One letter that destroys a file

This is the bug that nearly shipped, and the one most worth carrying away from this book.

```kotlin
resolver.openOutputStream(uri, "w")
```

Mode `"w"` does not truncate. It opens the file and writes from offset zero, leaving anything longer than the new content exactly where it was.

Open a five-hundred-line file. Delete four hundred lines. Save. You wrote one hundred lines; the file still contains four hundred lines of the old content stapled to the bottom. No exception. No warning. The save reports success.

Nobody discovers this until they reopen the file, which might be a week later, by which time the original is gone.

The fix is one character:

```kotlin
/*
 * "wt" truncates. Without the t, saving a shorter version of a
 * file leaves the tail of the old one behind it, which is a
 * genuinely nasty way to lose work.
 */
resolver.openOutputStream(uri, "wt")
```

Android's documented modes include `"r"`, `"w"`, `"rw"`, `"wa"`, `"rwt"` and `"wt"`, and plain `"w"` is explicitly permitted not to truncate. The behaviour is documented, correct, and almost never what you meant.

Catching it behaviourally would mean writing a shorter file through a real content provider and reopening it — a lot of machinery for one character. So the test reads the source:

```kotlin
assertTrue(
    "openOutputStream must be called with \"wt\"",
    documents.contains(Regex("""openOutputStream\(uri,\s*"wt"\)""")),
)
```

Go and check your own code.

## Refusing a file, politely

The editor re-highlights the whole document on every keystroke. A forty-megabyte log would freeze the app with no way out, and a frozen app looks like a broken app.

So there is a limit, and the refusal explains itself:

```kotlin
const val MAX_BYTES = 2 * 1024 * 1024

if (size != null && size > MAX_BYTES) {
    return Read.Failed(
        "That file is ${size / 1024 / 1024} MB. This editor highlights the whole " +
            "document as you type, so it only opens files under 2 MB."
    )
}
```

Two details. The size is read from the provider, which may not report one — so the stream is also read one byte past the limit, catching a file whose size was unknown. And a NUL byte in the first eight kilobytes means the file is not text, so opening a `.png` produces a sentence rather than a screen of rubbish.

## The URL that broke everything

The obvious way to load your own page into a WebView:

```kotlin
web.loadUrl("file:///android_asset/index.html")
```

The editor appeared. The Run button did nothing. No crash, no console error worth finding.

A page loaded from `file://` is not a secure origin, and **a Web Worker refuses to start on a non-secure origin.** The entire "an endless loop cannot freeze the app" design from chapter five is built on a worker. The symptom was at the Run button; the cause was in a URL nobody had thought about.

The fix is `WebViewAssetLoader`, which serves the APK's own assets over an https origin:

```kotlin
val assetLoader = WebViewAssetLoader.Builder()
    .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
    .build()

web.loadUrl("https://appassets.androidplatform.net/assets/index.html")
```

Nothing is downloaded. `appassets.androidplatform.net` is not a real server; the loader intercepts the request and returns the file from inside the APK. The app still has no internet permission. It is the same files with a different origin, and the origin is what the platform's security rules key off.

The same rule governs service workers, the clipboard API, geolocation, `crypto.subtle` and `getUserMedia`. **When a browser feature silently does nothing, check your origin before you check anything else.**

## The WebView's own defaults

As with Electron, the defaults are wrong in a way that matters when the page runs strangers' code:

```kotlin
web.settings.apply {
    javaScriptEnabled = true
    domStorageEnabled = true   // the editor keeps your draft here
    // Nothing in this app needs to reach the filesystem from the page.
    allowFileAccess = false
    allowContentAccess = false
    textZoom = 100 // honouring the system font scale would break the gutter
}
```

`allowFileAccess` and `allowContentAccess` default to permitting the page to load `file://` and `content://` URLs. A snippet could then read what the app can read. They are off.

`textZoom` is the odd one out and deserves its reasoning stated, because turning off a system accessibility setting is normally wrong. The editor's gutter and highlighted layer must share a line height to the pixel, and the system font scale is applied to text but not to the computed layout the editor measures. Honouring it breaks the alignment described in chapter three. The right long-term answer is to make the editor scale with it; the honest short-term answer is a comment saying so.

## Messages that are data, not code

The app talks to the page through one function, and everything crossing the boundary is JSON:

```kotlin
private fun toPage(event: String, payload: JSONObject) {
    val json = JSONObject().put("event", event).put("data", payload).toString()
    val quoted = JSONObject.quote(json)
    web.evaluateJavascript("window.androidReceive($quoted);", null)
}
```

The tempting version builds JavaScript by concatenation. Then a file named

```
'); doSomething(); //
```

stops being a filename and becomes a program, running in the page that holds the user's document. A real JSON encoder on the way out and `JSON.parse` on the way in makes that impossible rather than unlikely.

A test pins it down:

```kotlin
assertEquals(
    "there should be exactly one place that runs JavaScript with a payload in it",
    1,
    Regex("""evaluateJavascript\("window\.androidReceive""").findAll(activity).count(),
)
```

One entry point. Add a second and the test fails, which is the moment to think about it rather than six months later.
