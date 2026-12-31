import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, gradeText, numeric, memoryStorage, buildVocab, round } from './quiz-engine.js';
import { timeline } from './plugins/timeline.js';

const items = {
  c1: { id: 'c1', type: 'mc', marks: 1, prompt: 'Which is a tautology?', options: ['p ∨ ¬p', 'p ∧ ¬p'], answer: 0, optionNotes: ['', 'Always false.'], explain: 'x' },
  t1: { id: 't1', type: 'tf', marks: 1, prompt: 'Every subset is countable.', options: ['True', 'False'], answer: 0, explain: 'x' },
  f1: {
    id: 'f1', type: 'fill', marks: 1, prompt: 'A ∪ B is the ___ of the two sets.',
    accept: ['union'], traps: { intersection: 'That is the overlap.' }, explain: 'x',
  },
  x1: { id: 'x1', type: 'fix', marks: 1, prompt: 'A ∪ B holds the elements in [[both sets]].', accept: ['either set'], explain: 'x' },
  n1: { id: 'n1', type: 'num', marks: 1, prompt: 'Half of one?', answer: 0.5, explain: 'x' },
  n2: { id: 'n2', type: 'num', marks: 1, prompt: 'What share?', answer: 50, percent: true, unit: '%', explain: 'x' },
  b1: {
    id: 'b1', type: 'built', marks: 20, prompt: 'Schedule it.',
    built: {
      plugin: 'timeline',
      spec: {
        steps: ['P1', 'P2', 'P3', 'P4'], idleLabel: 'Idle',
        given: { AT: [0, 1, 4, 5], BT: [3, 2, 5, 4] },
        rule: 'fcfs', ruleName: 'FCFS',
        metrics: [{ key: 'RT', formula: 'ST-AT' }, { key: 'TAT', formula: 'CT-AT' }, { key: 'WT', formula: 'TAT-BT' }],
        marks: { order: 5, cells: 12, averages: 3 },
      },
    },
  },
};
const vocab = buildVocab(items);

test('numbers the way students type them', () => {
  assert.equal(numeric('5/2'), 2.5);
  assert.equal(numeric('٥٠%', { percent: true }), 50);
  assert.equal(numeric(' 2,5 '), 2.5);
  assert.equal(numeric('2/0'), null);
  assert.equal(numeric('two'), null);
});

test('free text: exact, case and spacing', () => {
  assert.equal(gradeText(items.f1, 'Union', { vocab }).ok, true);
  assert.equal(gradeText(items.f1, '  the union. ', { vocab }).ok, true);
  assert.equal(gradeText(items.f1, 'union union', { vocab }).ok, false);
});

test('free text: a one-letter slip in a long word is accepted', () => {
  const item = { id: 'z', type: 'term', prompt: 'One-to-one and onto.', accept: ['bijection'], explain: 'x' };
  const g = gradeText(item, 'bijectoin', { vocab: buildVocab({ z: item }) });
  assert.equal(g.ok, true);
  assert.equal(g.typo, 'bijection');
});

test('free text: a declared trap explains itself', () => {
  const g = gradeText(items.f1, 'intersection', { vocab });
  assert.equal(g.ok, false);
  assert.match(g.reason, /overlap/);
});

test('free text: an Arabic answer to an English item is caught', () => {
  const g = gradeText(items.f1, 'اتحاد', { vocab, strings: { wrongLanguage: 'English please.' } });
  assert.equal(g.ok, false);
  assert.equal(g.reason, 'English please.');
});

test('free text: fix items reject the words already in the question', () => {
  const g = gradeText(items.x1, 'both sets', { vocab, strings: { sameAsQuestion: 'Give the replacement.' } });
  assert.equal(g.ok, false);
  assert.equal(g.reason, 'Give the replacement.');
});

test('a real word is never accepted as a typo', () => {
  const bank = { a: { id: 'a', type: 'term', prompt: 'Fast storage.', accept: ['cache'], explain: 'x' } };
  const g = gradeText(bank.a, 'catch', { vocab: buildVocab(bank) });
  assert.equal(g.ok, false);
});

function engineWith(ids = ['c1', 't1', 'f1', 'n1', 'b1']) {
  const storage = memoryStorage();
  const e = createEngine({ bank: items, plugins: { timeline }, storage, config: { key: 't', version: 1 } });
  e.start({ ids, title: 'Paper', mode: 'exam', name: 'Ahmed' });
  return e;
}

test('choice items mark by index and keep the option note', () => {
  const e = engineWith();
  e.setAnswer('c1', 1);
  const g = e.feedback('c1');
  assert.equal(g.ok, false);
  assert.match(g.reason, /Always false/);
  e.setAnswer('c1', 0);
  assert.equal(e.feedback('c1').ok, true);
});

