# One Codebase, Three Apps

A short technical book about building one program three times — as a web page, a
desktop app and an Android app — from a single body of shared code, with privacy
as the constraint that shapes every decision.

**~12,700 words. EPUB 3. Builds with nothing installed but Node.**

The book is the written half of three repositories that already exist:
[codepad](https://github.com/ProBurakElci/codepad),
[codepad-desktop](https://github.com/ProBurakElci/codepad-desktop) and
[codepad-android](https://github.com/ProBurakElci/codepad-android).
Every file it quotes is in one of them, including the tests.

## Build it

```bash
node cover/make-cover.js    # draws cover/cover.jpg (needs @napi-rs/canvas)
node build/epub.js          # writes dist/one-codebase-three-apps.epub
node build/check.js         # 27 structural checks on the built file
```

`build/epub.js` has no dependencies. It writes the ZIP itself, because an EPUB
has one rule that general-purpose zip tools break: the `mimetype` entry must come
first and be stored uncompressed, or some readers refuse the file.

`build/check.js` reads the archive back off disk rather than trusting what the
builder believes it wrote — the first entry's compression method, every manifest
href resolving to a real file, every spine idref having a manifest item, every
tag that opens closing again.

## Layout

```
book.json                 title, imprint, description, categories
manuscript/*.md           the chapters, in file-name order
build/epub.js             markdown -> EPUB 3
build/check.js            structural checks on the result
cover/make-cover.js       draws the cover at 1600x2400
dist/                     the built book
PLAY-BOOKS-UPLOAD.txt     every metadata field, ready to paste
```

Chapters are plain Markdown and are ordered by filename. Front matter is named
explicitly in `book.json` rather than inferred from the number — it used to be
inferred, and the pattern quietly swept up eight chapters and set two thirds of
the book in the smaller front-matter style.

## Contents

1. Why three apps and not three codebases
2. The editor that is not a framework
3. Highlighting without a parser
4. Running code you did not write
5. The web build
6. The desktop build
7. The Android build
8. The trade
9. Colours that come from somewhere
10. Testing what has no interface
11. Shipping it
12. Appendix: the twelve things worth stealing

## Licence

The prose is copyright the publisher. The companion source code, in the three
repositories above, is MIT licensed.
