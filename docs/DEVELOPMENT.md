# Development

## Requirements

- Python 3 and Node 22
- Poppler (`pdftotext`, `pdftoppm`) and LaTeX (`pdflatex`), which generate and read the test PDFs
- Playwright with Chromium, for the browser tests

```sh
pip install -r requirements-dev.txt
npm ci
npm install --no-save playwright && npx playwright install chromium
```

The test book is generated from LaTeX and not checked in, because PDFs are ignored to keep real course books out of
the repository. Build it once (twice through LaTeX, so that the table of contents is right):

```sh
(cd tests/fixtur/bok && pdflatex testbok.tex && pdflatex testbok.tex)
git checkout tests/fixtur/bok
```

## Tests

```sh
python3 -m pytest tests                      # build scripts and data format
node --test tests/*.test.js                  # page logic and maths

python3 bygg/bygg.py tests/fixtur/kurs dist  # build the test course
node tests/ui/klicktest.js dist              # click through every view
node tests/ui/rullning.js dist               # no unwanted scrolling, desktop and phone
node tests/ui/smuggel.js portal dist         # hostile content in every field
node tests/ui/underbygget.js                 # the portal while a build is running

python3 tests/varianter.py dist-varianter    # courses with parts missing
node tests/ui/varianter.js dist-varianter

python3 bygg/bygg_uppstart.py dist-uppstart  # Mina kurser
node tests/ui/uppstart.js dist-uppstart
node tests/ui/smuggel.js uppstart dist-uppstart
node tests/ui/databas.js dist dist-uppstart   # hostile documents in the database
node tests/ui/framsteg.js dist               # progress and chats are never overwritten by unread data
node tests/ui/ihop.js dist-uppstart dist     # a course opened inside Mina kurser
node tests/ui/kedja.js                       # new course, next chapter and rebuild with the real scripts
```

GitHub Actions runs them on every push to `main`, except `kedja.js`, which needs both LaTeX and a browser.

## Build a course page from data

```sh
python3 bygg/validera.py <course folder>
python3 bygg/bygg.py <course folder> <output folder>
```

The format is described in [DATAFORMAT.md](DATAFORMAT.md) (in Swedish).

## Rules

- **Never commit course material**: no textbooks, exams, page images or excerpts.
- Write the test first for build scripts and page logic.
- Open every view in a browser before publishing.