test('a fraction counts as the number it equals', () => {
  const e = engineWith(['n1']);
  e.setAnswer('n1', '1/2');
  assert.equal(e.feedback('n1').ok, true);
  e.setAnswer('n1', '0.5');
  assert.equal(e.feedback('n1').ok, true);
  e.setAnswer('n1', '50%');
  assert.equal(e.feedback('n1').ok, false, 'half is not fifty percent');
});

test('a percentage item accepts the number with or without the sign', () => {
  const e = engineWith(['n2']);
  e.setAnswer('n2', '50%');
  assert.equal(e.feedback('n2').ok, true);
  e.setAnswer('n2', '٥٠');
  assert.equal(e.feedback('n2').ok, true);
});

test('score, sections and filters add up', () => {
  const e = engineWith(['c1', 't1', 'f1']);
  e.setAnswer('c1', 0);
  e.setAnswer('t1', 1);
  const sc = e.score();
  assert.equal(sc.max, 3);
  assert.equal(sc.earned, 1);
  assert.equal(sc.right, 1);
  assert.equal(sc.wrong, 1);
  assert.equal(sc.blank, 1);
  assert.equal(sc.pct, 33.3);
  assert.deepEqual(e.report('wrong').rows.map((r) => r.id), ['t1']);
  assert.deepEqual(e.report('blank').rows.map((r) => r.id), ['f1']);
  assert.deepEqual(e.retryIds('wrong'), ['t1']);
});

test('training mode locks an item, exam mode does not', () => {
  const storage = memoryStorage();
  const e = createEngine({ bank: items, plugins: { timeline }, storage, config: { key: 'k', version: 1 } });
  e.start({ ids: ['c1', 't1'], title: 'T', mode: 'train', name: 'A' });
  e.setAnswer('c1', 1);
  assert.equal(e.check('c1'), true);
  assert.equal(e.isLocked('c1'), true);
  assert.equal(e.setAnswer('c1', 0), false, 'a checked answer cannot change');
  assert.equal(e.state.answers.c1, 1);
});

test('answers and the clock survive a reload', () => {
  const storage = memoryStorage();
  const a = createEngine({ bank: items, plugins: { timeline }, storage, config: { key: 'save', version: 1 } });
  a.start({ ids: ['c1', 't1'], title: 'T', mode: 'exam', name: 'Ahmed' });
  a.setAnswer('c1', 0);
  a.state.pos = 1;
  a.pause();
  const b = createEngine({ bank: items, plugins: { timeline }, storage, config: { key: 'save', version: 1 } });
  const restored = b.restore();
  assert.equal(restored.answers.c1, 0);
  assert.equal(restored.pos, 1);
  assert.equal(restored.name, 'Ahmed');
});

test('a saved attempt with a missing item id is thrown away, not half-loaded', () => {
  const storage = memoryStorage();
  storage.set('x', JSON.stringify({ version: 1, ids: ['c1', 'gone'], title: 't', mode: 'exam', name: 'A', answers: {}, flags: {}, checked: {}, pos: 0, done: false, time: 0 }));
  const e = createEngine({ bank: items, storage, config: { key: 'x', version: 1 } });
  assert.equal(e.restore(), null);
});

test('timeline: the canonical FCFS schedule', () => {
  const sol = timeline.solve(items.b1.built.spec);
  assert.deepEqual(sol.segments.map((s) => `${s.step} ${s.start}-${s.end}`), ['P1 0-3', 'P2 3-5', 'P3 5-10', 'P4 10-14']);
  assert.deepEqual(sol.rows.map((r) => r.values), [[0, 3, 0], [2, 4, 2], [1, 6, 1], [5, 9, 5]]);
  assert.deepEqual(sol.averages, [2, 5.5, 2]);
});

test('timeline: full marks, and partial credit for a wrong order', () => {
  const sol = timeline.solve(items.b1.built.spec);
  const cells = [];
  sol.rows.forEach((r) => r.values.forEach((v) => cells.push(String(v))));
  sol.averages.forEach((v) => cells.push(String(v)));
  const perfect = { segments: sol.segments.map((s) => ({ step: s.step, end: String(s.end) })), cells };
  assert.equal(timeline.grade(items.b1, perfect).earned, 20);

  const wrongOrder = {
    segments: [{ step: 'P1', end: '1' }, { step: 'P2', end: '3' }, { step: 'P1', end: '5' }, { step: 'P3', end: '10' }, { step: 'P4', end: '14' }],
    cells,
  };
  const g = timeline.grade(items.b1, wrongOrder);
  assert.ok(g.earned < 20 && g.earned > 0);
  assert.match(g.notes[0].text, /At 1 you ran P2/);
});

test('an empty constructed answer earns nothing and is not "attempted"', () => {
  const e = engineWith(['b1']);
  const g = e.feedback('b1');
  assert.equal(g.attempted, false);
  assert.equal(g.earned, 0);
});
