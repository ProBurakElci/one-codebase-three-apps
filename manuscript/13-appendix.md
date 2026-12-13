# Appendix: the twelve things worth stealing

A summary, for someone who read the book and wants the transferable parts without the editor.

**1. Keep the textarea.** Do not reimplement the caret. You will get selection, input methods, undo, accessibility and mobile keyboards wrong, and you will not notice, because you type English on a laptop.

**2. One rule for two layers.** When two elements must share geometry, write one CSS rule with both selectors, not two rules that currently agree. Make divergence require effort.

**3. Preserve undo.** `document.execCommand("insertText")` is deprecated and is still the only way to change a textarea without destroying the undo stack. Leave a comment saying so, or someone will "fix" it.

**4. Run untrusted code off the main thread.** Not for isolation — for interruptibility. You cannot stop a loop on the thread it is running on. A worker can be terminated.

**5. `allow-scripts` without `allow-same-origin`.** Putting both on a sandboxed iframe gives back everything the sandbox took away. This appears in a lot of production code.

**6. Check your origin first.** When a browser feature silently does nothing — workers, clipboard, geolocation, `crypto.subtle`, `getUserMedia` — check whether you are on a secure origin before you check anything else. `file://` is not one.

**7. `openOutputStream(uri, "wt")`.** Mode `"w"` does not truncate. Saving a shorter file leaves the old ending stapled to the bottom, reports success, and is discovered a week later. Go and check your own code.

**8. The document picker needs no permission.** `ACTION_OPEN_DOCUMENT` hands your app one file the user chose. Take a persistable grant or Save becomes Save As after a restart.

**9. Derive your claims from your data.** A build that drops a capability should stop advertising it without anyone editing the copy. If a sentence lists what your software does, generate the sentence.

**10. Remove the affordance, do not let them discover it by waiting.** A button that hangs forever is worse than a button that says "not here, and here is why" — and worse still if your own example text contradicts it.

**11. Define every colour twice and never again.** Tokens at the top, no literal colours below. Light and dark cannot drift apart when there is no second place to edit them. Remember the seam the page cannot paint: the status bar, the window background.

**12. A test that reads something must assert that it read something.** Otherwise a regex that stops matching turns into a test that passes while checking nothing.

## And one that is not a technique

Know which of your promises are facts.

"We don't collect your data" depends on your character, your successor's character, and your signing key staying yours. "The app has no network permission" depends on none of those, and a stranger can check it in ten seconds.

Most software cannot make the second kind of promise about most things. But almost all software can make it about *something*, and the exercise of working out which is worth an afternoon on any project.

## The source

The three repositories are public and MIT licensed. Every file quoted in this book is in them, including the tests — and a quoted test is worth more than a quoted claim, because you can break the code and watch it fail.
