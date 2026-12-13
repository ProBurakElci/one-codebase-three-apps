# About this book

This is an account of building one program three times.

The program is a code editor. It highlights seventeen languages, runs JavaScript and HTML for real, opens and saves files, and fits in a few hundred kilobytes. It exists as a web page, as a desktop application for Windows, macOS and Linux, and as an Android app. The three share one body of code, and a test fails if they drift apart.

The constraint that shaped it was privacy, and not as a slogan. The Android build declares no permissions at all — not storage, not internet. That decision cost a feature, and the book does not skip over the cost.

Everything described here was built and shipped. The source is public and MIT licensed, so nothing in these pages has to be taken on trust: you can read the file, run the test, and watch it fail when you break it.

## Who it is for

You should be comfortable with JavaScript. You do not need to know Electron, Android, or Kotlin — those chapters start from nothing. You do not need to care about code editors either. The editor is a vehicle; what travels in it is a way of deciding where code should run and what it should be allowed to touch, and that question outlives any one program.

## What it is not

It is not a tutorial you follow keystroke by keystroke to arrive at the same editor. Copying a finished thing teaches you the thing. The chapters show real code, but they spend more time on why a decision went one way than on the decision's final form.

It is also not neutral. There are opinions here about frameworks, about permissions, and about what it means to promise a user something. They are argued rather than asserted, and where a judgement is contested the book says so.

## The companion code

The three repositories are public:

- the web editor and the shared core
- the desktop build
- the Android build

Each has tests that run with nothing installed beyond Node or a JDK. Several chapters end by pointing at a specific test, because a claim you can run is worth more than a claim you can read.
