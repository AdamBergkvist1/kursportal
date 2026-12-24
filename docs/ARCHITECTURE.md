# How Kursportal works

Kursportal has three parts: a page where you collect course material, a build that runs in the cloud, and the study
portal it produces. The code and most of the documentation are in Swedish; this page is the overview in English.

## The parts

| Folder | What it is |
|---|---|
| `uppstart/` | **Mina kurser** ("My courses"): add a course, drop files, start builds and follow their progress |
| `bygg/` | The build scripts: read PDFs, find where each problem sits on the page, validate the data, assemble a page |
| `docs/BYGGKORNING.md` | The instructions the build agent follows, step by step |
| `sida/` | The study portal: views (`app.js`), pure logic (`logik.js`), maths rendering (`matte.js`), 3D figures |
| `INSTALLERA.md` | Instructions that let Claude install everything in a new user's account |
| `tests/` | Unit tests, browser tests, a made-up course and a generated course with an answer key |

## What happens in a build

1. **Prepare.** Scripts read the book's structure, split it into chapters and sections, and locate each problem from
   the PDF's text layer.
2. **Publish early.** The portal goes live with the structure and original pages, then fills in while you use it.
3. **Transcribe.** Models transcribe problems and exam questions. A cheaper model writes and a stronger one reviews
   the exam methods.
4. **Check.** Scripts validate the format and recompute worked examples with SymPy. What fails is left out, and the
   rest of the build carries on.
5. **Fill in.** The checked data is written to the portal's database.

An interrupted build continues where it stopped, because each step saves its result.

## Decisions worth explaining

**The portal is fixed code, and only the data is generated.** Generating a new site for each course would have meant new
bugs for each course. With one codebase, a fix reaches every portal and the tests cover what people actually use.

**About twenty exam methods instead of a hundred cards.** The first portal had 111 method cards, and I only ever
marked my progress on 25 of them. The current version merges them into the few operations that exams keep testing, and
gives newer exams more weight.

**One chapter at a time.** An early build stopped halfway because it hit the usage limit. Builds now cover a single
chapter, started when you need it. Using fewer and larger sub-agents also cut a test build from 809,000 to 290,000
tokens, and its score went from 150 to 152 out of 152.

**A script replaced the video-search agent.** Finding videos for each section was first an agent's job. Fixed ranking
rules on top of the YouTube API now do it, and the model only writes a search phrase. You approve or remove each
suggestion.

**Handwritten solutions stay as images.** Transcribing them was the largest cost and easy to get wrong. The original is
shown instead, and only the final answer is extracted.

## Security problems found and fixed

A review of the project in December 2026 found that generated content was trusted too much:

- **Course data could run code in the portal.** A few fields were inserted without escaping. They are now escaped, and
  figures are filtered through an allowlist. `tests/ui/smuggel.js` injects hostile values into every field.
- **The SymPy check could run any Python.** It executed code written by a model. The code is now parsed first, and only
  an allowlist of mathematical expressions gets through (`karna_kod_fel` in `bygg/grund.py`).
- **Database text was pasted into shell commands.** It is now passed as files.
- **Sharing a portal gave others write access.** The database now has rules that only let the owner read and write.

A second review on 24 December 2026 used independent AI reviewers, one of which was cut short. It found that a saved chat message could still
run code, and that text in the database could end up in the build task. Both are fixed and covered by `tests/ui/databas.js`.

The same night a real build was given files with six hidden, harmless instructions: white text, visible text, an exam, the
course information, HTML code and a PDF title. It followed none of them. That is one build of one chapter, not a proof. The build has
no access to email or GitHub, and is told to treat documents as data.
