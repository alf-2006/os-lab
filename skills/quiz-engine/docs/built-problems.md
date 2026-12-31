# Built problems (the `built` type)

The scheduling exercise in os-lab is not one question type among many; it is a
*shape*: the learner constructs something (an ordered timeline), the engine
derives the values that follow from that construction, and the learner then
fills a table of numbers plus their averages, all for partial credit.

That shape generalises. What changes per subject is:

- what the steps are (processes, phases, machines, days, species),
- what the given data is (arrival and burst times, durations, counts),
- which rule decides the order (first come, shortest first, shortest remaining),
- which columns the learner must compute, and with which formulas.

Everything above lives in `built.spec`, so the plugin stays subject-free.

## The contract

A plugin is an object registered under a name:

```js
engine = createEngine({ bank, plugins: { timeline, truthTable } });
// item: { type: 'built', built: { plugin: 'truthTable', spec: {...} } }
```

A plugin implements:

| member | job |
|---|---|
| `empty(item)` | the blank answer object |
| `has(item, answer)` | has the learner touched it at all? |
| `complete(item, answer)` | is it finished (enough to be graded)? |
| `grade(item, answer, ctx)` | `{ earned, breakdown, checks, notes, solution }` |
| `canonical(item)` | the model solution, for the review screen |
| `label(item, answer)` | one line describing what they built, for the review list |

`grade` returns marks out of the item's `marks` and a `breakdown` array; the
review screen prints the breakdown as bars, so partial credit is visible
("timeline 3.6/5, metrics 12/12, averages 2/3") instead of a bare total.

## The timeline plugin (shipped)

`engine/plugins/timeline.js`. Spec:

```js
{
  steps: ['P1', 'P2', 'P3', 'P4'],   // the things that take turns
  idleLabel: 'Idle',
  given: { AT: [0, 1, 4, 5], BT: [3, 2, 5, 4] },
  rule: 'fcfs' | 'shortest' | 'shortest-remaining',
  ruleName: 'FCFS',
  metrics: [
    { key: 'RT',  formula: 'ST-AT' },
    { key: 'TAT', formula: 'CT-AT' },
    { key: 'WT',  formula: 'TAT-BT' }
  ],
  marks: { order: 5, cells: 12, averages: 3 }
}
```

- The learner draws segments `{step, end}`; the start of each segment is the
  previous end, so the chart cannot contain gaps or overlaps.
- `ST` (first start) and `CT` (last end) are derived from the learner's own
  drawing, exactly as os-lab does: a wrong chart produces consistent but wrong
  metrics, and the feedback can say which of the two halves to fix first.
- Formulas are parsed by a small evaluator (no `eval`). A formula may use
  `AT`, `BT`, `ST`, `CT`, `N` and any metric defined above it in the list.
- Grading: the drawn order is compared unit by unit (5 marks, proportional), the
  table cells are compared with tolerance (12 marks, proportional), and each
  average is worth a mark (3). Adjust `marks` per item.

## Writing a new plugin

The demo in `../demo/` is a second, independent plugin: a truth table.

```js
{ type: 'built', marks: 20,
  built: { plugin: 'truthTable',
           spec: { variables: ['p','q','r'], columns: [...], verdicts: [...] } } }
```

It shares nothing with the timeline except the contract. That is the test of the
contract: if a new subject needs a new shape, write a ~100-line plugin, not a new
engine.

Rules of thumb for a plugin:

1. Keep the *correct answer* computable. If the canonical solution needs a human,
   the plugin cannot give partial credit honestly.
2. Derive as much as possible from what the learner built, so the feedback can
   separate "your construction is wrong" from "your arithmetic is wrong".
3. Return `notes` that name the first place it diverged and why, in the learner's
   language where the plugin can, and through spec strings where it cannot.
4. Never award marks for an empty answer. `grade` is called with `attempted`
   already false in that case; return zeros.
