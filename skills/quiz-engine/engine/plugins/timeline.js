/*
 * plugins/timeline.js — reference plugin for the "built" question type.
 *
 * It reproduces the worked problem inside alf-2006/os-lab: the learner draws
 * an ordered timeline of steps (a Gantt-style chart), the engine derives each
 * step's first start and last completion from that drawing, and the learner
 * fills a table of metrics plus their averages.
 *
 * The subject-specific words (step names, column names, formulas, rule text)
 * all come from the item's `built.spec`, so the same plugin grades a CPU
 * schedule, a machine queue, a hospital triage rota, or a bus timetable.
 *
 * Item shape:
 *   {
 *     type: 'built',
 *     marks: 20,
 *     built: {
 *       plugin: 'timeline',
 *       spec: {
 *         steps: ['P1','P2','P3','P4'],
 *         idleLabel: 'Idle',
 *         given: { AT: [0,1,4,5], BT: [3,2,5,4] },
 *         rule: 'fcfs' | 'shortest' | 'shortest-remaining',
 *         ruleName: 'FCFS',
 *         metrics: [ { key:'RT',  formula:'ST-AT' },
 *                    { key:'TAT', formula:'CT-AT' },
 *                    { key:'WT',  formula:'TAT-BT' } ],
 *         marks: { order: 5, cells: 12, averages: 3 }
 *       }
 *     }
 *   }
 */

/* ---------- a tiny safe expression evaluator (no eval) ---------- */

