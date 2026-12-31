# Question types

Eight types. Seven are one-line items that grade themselves; `built` is the
worked problem and needs a plugin.

Every item carries `explain`: why the right answer is right. It is not optional
in the schema, because a quiz that only says "wrong" teaches nothing.

| type | what the learner does | graded by |
|---|---|---|
| `mc` | picks one of 2-6 options | index equality |
| `tf` | picks True or False (a 2-option `mc`) | index equality |
| `pair` | picks the correct statement out of 4 near-identical ones | index equality |
| `fill` | types the missing word in a sentence | normalised text, traps, typo tolerance |
| `fix` | corrects the part marked `[[...]]` | same as `fill`, plus a check that they did not repeat the marked words |
| `term` | names the thing a definition describes | same as `fill` |
| `num` | types a number or a fraction | numeric equality with tolerance |
| `built` | constructs an answer: a chart, a table, a grid | a plugin |

## Choice items (`mc`, `tf`, `pair`)

```json
{
  "id": "q1", "type": "mc", "marks": 1, "section": "logic",
  "prompt": "Which of these is a tautology?",
  "promptTranslation": "أنهي عبارة دي تحصيل حاصل؟",
  "options": ["p ∨ ¬p", "p ∧ ¬p", "p → q", "p ↔ q"],
  "answer": 0,
  "optionNotes": [
    "",
    "p ∧ ¬p is always false: a contradiction.",
    "p → q is false when p is true and q is false.",
    "p ↔ q is true only when both sides agree."
  ],
  "explain": "العبارة اللي بتفضل صح مهما كانت قيمة p هي التحصيل الحاصل.",
  "canonicalNote": "p ∨ ¬p is true under every assignment, so it is a tautology.",
  "source": "lecture 2, p. 7"
}
```

`optionNotes` is what makes the review worth reading: one short reason per wrong
option, in the learner's language. Write the note for the misconception, not a
restatement of the option.

`pair` items exist because some exams ask "which of these four statements is
correct?" where the four options are long and only one is exact. They grade
exactly like `mc`; the type only exists so the UI can render the options as
full-width statements instead of short chips.

## Text items (`fill`, `fix`, `term`)

```json
{
  "id": "q7", "type": "fill",
  "prompt": "The set of all subsets of A is called the ___ of A.",
  "accept": ["power set", "powerset", "P(A)"],
  "traps": {
    "cartesian product": "الـcartesian product بيطلع أزواج مرتبة، مش مجموعات جزئية.",
    "partition": "الـpartition بيقسّم A، لكنه مش كل المجموعات الجزئية."
  },
  "explain": "مجموعة كل المجموعات الجزئية اسمها power set، وعددها 2 أس عدد عناصر A.",
  "answerLanguage": "en"
}
```

The grader, in order:

1. **Normalise.** Arabic-Indic digits to Latin, lower case, punctuation and
   bidi marks stripped, leading "the / a / an / the answer is" dropped. Spaces
   are ignored when comparing, so "power set" = "powerset".
2. **Exact match** against `accept`, plus, for `fill`/`fix`, the whole sentence
   with the answer substituted (students often retype the sentence).
3. **Declared traps.** If the learner's answer matches a trap key, that trap's
   reason is shown. This is the single highest-value field in a text item:
   it turns "wrong" into "here is the thing you confused it with".
4. **One-edit typo.** A one-letter slip in a word of 6+ letters is accepted, and
   the feedback says the spelling was corrected. The guard: the answer must not
   be a real word from the bank's vocabulary, so "cache" never silently accepts
   "catch".
5. **Structural hints.** Answer in the wrong script, the question repeated back
   for `fix`, a fragment of the right answer, or the right answer plus extra
   words: each gets its own explanation instead of a bare "wrong".

`fix` prompts mark the wrong words with `[[...]]`:

```json
{ "id": "q9", "type": "fix", "prompt": "Every relation on a set is [[symmetric]].",
  "accept": ["reflexive"], "explain": "..." }
```

## Number items (`num`)

```json
{ "id": "q20", "type": "num", "answer": 0.5, "percent": true,
  "traps": { "25": "قسمت على 4 بدل 2." },
  "explain": "..." }
```

Accepts `0.5`, `.5`, `1/2`, `٥٠%`. Tolerance is 0.005 by default and comes from
the engine config. Use `num` instead of `fill` whenever the answer is a quantity:
it removes the "is 0.50 the same as .5" argument.

## Built items (`built`)

See [built-problems.md](built-problems.md).

## Writing items that are worth answering

- One idea per item. If the explanation needs two "because"s, split the item.
- Distractors should be the mistakes students actually make, not random wrong
  words. The best distractor is the answer to a neighbouring question.
- `explain` says why the right answer is right. `optionNotes` say why each wrong
  one is wrong. They are different jobs; do not copy one into the other.
- Keep the prompt in the language the exam is written in, and put the learner's
  language in `promptTranslation`, `explain`, `optionNotes` and `traps`.
- Add `source` ("lecture 4, p. 12") on every item you can. During revision the
  learner needs to go back to the page, not just be told they were wrong.
- `followUp` gives the learner a second, unmarked run at the same idea:

```json
"followUp": {
  "context": "فكّر في مجموعة فيها 3 عناصر.",
  "question": "How many subsets does a 3-element set have?",
  "options": ["8", "6"],
  "answer": "8",
  "note": "2 أس 3 = 8، وده بيدخل فيه المجموعة الفاضية والمجموعة نفسها."
}
```
