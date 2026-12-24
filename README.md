# Kursportal

[Svenska](README.sv.md) · [How it works](docs/ARCHITECTURE.md) · [Development](docs/DEVELOPMENT.md)

**Kursportal turns a university maths course into a study site.** You upload the textbook, old exams and problem
sheets. It works out which methods the exams actually test and builds a portal where you can practise them.

![A short tour of a study portal: the exam methods, one method step by step, an exam problem and the progress page](docs/media/kort-en.gif)

*The course is made up and the chat reply is a written example. The interface is in Swedish.
[The full video (58 s)](docs/media/kursportal-en.mp4) also shows how a course is added and built, sped up.*

I built it because I needed it: it started as a study site for my own linear algebra course, and I use it for the
courses I take now.

## What it does

| | |
|---|---|
| ![The list of exam methods, heaviest first](docs/media/karna.png) | **Study what the exams test.** Old exams are boiled down to a short list of methods, ranked by how often and how recently they came up. |
| ![A method page with a 3D figure](docs/media/metod.png) | **Learn each method step by step.** Every method has steps, common mistakes, a worked example and a figure. |
| ![An exam problem with the chat beside it](docs/media/tentauppgift.png) | **Practise on the original.** Each problem is shown on its own page from the exam or book. The chat can give a hint without giving away the answer. |
| ![The start page with progress for each problem](docs/media/start.png) | **See what is left.** Problems solved with help are marked, so you can redo them on your own before the exam. |

Setting up a course means dropping all the files in one place. It is then built one chapter at a time, when you get to it.

## How it works

1. **You upload** the textbook, old exams and problem sheets.
2. **Scripts prepare** them: split the book and find every problem on its page.
3. **AI writes** the content: transcribes the problems and explains the methods.
4. **Scripts check** it: validate the data and recompute the answers.
5. **You study** in a portal where only the course data is new.

Three things keep it reliable:

- **The AI writes content, never code.** Every portal runs the same tested JavaScript. A build only produces JSON
  in a [documented format](docs/DATAFORMAT.md).
- **Model output is checked.** Scripts validate the structure, SymPy recomputes the answers in worked examples, and a
  second model reviews the exam methods.
- **Builds are measured.** A generated test course with a known answer key scores each build. The full run on
  1 December 2026 got 176 of 176 checks right.

The design choices, and what went wrong along the way, are in [How it works](docs/ARCHITECTURE.md).

**Built with:** plain JavaScript, Python, KaTeX, SymPy, Poppler and Playwright. It is hosted as Claude artifacts, with
Claude models doing the transcription and the chat.

## Built with AI, on purpose

Claude wrote almost all of the code, and the commit history says so. My part is deciding what to build and why,
choosing between prototypes, reviewing changes before they go live, and using the result to study.

That only works if mistakes get caught, so much of the project is checks: unit tests, click tests of every view in a
real browser, a test that injects hostile content into every field, and the scored test course.

## Use it for your own course

You need Claude Pro or higher. Open [claude.ai/code](https://claude.ai/code) and paste:

> Installera Kursportal i mitt Claude-konto. Hämta https://github.com/AdamBergkvist1/kursportal och följ INSTALLERA.md.
> Skapa de två privata sidorna och den schemalagda uppgiften som beskrivs där. Uppgiften ska bara starta när jag själv
> trycker på Bygg. Dela inget med någon.

Claude then sets up private pages in your own account by following [INSTALLERA.md](INSTALLERA.md) (in Swedish). This is
new, and the whole path has not been tried on someone else's account yet. Builds use your Claude allowance, so start
with three or four old exams. Automatic video suggestions are optional and need your own YouTube API key.

## Try it locally

This builds the made-up test course that the tests use. You need Python 3 and nothing else, not even an account.

```sh
python3 bygg/bygg.py tests/fixtur/kurs dist
python3 -m http.server -d dist 8000   # open http://localhost:8000
```

Progress is not saved and the chat is off when it runs this way. The tests are described in
[Development](docs/DEVELOPMENT.md).

## Status

It works, and I use it for my own courses. Next up is having other people install it.

No course material is included. Textbooks and exams belong to their authors, so everything in this repository is
made up for the tests and the demo.

## License

Copyright © 2026 Adam Bergkvist. Licensed under [AGPL-3.0](LICENSE): you may use, change and share the code. If you distribute a changed version or run one as a
service for others, you have to make its source code available under the same license. KaTeX and the fonts in
`sida/vendor/` have their own licenses, included next to them.