function tokenize(src) {
  const out = [];
  const re = /\s*([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[-+*/()])/g;
  let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return out;
}

export function evaluate(expr, vars) {
  const tokens = tokenize(expr);
  let i = 0;
  const peek = () => tokens[i];
  const eat = (t) => (tokens[i] === t ? (i++, true) : false);

  function factor() {
    const t = peek();
    if (t === undefined) throw new Error('unexpected end of formula');
    if (t === '-') { i++; return -factor(); }
    if (t === '(') {
      i++;
      const v = sum();
      if (!eat(')')) throw new Error('missing )');
      return v;
    }
    if (/^\d/.test(t)) { i++; return Number(t); }
    if (/^[A-Za-z_]/.test(t)) {
      i++;
      if (!(t in vars)) throw new Error(`unknown variable ${t}`);
      return Number(vars[t]);
    }
    throw new Error(`unexpected token ${t}`);
  }
  function product() {
    let v = factor();
    for (;;) {
      if (eat('*')) v *= factor();
      else if (eat('/')) v /= factor();
      else return v;
    }
  }
  function sum() {
    let v = product();
    for (;;) {
      if (eat('+')) v += product();
      else if (eat('-')) v -= product();
      else return v;
    }
  }
  const value = sum();
  if (i !== tokens.length) throw new Error('trailing tokens in formula');
  return value;
}

/* ---------- solving the timeline ---------- */

const num = (v) => {
  const n = Number(String(v ?? '').trim());
  return Number.isFinite(n) ? n : null;
};

function order(candidates, spec, remaining, running, prev) {
  const { given } = spec;
  const byArrival = (a, b) => given.AT[a] - given.AT[b] || a - b;
  if (spec.rule === 'fcfs') return candidates.sort(byArrival)[0];
  const key = (i) => (spec.rule === 'shortest-remaining' ? remaining[i] : given.BT[i]);
  candidates.sort((a, b) => key(a) - key(b) || (a === prev ? -1 : b === prev ? 1 : 0) || byArrival(a, b));
  return candidates[0];
}

/** Canonical solution: segments, per-step start/end, metrics, averages. */
export function solve(spec) {
  const { AT, BT } = spec.given;
  const n = AT.length;
  const remaining = [...BT];
  const startedAt = Array(n).fill(null);
  const endedAt = Array(n).fill(null);
  const segments = [];
  const events = [];
  let previous = -1;

  for (let t = 0; t < 500 && remaining.some((x) => x > 0); t++) {
    const ready = [];
    for (let i = 0; i < n; i++) if (AT[i] <= t && remaining[i] > 0) ready.push(i);
    const running = ready.includes(previous);
    const keep = running && spec.rule !== 'shortest-remaining' ? previous : order(ready, spec, remaining, running, previous);
    const next = ready.length ? keep : -1;

    if (!t || next !== previous || AT.includes(t)) {
      events.push({ t, ready: [...ready], remaining: [...remaining], next, previous, running });
    }

    const name = next === -1 ? spec.idleLabel ?? 'Idle' : spec.steps[next];
    const last = segments[segments.length - 1];
    if (last && last.step === name) last.end = t + 1;
    else segments.push({ step: next === -1 ? null : spec.steps[next], index: next, start: t, end: t + 1 });

    if (next !== -1) {
      if (startedAt[next] === null) startedAt[next] = t;
      remaining[next] -= 1;
      endedAt[next] = t + 1;
    }
    previous = next;
  }

  const rows = spec.steps.map((_, i) => {
    const vars = {
      ST: startedAt[i],
      CT: endedAt[i],
      AT: AT[i],
      BT: BT[i],
      N: i + 1,
    };
    // metrics may be defined in terms of earlier metrics (WT = TAT - BT)
    const values = spec.metrics.map((m) => {
      let v = NaN;
      try { v = evaluate(m.formula, vars); } catch (e) { v = NaN; }
      vars[m.key] = v;
      return v;
    });
    return { start: startedAt[i], end: endedAt[i], vars, values };
  });

  const averages = spec.metrics.map((_, j) => rows.reduce((a, r) => a + r.values[j], 0) / n);
  return { segments, rows, averages, n, events, length: segments.reduce((a, s) => a + (s.end - s.start), 0) };
}

/** Expand the canonical solution into a flat list of expected table cells. */
function expected(spec) {
  const sol = solve(spec);
  const cells = [];
  sol.rows.forEach((row, r) => {
    spec.metrics.forEach((m, j) => cells.push({ row: r, metric: j, key: m.key, value: row.values[j] }));
  });
  return { sol, cells };
}

/* ---------- plugin ---------- */

const empty = (item) => ({ segments: [{ step: '', end: '' }], cells: [] });

function parsed(item, answer) {
  const spec = item.built.spec;
  const list = answer?.segments ?? [];
  const segments = [];
  const starts = Array(spec.steps.length).fill(null);
  const ends = Array(spec.steps.length).fill(null);
  let t = 0;
  let invalid = -1;
  let used = false;

  for (let i = 0; i < list.length; i++) {
    const { step, end } = list[i];
    const value = num(end);
    if (!step && value === null && i === list.length - 1) break;
    used = true;
    const idx = step ? spec.steps.indexOf(step) : -1;
    const isIdle = step === (spec.idleLabel ?? 'Idle');
    if ((!step && !isIdle) || (step && idx < 0 && !isIdle) || !Number.isInteger(value) || value > 999 || value <= t) {
      invalid = i;
      break;
    }
    if (idx >= 0) {
      if (starts[idx] === null) starts[idx] = t;
      ends[idx] = value;
    }
    const last = segments[segments.length - 1];
    if (last && last.step === step) last.end = value;
    else segments.push({ step, index: idx, start: t, end: value });
    t = value;
  }
  return { segments, starts, ends, invalid, used, end: t };
}

function has(item, answer) {
  if (!answer) return false;
  const segs = answer.segments ?? [];
  return segs.some((s) => s.step || String(s.end ?? '').trim() !== '') || (answer.cells ?? []).some((c) => String(c ?? '').trim() !== '');
}

function complete(item, answer) {
  const spec = item.built.spec;
  const p = parsed(item, answer);
  const cells = answer?.cells ?? [];
  return (
    p.invalid < 0 &&
    p.segments.length > 0 &&
    spec.steps.every((_, i) => p.starts[i] !== null) &&
    Array.from({ length: spec.steps.length * spec.metrics.length }, (_, i) => num(cells[i])).every((v) => v !== null)
  );
}

function grade(item, answer, ctx = {}) {
  const spec = item.built.spec;
  const marks = { order: 5, cells: 12, averages: 3, ...(spec.marks ?? {}) };
  const tol = ctx.tolerance ?? 0.005000001;
  const p = parsed(item, answer);
  const { sol, cells: expectedCells } = expected(spec);

  // 1) the drawn order, compared unit by unit against the canonical timeline
  const mine = [];
  for (const s of p.segments) for (let t = s.start; t < s.end; t++) mine.push(s.step ?? null);
  const theirs = [];
  for (const s of sol.segments) for (let t = s.start; t < s.end; t++) theirs.push(s.step ?? null);
  const length = Math.max(mine.length, theirs.length);
  const matched = theirs.filter((step, i) => step === mine[i]).length;
  let orderMark = length ? (marks.order * matched) / length : 0;
  if (p.invalid !== -1) orderMark = Math.min(orderMark, marks.order - 0.1);
  orderMark = Math.round(orderMark * 10) / 10;

  // 2) the metric table, entered cell by cell
  const values = answer?.cells ?? [];
  const checks = expectedCells.map((c, i) => {
    const v = num(values[i]);
    return v !== null && Math.abs(v - c.value) <= tol;
  });
  const cellsMark = Math.round((marks.cells * checks.filter(Boolean).length) / expectedCells.length * 10) / 10;

  // 3) the averages row
  const avgValues = values.slice(spec.steps.length * spec.metrics.length);
  const avgChecks = sol.averages.map((v, j) => {
    const got = num(avgValues[j]);
    return got !== null && Math.abs(got - v) <= tol;
  });
  const avgMark = avgChecks.filter(Boolean).length;

  const earned = Math.round((orderMark + cellsMark + avgMark) * 10) / 10;
  const notes = [];

  if (p.invalid !== -1) {
    notes.push({
      kind: 'invalid',
      segment: p.invalid,
      text: `Segment ${p.invalid + 1}: pick a step and an end that is a whole number greater than its start.`,
    });
  } else if (matched < length) {
    const at = theirs.findIndex((step, i) => step !== mine[i]);
    const expectedStep = theirs[at] ?? null;
    const gotStep = mine[at] ?? null;
    notes.push({
      kind: 'divergence',
      at,
      text:
        gotStep === null
          ? `Your timeline stops at ${at}; work is still unfinished there.`
          : expectedStep === null
            ? `At ${at} nothing should be running.`
            : `At ${at} you ran ${gotStep}, the rule picks ${expectedStep}.`,
      context: sol.events.filter((e) => e.t <= at).pop() ?? null,
    });
  }

  return {
    earned,
    breakdown: [
      { key: 'order', label: 'Timeline', earned: orderMark, max: marks.order },
      { key: 'cells', label: 'Metrics', earned: cellsMark, max: marks.cells },
      { key: 'averages', label: 'Averages', earned: avgMark, max: marks.averages },
    ],
    checks,
    avgChecks,
    notes,
    solution: sol,
    mine: p,
  };
}

function canonical(item) {
  const { sol } = expected(item.built.spec);
  return sol;
}

function label(item, answer) {
  const p = parsed(item, answer);
  if (!p.segments.length) return '';
  return p.segments.map((s) => `${s.step ?? '—'} ${s.start}–${s.end}`).join(', ');
}

export const timeline = { empty, has, complete, grade, canonical, label, solve, evaluate, parse: parsed };
export default timeline;
