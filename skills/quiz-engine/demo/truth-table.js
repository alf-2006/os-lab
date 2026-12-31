/*
 * A second built-problem plugin: the truth table.
 *
 * It shares nothing with the timeline except the contract, which is the point:
 * a new subject brings a new shape, not a new engine.
 *
 * Spec:
 *   {
 *     variables: ['p', 'q', 'r'],
 *     columns: [ { key:'and', label:'p ∧ q', expr:'p∧q' },
 *                { key:'main', label:'(p ∧ q) → r', expr:'(p∧q)→r' } ],
 *     verdict: { prompt:'The statement is…', options:['Tautology','Contradiction','Contingency'], answer:'Contingency' },
 *     count:   { prompt:'Rows where it is true', answer:7 },
 *     marks:   { cells:12, verdict:4, count:4 }
 *   }
 */

/* ---------- a small boolean-expression parser ---------- */

export function parseExpr(src) {
  const s = String(src)
    .replace(/<->|↔|≡/g, '↔')
    .replace(/->|→|⇒/g, '→')
    .replace(/[&·*]/g, '∧')
    .replace(/[|+]/g, '∨')
    .replace(/[~!]/g, '¬')
    .replace(/\s+/g, '');
  let i = 0;
  const peek = () => s[i];
  const eat = (c) => (s[i] === c ? (i++, true) : false);

  function iff() {
    let left = impl();
    while (eat('↔')) {
      const right = impl();
      const a = left, b = right;
      left = (v) => a(v) === b(v);
    }
    return left;
  }
  function impl() {
    const left = or();
    if (eat('→')) {
      const right = impl();
      return (v) => !left(v) || right(v);
    }
    return left;
  }
  function or() {
    let left = and();
    while (eat('∨')) {
      const right = and();
      const a = left, b = right;
      left = (v) => a(v) || b(v);
    }
    return left;
  }
  function and() {
    let left = unary();
    while (eat('∧')) {
      const right = unary();
      const a = left, b = right;
      left = (v) => a(v) && b(v);
    }
    return left;
  }
  function unary() {
    if (eat('¬')) {
      const inner = unary();
      return (v) => !inner(v);
    }
    return atom();
  }
  function atom() {
    const c = peek();
    if (c === undefined) throw new Error('unexpected end of expression');
    if (c === '(') {
      i++;
      const e = iff();
      if (!eat(')')) throw new Error('missing )');
      return e;
    }
    if (c === 'T' || c === '1') { i++; return () => true; }
    if (c === 'F' || c === '0') { i++; return () => false; }
    if (/[a-z]/i.test(c)) {
      i++;
      return (v) => !!v[c];
    }
    throw new Error(`unexpected ${c}`);
  }

  const fn = iff();
  if (i !== s.length) throw new Error('trailing characters in expression');
  return fn;
}

/** Every assignment of the variables, top row all-false first. */
export function rowsFor(variables) {
  const n = variables.length;
  return Array.from({ length: 2 ** n }, (_, r) => {
    const bits = r.toString(2).padStart(n, '0');
    return [...bits].map((b) => b === '1');
  });
}

const T = 'T';
const F = 'F';
const bool = (v) => v === true || v === T || v === 1;

function solve(spec) {
  const rows = rowsFor(spec.variables);
  const compiled = spec.columns.map((c) => ({ ...c, fn: parseExpr(c.expr) }));
  return rows.map((assignment) => {
    const vars = Object.fromEntries(spec.variables.map((v, i) => [v, assignment[i]]));
    const cells = compiled.map((c) => c.fn(vars));
    return { vars, cells };
  });
}

const empty = (item) => ({
  cells: Array(item.built.spec.variables.length ? 0 : 0).fill(''),
  verdict: '',
  count: '',
});

function blankAnswer(item) {
  const spec = item.built.spec;
  const n = rowsFor(spec.variables).length * spec.columns.length;
  return { cells: Array(n).fill(''), verdict: '', count: '' };
}

function has(item, answer) {
  if (!answer) return false;
  return (answer.cells ?? []).some((c) => String(c ?? '').trim() !== '') ||
    String(answer.verdict ?? '').trim() !== '' ||
    String(answer.count ?? '').trim() !== '';
}

function complete(item, answer) {
  const spec = item.built.spec;
  const need = rowsFor(spec.variables).length * spec.columns.length;
  return (
    (answer.cells ?? []).slice(0, need).every((c) => bool(c)) &&
    String(answer.verdict ?? '').trim() !== '' &&
    String(answer.count ?? '').trim() !== ''
  );
}

function grade(item, answer) {
  const spec = item.built.spec;
  const marks = { cells: 12, verdict: 4, count: 4, ...(spec.marks ?? {}) };
  const sol = solve(spec);
  const cells = answer?.cells ?? [];
  const checks = [];
  sol.forEach((row, r) =>
    row.cells.forEach((val, c) => checks.push(bool(cells[r * spec.columns.length + c]) === val)),
  );
  const cellsMark = Math.round(((marks.cells * checks.filter(Boolean).length) / checks.length) * 10) / 10;

  const verdictOk = String(answer?.verdict ?? '').trim() === spec.verdict.answer;
  const countOk = Number(String(answer?.count ?? '').replace(/\s/g, '')) === Number(spec.count.answer);
  const earned = Math.round((cellsMark + (verdictOk ? marks.verdict : 0) + (countOk ? marks.count : 0)) * 10) / 10;

  const notes = [];
  const firstBad = checks.findIndex((ok) => !ok);
  if (firstBad !== -1) {
    const r = Math.floor(firstBad / spec.columns.length);
    const c = firstBad % spec.columns.length;
    const assignment = spec.variables.map((v, i) => `${v}=${sol[r].vars[v] ? T : F}`).join(', ');
    notes.push({
      kind: 'cell',
      row: r,
      column: spec.columns[c].label,
      text: `Row ${r + 1} (${assignment}): column "${spec.columns[c].label}" should be ${sol[r].cells[c] ? T : F}.`,
    });
  }
  if (!verdictOk) notes.push({ kind: 'verdict', text: `The verdict is ${spec.verdict.answer}.` });
  if (!countOk) notes.push({ kind: 'count', text: `The statement is true in ${spec.count.answer} of ${sol.length} rows.` });

  return {
    earned,
    breakdown: [
      { key: 'cells', label: 'Table', earned: cellsMark, max: marks.cells },
      { key: 'verdict', label: 'Verdict', earned: verdictOk ? marks.verdict : 0, max: marks.verdict },
      { key: 'count', label: 'True rows', earned: countOk ? marks.count : 0, max: marks.count },
    ],
    checks,
    notes,
    solution: sol,
  };
}

const canonical = (item) => solve(item.built.spec);

function label(item, answer) {
  const filled = (answer?.cells ?? []).filter((c) => bool(c)).length;
  return `${filled} cells, ${answer?.verdict || 'no verdict'}`;
}

export const truthTable = { empty: blankAnswer, has, complete, grade, canonical, label, solve, rowsFor };
export default truthTable;
