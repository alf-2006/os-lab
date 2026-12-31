---
name: quiz-engine
description: Build a practice-quiz web app for any subject with the same engine as alf-2006/os-lab — five question types, exam and training modes, partial credit, Egyptian-Arabic explanations of why an answer is wrong, a follow-up example, and answers that survive closing the page — but with a new design of your own each time. Use when the user says "اعمل quiz" / "اعملي كويز" / "practice app for <subject>" / "questions with explanations".
---

# quiz-engine

The engine is the part of the OS Lab app that is worth keeping: how it asks,
how it marks, what it tells the learner after a wrong answer, and how it keeps
their place. The look is not worth keeping. This skill gives you the engine and
tells you to design the surface yourself.

Read this whole file before writing code. Then read
[docs/question-types.md](docs/question-types.md) and, if the subject has a
worked problem, [docs/built-problems.md](docs/built-problems.md).

## What you deliver

A folder that opens in a browser with no build step and no network:

```
<quiz>/
  index.html        the app
  app.js            UI for this quiz (yours, new)
  styles.css        the design (yours, new)
  bank.<subject>.js the question bank (content)
  <plugin>.js       only if the subject has a constructed problem
```

It may import the shared engine (`engine/quiz-engine.js`) or inline it if the
user wants one file. Everything else is per-quiz.

## The five behaviours that must survive

A quiz that loses any of these is not this engine:

1. **Five kinds of question, honestly marked.** Multiple choice, true/false,
   fill-in, "which statement", and a constructed worked problem worth a big
   block of marks and graded in parts. Add `fix`, `term` and `num` where the
   subject wants them.
2. **Two modes.** *Exam*: answer everything, then submit and see the mark and
   every explanation. *Training*: each answer is marked the moment it is
   checked, with its explanation, and cannot be changed afterwards.
3. **The reason, not the verdict.** After a wrong answer the learner sees their
   answer next to the right one, a sentence about *that* mistake, the general
   explanation, the model answer, and — where it exists — why each other option
   is wrong. "Wrong" alone is a bug.
4. **Nothing is lost.** Answers, marks, flags, the timer and the current
   position are saved on the device; closing the page and coming back offers
   "continue" and lands on the same question.
5. **A follow-up example.** After the feedback, an unmarked second question on
   the same idea, so a wrong answer turns into a small piece of practice.

## Steps

### 0. Pin down the material first

Ask only what you cannot infer: the subject and level, the language the exam is
written in, the language the learner wants explanations in (default: Egyptian
Arabic), the source material, and the shape of the real exam if there is one.
Do not invent syllabus content: if you were given notes or a past paper, every
item must be traceable to it, and each item's `source` field says where.

### 1. Design the paper before writing a single item

Decide the marks first, then fill the sections. A shape that works for a
50-mark paper:

| section | items | marks each | total |
|---|---|---|---|
| multiple choice | 10 | 1 | 10 |
| true/false | 5 | 1 | 5 |
| fill-in | 10 | 1 | 10 |
| which statement | 5 | 1 | 5 |
| worked problem | 1 | 20 | 20 |

Change the mix to fit the exam, but make the arithmetic visible on the landing
page ("31 سؤال · 50 درجة") and in the results section breakdown. A learner who
cannot see where the 50 came from does not trust the mark.

### 2. Write the bank

One object per item, ids that never change (saved progress points at them).
The full field list is in [schema/quiz-bank.schema.json](schema/quiz-bank.schema.json)
and per-type rules in [docs/question-types.md](docs/question-types.md).

Non-negotiables per item:

- `prompt` in the exam's language; `promptTranslation` for the learner.
- `explain`: why the right answer is right. Arabic, one or two sentences,
  naming the confusion, not restating the answer.
- `optionNotes` (choice items): one short reason per wrong option. This is what
  the learner opens when they get it wrong.
- `traps` (text items): the wrong answers people actually write, mapped to why
  each is wrong. Two or three per item is enough; they are what turns "wrong"
  into "you confused X with Y".
- `source`: lecture and page, so the learner can go back.
- `followUp`: context, a two-option question, the answer, and the note that
  explains it.

Write the distractors from the mistakes in the material, not from the answer
list: the best wrong option is the right answer to a neighbouring question.

### 3. Build the constructed problem

If the subject has an exercise where the learner builds something (a chart, a
table, a grid) and then computes from it, do not fake it with multiple choice.
Write a plugin: ~100-150 lines, one file, registered under a name. The contract
is in [docs/built-problems.md](docs/built-problems.md).

Two plugins ship with this skill and they share nothing but the contract:

- `engine/plugins/timeline.js` — the scheduling problem from OS Lab: draw the
  order, derive start/end from the drawing, fill a metrics table and averages.
- `demo/truth-table.js` — fill a truth table, then classify the statement.

Rules: the canonical answer must be computable in code, marks must be split
into visible parts, and the feedback must name the first place the learner's
construction diverged. If you cannot compute the answer, the problem does not
belong in a self-marking quiz; say so instead of grading it by eye.

### 4. Design a new look

The user asked for the engine, not the skin. **Do not reuse OS Lab's visual
design** — not its palette, not its rounded cards, not its pixel avatars, not
its layout. Decide a point of view and write it down in one sentence before you
write CSS; for the maths demo it was *"an exam desk: aged paper, a red marker,
a mark sheet for the result"*.

Give the quiz:

