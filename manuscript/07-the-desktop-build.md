# The desktop build

A desktop app exists to do the one thing a web page cannot: open a file from the disk, save back to the same path, and remember where you were. Everything else in the desktop build is in service of that, or in service of making sure the window cannot do anything else.

## Electron's defaults are wrong, deliberately

Electron gives you a browser window with Node inside it. In the default configuration, the page can `require("fs")`, read your home directory, and spawn processes.

For most Electron apps this is convenient. For an app whose window runs code a stranger pasted, it is the whole threat model handed over at startup.

So the window is deliberately stripped:

```js
webPreferences: {
  preload: path.join(__dirname, "preload.js"),
  // The page runs code the user typed. It gets no Node, no remote module,
  // and its own isolated context.
  nodeIntegration: false,
  contextIsolation: true,
  sandbox: false, // the preload needs ipcRenderer
  spellcheck: false,
}
```

`nodeIntegration: false` removes `require` from the page. `contextIsolation: true` is the subtler one: it runs the preload script in a separate JavaScript context from the page, so the page cannot reach into the preload's variables and pull out the things it chose not to expose. Without isolation, a preload that holds a reference to `fs` is a preload whose `fs` can be found by anything running in the page.

Both are now Electron's defaults for new projects. They were not always, and a great deal of code written before the change is still running.

## The bridge is seven functions

Everything privileged lives in the main process. The window asks for things through a named list and nothing else:

```js
contextBridge.exposeInMainWorld("desktop", {
  isDesktop: true,

  openFile:   () => ipcRenderer.invoke("file:open"),
  saveFile:   () => ipcRenderer.invoke("file:save"),
  saveFileAs: () => ipcRenderer.invoke("file:saveAs"),
  newFile:    () => ipcRenderer.invoke("file:new"),
  setDirty:   (value) => ipcRenderer.send("editor:dirty", !!value),

  on: (channel, handler) => {
    const allowed = [
      "file:opened", "file:saved", "file:new",
      "editor:requestText",
      "action:run", "action:clear", "action:sample",
    ];
    if (allowed.indexOf(channel) === -1) return;
    ipcRenderer.on(channel, (event, payload) => handler(payload));
  },

  replyText: (payload) => ipcRenderer.send("editor:text", payload),
});
```

The allowlist inside `on` is the part worth copying. The tempting version is `on: (channel, handler) => ipcRenderer.on(channel, handler)`, which is shorter and hands the page the ability to listen on every channel in the application, including ones added later by someone who never considered that the page was listening.

Note also what is *not* exposed: `ipcRenderer` itself. Expose the object and the allowlist is decoration, because the page can call `ipcRenderer.send` on any channel it likes.

These are exactly the properties a test can check, and does:

```js
for (const forbidden of ["fs", "child_process", "os", "net",
                         "http", "path", "vm", "module"]) {
  ok("the bridge does not hand over " + forbidden,
    !new RegExp('require\\(["\']' + forbidden + '["\']\\)').test(preload));
}

ok("the bridge does not expose ipcRenderer itself",
  !/exposeInMainWorld\([^)]*ipcRenderer\s*\)/.test(preload) &&
  !/\bipcRenderer\s*:/.test(preload));

eq("exactly seven channels are allowed", channels.length, 7);
```

A test that reads source code feels like the wrong kind of test, and for most properties it is. For this one there is no behavioural alternative worth the machinery: the property is "this file does not contain these constructs", and asserting it directly is both cheaper and clearer than building a renderer to probe from.

## Saving without writing stale text

The obvious way to implement Save is for the main process to keep a copy of the text as the user types, updating on every change, and write that copy when asked.

It is also how you ship a save that writes the document as of four keystrokes ago. Every path by which the main process's copy can fall behind — a dropped message, a race between a change and a save, a bug in the change listener — becomes silent data loss.

So the main process keeps no copy. When it needs the text, it asks:

```js
/** Asks the window for its text, so saving never writes a stale copy. */
function requestText() {
  return new Promise((resolve) => {
    ipcMain.once("editor:text", (event, payload) => resolve(payload));
    send("editor:requestText");
  });
}
```

One round trip per save. The window is the only owner of the text, and there is no second copy to disagree with it.

## Leaving

Closing a window with unsaved work is one of the few places a desktop app can destroy something irreplaceable, so it gets a real dialog:

```js
const { response } = await dialog.showMessageBox(win, {
  type: "question",
  buttons: ["Save", "Discard", "Cancel"],
  defaultId: 0,
  cancelId: 2,
  message: "Save your changes?",
  detail: currentPath ? path.basename(currentPath)
                      : "This snippet has not been saved.",
});
```

Three buttons, with Save as the default and Cancel as the escape. `cancelId` matters: it tells the platform which button Escape triggers, and getting it wrong means Escape discards.

And the subtle part — when the user picks Save on the way out, the app must close *after the write lands*, not after it starts:

```js
if (problem == null) {
  dirty = false;
  send("file:saved", { path: filePath });
  if (leaveAfterSave) {
    leaveAfterSave = false;
    finish();
  }
}
```

If the user cancels the system save sheet, `leaveAfterSave` is cleared too. They cancelled the save; they are not leaving either.

## Two small things that look like polish and are not

**The window's background colour.** It is shown for the instant before the page paints. Hard-code it and the window flashes the wrong appearance on every launch once the app supports light and dark:

```js
backgroundColor: nativeTheme.shouldUseDarkColors ? "#1f1f24" : "#ffffff",
```

**Navigation.** A page that can navigate is a page that can be replaced:

```js
win.webContents.setWindowOpenHandler(({ url }) => {
  shell.openExternal(url);
  return { action: "deny" };
});
win.webContents.on("will-navigate", (event) => event.preventDefault());
```

Links open in the user's browser. The window itself never leaves the editor. Without this, a snippet that sets `location.href` replaces your application with a web page, inside a window the user believes is your application.

## The test that needs a screen

Everything above can be checked without a display. What cannot is whether the app opens at all — and an application that builds perfectly can still die on launch.

So there is a second test file that starts Electron for real, loads a file, presses Run, reads the output panel back, and checks that the window cannot reach Node and stays responsive through an endless loop. It needs a desktop, so it is not part of continuous integration; it runs before a release.

It caught, among other things, an Electron binary that had never finished downloading — the package was present, the executable was not — and a set of language identifiers that did not exist. Neither would have been visible from unit tests, and both would have been visible to the first user.