- its own palette (three or four colours, one of them an accent used sparingly),
- its own type pairing (a display face for the title and the mark, a mono face
  for numbers, labels and the timer),
- its own layout metaphor for the question map (a rail, a spine, a receipt),
- its own shape for the result (a stamp, a ring, a mark sheet),
- one moment of craft the engine did not ask for (a stamped mark, ruled paper,
  a perforated edge, a theme switch).

Then check it in both light and dark if you ship both, and at 380 px wide.

### 5. Wire the engine

Screens and states you must implement (names are yours):

- **landing**: paper picker, name, exam/training toggle, resume card if a saved
  attempt exists, the marks summary;
- **question**: index, type, marks, prompt, translation toggle, the response
  control for that type, feedback when locked, previous/next, flag, item map,
  submit;
- **result**: mark and percentage, right/wrong/empty counts, per-section bars,
  filters (all / wrong / empty / right / flagged), a row per item that opens its
  review, and "practise what you missed" / "do what you skipped" / "again".

Engine calls, in order: `createEngine({ bank, config, plugins })` →
`restore()` → `start({ ids, title, mode, name })` → `setAnswer` / `flag` /
`check` / `submit` → `score()` / `report(filter)` / `feedback(id)`.

Persistence is the engine's job, not the view's: do not re-render the whole
question on every keystroke (it steals the caret), and call `pause()` when the
tab hides.

### 6. Verify before you ship

Run the app, not the code review. At minimum:

- [ ] each of the five types renders, accepts an answer, and marks correctly;
- [ ] a right answer, a wrong answer and an empty answer give three different
      pieces of feedback, all in the learner's language;
- [ ] a typed answer with a one-letter slip is accepted, and the feedback says
      the spelling was fixed;
- [ ] a declared trap answer shows its trap reason, not the generic one;
- [ ] training mode locks the item after checking; exam mode does not;
- [ ] the constructed problem awards partial credit and names the first wrong
      row/cell;
- [ ] the follow-up example opens, answers, and explains;
- [ ] reload the page mid-attempt: the resume card appears and continues on the
      same item with the timer where it was;
- [ ] the mark adds up to the total on the landing page;
- [ ] 380 px wide, nothing overflows; RTL prose with English terms reads
      correctly (see the `bdi` note below).

### 7. Publish

Static files, relative paths, no build. If it lives in a GitHub Pages repo,
give it its own folder and link it (`…/skills/quiz-engine/demo/`). Check the
published URL, not only the local file.

## Details that bite

- **Bidi.** Arabic prose with English terms needs the Latin runs isolated:
  wrap them in `<bdi dir="ltr">`. Otherwise "p ∧ ¬p" and "bijection" jump to the
  wrong end of the sentence. Do not run that replacement on already-escaped
  HTML (`&amp;` becomes `&<bdi>amp</bdi>;`); split the raw string, escape the
  parts, wrap the Latin ones.
- **Fractions in RTL.** "0 / 6" renders as "6 / 0". Every `a / b` goes in an
  element with `direction: ltr; unicode-bidi: isolate`.
- **Digits.** Learners type Arabic-Indic digits and fractions (`٥٠%`, `5/2`).
  The engine normalises them; do not add your own parsing on top.
- **Typo tolerance is guarded.** A one-edit slip is accepted only for words of
  6+ letters that are not real words from the bank, so "cache" never accepts
  "catch". Keep the guard when you edit the grader.
- **Versioned storage.** The saved-state key carries a version; bump it when
  the shape changes, or old attempts will restore into a broken app.
- **No `eval`.** Formulas in plugins go through the small parser in
  `timeline.js`.

## Limits — say these out loud rather than faking them

- The engine cannot invent the correct answer to a constructed problem. If the
  answer needs a human to compute it, do not ship the problem.
- Free-text answers are right or wrong: there is no partial credit for prose.
  The typo allowance and the trap reasons are the only nuance.
- Explanations are only as good as what you write in `explain`, `optionNotes`
  and `traps`. The engine never generates them.
- Averages, ratios and other derived rows exist only where a plugin computes
  them; a subject without averages should not pretend to have them.
- The demo's design is one answer, not the answer. Copying it is the one thing
  this skill asks you not to do.

## Files

| path | what it is |
|---|---|
| `engine/quiz-engine.js` | the engine: types, grading, modes, scoring, storage |
| `engine/plugins/timeline.js` | reference plugin: ordered timeline + metrics table |
| `schema/quiz-bank.schema.json` | the bank format, field by field |
| `docs/question-types.md` | each type, how it grades, how to write good items |
| `docs/built-problems.md` | the plugin contract and how to write one |
| `reference/` | a plain, complete app to copy and restyle |
| `demo/` | a finished quiz on a different subject, built with this skill |
| `engine/quiz-engine.test.mjs` | grading tests (`node --test`) |

## Where the fields came from

The OS Lab app (`../index.html`, saved-state version 6) used short keys; the
schema uses readable ones. Nothing was dropped:

| os-lab | schema |
|---|---|
| `q` | `prompt` |
| `ar` | `promptTranslation` |
| `why` | `explain` |
| `en` | `canonicalNote` |
| `o` / `a` | `options` / `answer` |
| `wrong` | `optionNotes` |
| `traps` | `traps` |
| `max` | `marks` |
| `page` | `source` |
| `coach` | `followUp` |
| `k` | `type` |
| `alg` / `at` / `bt` / `ref` | `built.spec` (see the timeline plugin) |
