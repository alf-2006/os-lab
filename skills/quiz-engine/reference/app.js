/*
 * Reference app: the smallest complete UI the engine needs.
 *
 * It is intentionally plain. Copy it, keep the engine calls, and replace every
 * piece of markup and CSS with a design of your own (see ../SKILL.md, step 4).
 */
import { createEngine, round } from '../engine/quiz-engine.js';
import { timeline } from '../engine/plugins/timeline.js';
import { bank } from './bank.example.js';

const engine = createEngine({
  bank: bank.items,
  config: { key: `quizref.v1:${location.pathname}`, version: 1 },
  plugins: { timeline },
});

const root = document.getElementById('app');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const TYPE_LABEL = { mc: 'Multiple choice', tf: 'True or false', pair: 'Which statement', fill: 'Fill the blank', fix: 'Correct it', term: 'Name it', num: 'Calculate', built: 'Worked problem' };

let page = 'home';
let filter = 'all';
let view = [];
let showTranslation = false;
let draft = { paper: bank.papers[0].id, mode: 'exam', name: '' };
let micro = null;

const state = () => engine.state;
const current = () => engine.item(state().ids[state().pos]);
const fmtTime = (t) => [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map((n) => String(n).padStart(2, '0')).join(':');

/* ---------------- home ---------------- */

function renderHome() {
  const saved = engine.restore();
  page = 'home';
  const sc = saved ? engine.score() : null;
  root.innerHTML = `
    <div class="wrap">
      <header class="top">
        <h1>${esc(bank.meta.title)}</h1>
        <p class="muted">${esc(bank.meta.subject)} · ${esc(bank.meta.level ?? '')}</p>
      </header>
      ${saved ? `<section class="card saved">
        <p><strong>${saved.done ? 'Last result' : 'Attempt in progress'}</strong> · ${esc(saved.name)}</p>
        <p class="muted">${esc(saved.title)} · ${saved.done ? `${sc.earned} / ${sc.max}` : `${saved.ids.filter((id) => engine.isComplete(engine.item(id), saved.answers[id])).length} of ${saved.ids.length} answered`}</p>
        <div class="row">
          <button data-act="resume">${saved.done ? 'Show result' : 'Continue'}</button>
          <button class="ghost" data-act="erase">Delete</button>
        </div>
      </section>` : ''}
      <section class="card">
        <h2>Paper</h2>
        <select id="paper">${bank.papers.map((p) => `<option value="${p.id}" ${p.id === draft.paper ? 'selected' : ''}>${esc(p.name)}${p.description ? ` — ${esc(p.description)}` : ''}</option>`).join('')}</select>
        <h2>Your name</h2>
        <input id="name" value="${esc(draft.name)}" placeholder="Name on the result" maxlength="50">
        <h2>Marking</h2>
        <div class="row">
          <button class="${draft.mode === 'exam' ? 'on' : 'ghost'}" data-act="mode" data-v="exam">Exam</button>
          <button class="${draft.mode === 'train' ? 'on' : 'ghost'}" data-act="mode" data-v="train">Training</button>
        </div>
        <p class="muted">${draft.mode === 'exam' ? 'Your mark and explanations appear after you submit.' : 'Each answer is marked as you go, with its explanation.'}</p>
        <button class="primary" data-act="start">Start</button>
        <p class="muted small">Your name and marks stay on this device.</p>
      </section>
    </div>`;
}

/* ---------------- question ---------------- */

function renderTest() {
  const it = current();
  const answer = state().answers[it.id];
  const locked = engine.isLocked(it.id);
  const g = locked ? engine.grade(it, answer) : null;

  root.innerHTML = `
    <div class="wrap">
      <header class="top row between">
        <div>
          <p class="muted small">${state().mode === 'exam' ? 'Exam' : 'Training'} · ${esc(state().name)} · <span id="clock">${fmtTime(engine.elapsed())}</span></p>
          <h2>${esc(state().title)}</h2>
        </div>
        <div class="row">
          <button class="ghost" data-act="flag">${state().flags[it.id] ? 'Unflag' : 'Flag'}</button>
          <button class="ghost" data-act="home">Exit</button>
        </div>
      </header>
      <div class="progress"><i style="width:${(state().ids.filter((id) => engine.isComplete(engine.item(id), state().answers[id])).length / state().ids.length) * 100}%"></i></div>
      <div class="row between small muted"><span>Item ${state().pos + 1} of ${state().ids.length}</span><span>${TYPE_LABEL[it.type]} · ${it.marks ?? 1} mark${(it.marks ?? 1) === 1 ? '' : 's'}</span></div>

      <section class="card question">
        <h1 class="prompt" dir="${bank.meta.language === 'ar' ? 'rtl' : 'ltr'}">${formatPrompt(it.prompt)}</h1>
        ${it.promptTranslation ? `<button class="link" data-act="translate">${showTranslation ? 'Hide translation' : 'Translate'}</button>
          <p class="translation" ${showTranslation ? '' : 'hidden'} dir="rtl">${esc(it.promptTranslation)}</p>` : ''}
        <div id="response">${renderResponse(it, answer, locked)}</div>
        ${g ? `<div id="feedback">${renderFeedback(it)}</div>` : ''}
      </section>

      <nav class="row between">
        <button class="ghost" data-act="prev" ${state().pos === 0 ? 'disabled' : ''}>Previous</button>
        <div class="row">
          ${state().mode === 'train' && !locked ? `<button data-act="check">Check</button>` : ''}
          ${state().pos === state().ids.length - 1 ? `<button class="primary" data-act="submit">${state().done ? 'Result' : 'Submit'}</button>` : `<button class="primary" data-act="next">Next</button>`}
        </div>
      </nav>

      <section class="card">
        <h2>Items</h2>
        <div class="map">${state().ids.map((id, i) => `<button class="dot ${engine.status(id)} ${i === state().pos ? 'here' : ''}" data-act="goto" data-v="${i}">${i + 1}</button>`).join('')}</div>
        <p class="muted small">answered · wrong · flagged · empty</p>
        <button class="ghost" data-act="submit">Submit and see the result</button>
      </section>
    </div>`;
}

function formatPrompt(text) {
  return esc(text)
    .replace(/\[\[(.*?)\]\]/g, '<mark>$1</mark>')
    .replace(/_{3,}/g, '<span class="blank">_____</span>');
}

function renderResponse(it, answer, locked) {
  if (it.built) return renderBuilt(it, answer, locked);
  if (it.options) {
    return `<div class="options">${it.options
      .map((text, i) => {
        const chosen = answer === i;
        const correct = locked && it.answer === i;
        const wrong = locked && chosen && !correct;
        return `<button class="option ${chosen ? 'chosen' : ''} ${correct ? 'yes' : ''} ${wrong ? 'no' : ''}" data-act="answer" data-v="${i}" ${locked ? 'disabled' : ''}>${esc(text)}</button>`;
      })
      .join('')}</div>`;
  }
  return `<label class="field">
      <span>${it.type === 'num' ? 'Your result' : 'Your answer'}</span>
      <input id="typed" data-k="typed" value="${esc(answer ?? '')}" ${locked ? 'readonly' : ''} autocomplete="off" spellcheck="false" dir="ltr">
    </label>`;
}

/* ---- the built (timeline) editor ---- */

function renderBuilt(it, answer, locked) {
  const spec = it.built.spec;
  const a = answer ?? timeline.empty(it);
  const rows = spec.steps.length;
  const cells = a.cells ?? [];
  return `
    <p class="muted small">Rule: ${esc(spec.ruleName ?? spec.rule)}. One resource, start at 0, no switching cost.</p>
    <table class="given" dir="ltr"><thead><tr><th>Job</th>${spec.steps.map((s) => `<th>${esc(s)}</th>`).join('')}</tr></thead>
      <tbody>${['AT', 'BT'].map((k) => `<tr><th>${k}</th>${spec.given[k].map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>

    <h3>1. Draw the order</h3>
    <div class="segments">${a.segments
      .map(
        (s, i) => `<div class="segrow">
        <select data-seg="${i}" data-f="step" ${locked ? 'disabled' : ''}>
          <option value="">—</option>
          ${[...spec.steps, spec.idleLabel ?? 'Idle'].map((step) => `<option ${s.step === step ? 'selected' : ''}>${esc(step)}</option>`).join('')}
        </select>
        <span class="muted small">ends at</span>
        <input data-seg="${i}" data-f="end" value="${esc(s.end ?? '')}" inputmode="numeric" ${locked ? 'disabled' : ''}>
        ${!locked && a.segments.length > 1 ? `<button class="link" data-act="delseg" data-v="${i}">remove</button>` : ''}
      </div>`,
      )
      .join('')}</div>
    ${!locked ? `<button class="ghost" data-act="addseg">Add segment</button>` : ''}
    <div id="chartPreview">${chartPreview(it, a)}</div>
    <p class="muted small" id="segWarn"></p>

    <h3>2. Fill the metrics</h3>
    <table class="metrics" dir="ltr">
      <thead><tr><th>Job</th><th>ST</th><th>CT</th>${spec.metrics.map((m) => `<th>${esc(m.key)}</th>`).join('')}</tr></thead>
      <tbody>
        ${Array.from({ length: rows }, (_, r) => `<tr><th>${esc(spec.steps[r])}</th>
          <td class="auto" id="st${r}">–</td><td class="auto" id="ct${r}">–</td>
          ${spec.metrics.map((m, j) => `<td><input data-cell="${r * spec.metrics.length + j}" value="${esc(cells[r * spec.metrics.length + j] ?? '')}" inputmode="decimal" ${locked ? 'disabled' : ''}></td>`).join('')}
        </tr>`).join('')}
        <tr><th>Avg</th><td colspan="2" class="muted small">of each column</td>
          ${spec.metrics.map((m, j) => `<td><input data-cell="${rows * spec.metrics.length + j}" value="${esc(cells[rows * spec.metrics.length + j] ?? '')}" inputmode="decimal" ${locked ? 'disabled' : ''}></td>`).join('')}
        </tr>
      </tbody>
    </table>`;
}

function chartPreview(it, answer) {
  const p = timeline.parse(it, answer);
  if (!p.segments.length) return '<p class="muted small">The chart appears here as you add segments.</p>';
  return `<div class="chart" dir="ltr">${p.segments
    .map((s) => `<div class="band" style="flex:${s.end - s.start} 1 0" title="${esc(s.step)} ${s.start}–${s.end}"><b>${esc(s.step)}</b><small>${s.start}</small><small>${s.end}</small></div>`)
    .join('')}</div>`;
}

function refreshBuilt() {
  const it = current();
  const a = state().answers[it.id] ?? timeline.empty(it);
  const p = timeline.parse(it, a);
  if ($('chartPreview')) $('chartPreview').innerHTML = chartPreview(it, a);
  it.built.spec.steps.forEach((_, r) => {
    if ($(`st${r}`)) $(`st${r}`).textContent = p.starts[r] ?? '–';
    if ($(`ct${r}`)) $(`ct${r}`).textContent = p.ends[r] ?? '–';
  });
  if ($('segWarn')) $('segWarn').textContent = p.invalid >= 0 ? `Segment ${p.invalid + 1}: pick a step and an end greater than its start.` : '';
}

/* ---------------- feedback ---------------- */

function renderFeedback(it) {
  const fb = engine.feedback(it.id);
  const head = fb.ok ? (fb.typo ? 'Right, with a spelling fix' : 'Correct') : !fb.attempted ? 'Skipped' : 'Not right';
  return `
    <div class="feedback ${fb.ok ? 'good' : fb.attempted ? 'bad' : 'empty'}">
      <div class="row between"><strong>${head}</strong><span>${fb.earned} / ${fb.max}</span></div>
      ${!fb.ok && fb.attempted ? `<p>Your answer: <b>${esc(fb.yourAnswer)}</b> · Right answer: <b dir="ltr">${esc(typeof fb.correctAnswer === 'string' ? fb.correctAnswer : '')}</b></p>` : ''}
      ${fb.reason ? `<p class="why">${esc(fb.reason)}</p>` : ''}
      <p>${esc(fb.explain)}</p>
      ${fb.canonicalNote ? `<p class="muted small" dir="ltr">${esc(fb.canonicalNote)}</p>` : ''}
      ${fb.breakdown ? `<div class="row">${fb.breakdown.map((b) => `<span class="chip">${esc(b.label)} ${b.earned}/${b.max}</span>`).join('')}</div>` : ''}
      ${fb.notes?.length ? `<p class="why">${esc(fb.notes[0].text)}</p>` : ''}
      ${fb.options.some((o) => o.note) && !fb.ok ? `<details><summary>Why the other options are wrong</summary>${fb.options.filter((o) => !o.correct && o.note).map((o) => `<p><b dir="ltr">${esc(o.text)}</b> — ${esc(o.note)}</p>`).join('')}</details>` : ''}
      ${fb.source ? `<p class="muted small">Revise: ${esc(fb.source)}</p>` : ''}
      ${fb.followUp ? `<button class="link" data-act="example">Explain it with an example</button>` : ''}
      ${micro ? renderMicro(fb) : ''}
    </div>`;
}

function renderMicro(fb) {
  const f = fb.followUp;
  const picked = micro.picked;
  return `<div class="micro">
    <p>${esc(f.context)}</p>
    <p dir="ltr"><b>${esc(f.question)}</b></p>
    <div class="row">${f.options.map((o) => `<button class="${picked === o ? (o === f.answer ? 'yes' : 'no') : ''}" data-act="micro" data-v="${esc(o)}" ${picked ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>
    ${picked ? `<p>${picked === f.answer ? 'Exactly.' : 'Not quite.'} ${esc(f.note)}</p>` : ''}
  </div>`;
}

/* ---------------- result ---------------- */

function renderResult() {
  const sc = engine.score();
  const rep = engine.report(filter);
  page = 'result';
  root.innerHTML = `
    <div class="wrap">
      <header class="top">
        <p class="muted small">${esc(state().title)} · ${state().mode === 'exam' ? 'Exam' : 'Training'}</p>
        <h1>${sc.pct}% <span class="muted">${sc.earned} / ${sc.max}</span></h1>
        <p class="muted">${esc(state().name)} · ${fmtTime(state().time)} · ${sc.right} right · ${sc.wrong} wrong · ${sc.blank} empty</p>
      </header>
      <section class="card">
        <h2>By section</h2>
        ${sc.sections.map((s) => `<div class="bar"><span>${esc(s.label)}</span><div class="track"><i style="width:${s.max ? (100 * s.earned) / s.max : 0}%"></i></div><b>${s.earned} / ${s.max}</b></div>`).join('')}
      </section>
      <section class="card">
        <div class="row">${rep.filters.map((f) => `<button class="${filter === f.key ? 'on' : 'ghost'}" data-act="filter" data-v="${f.key}">${f.key} ${f.count}</button>`).join('')}</div>
        ${rep.rows.map((r) => `<button class="reviewRow" data-act="review" data-v="${r.index}"><span>${r.index + 1}</span><span class="preview">${esc(String(r.preview).slice(0, 90))}</span><b>${r.earned} / ${r.max}</b></button>`).join('')}
      </section>
      <div class="row">
        ${sc.wrong ? `<button data-act="retry" data-v="wrong">Practise the ${sc.wrong} you missed</button>` : ''}
        ${sc.blank ? `<button class="ghost" data-act="retry" data-v="blank">Do the ${sc.blank} you skipped</button>` : ''}
        <button class="ghost" data-act="again">Again</button>
        <button class="ghost" data-act="home">Another paper</button>
      </div>
    </div>`;
}

/* ---------------- events ---------------- */

function go(next) {
  page = next;
  render();
}

function render() {
  if (page === 'home') renderHome();
  else if (page === 'test') renderTest();
  else renderResult();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act;
  const v = b.dataset.v;
  switch (act) {
    case 'start': {
      const paper = bank.papers.find((p) => p.id === draft.paper) ?? bank.papers[0];
      engine.start({ ids: paper.items, title: paper.name, mode: draft.mode, name: draft.name || 'Student' });
      view = [...state().ids];
      showTranslation = false;
      return go('test');
    }
    case 'resume': {
      view = [...state().ids];
      return go(state().done ? 'result' : 'test');
    }
    case 'erase':
      engine.erase();
      return renderHome();
    case 'mode':
      draft.mode = v;
      return renderHome();
    case 'home':
      if (page === 'test' && !state().done) engine.pause();
      return renderHome();
    case 'answer':
      engine.setAnswer(current().id, Number(v));
      return renderTest();
    case 'flag':
      engine.setFlag(current().id);
      return renderTest();
    case 'translate':
      showTranslation = !showTranslation;
      return renderTest();
    case 'check':
      if (engine.check(current().id)) return renderTest();
      return;
    case 'next':
      if (state().pos < state().ids.length - 1) {
        state().pos += 1;
        engine.save();
        showTranslation = false;
        micro = null;
        return renderTest();
      }
      return;
    case 'prev':
      if (state().pos > 0) {
        state().pos -= 1;
        engine.save();
        showTranslation = false;
        micro = null;
        return renderTest();
      }
      return;
    case 'goto':
      state().pos = Number(v);
      engine.save();
      micro = null;
      return renderTest();
    case 'submit':
      if (!state().done) engine.submit();
      filter = 'all';
      return go('result');
    case 'addseg': {
      const it = current();
      const a = state().answers[it.id] ?? timeline.empty(it);
      a.segments.push({ step: '', end: '' });
      engine.setAnswer(it.id, a);
      return renderTest();
    }
    case 'delseg': {
      const it = current();
      const a = state().answers[it.id] ?? timeline.empty(it);
      a.segments.splice(Number(v), 1);
      engine.setAnswer(it.id, a);
      return renderTest();
    }
    case 'filter':
      filter = v;
      return renderResult();
    case 'review': {
      view = engine.report(filter).rows.map((r) => r.index);
      state().pos = Number(v);
      engine.save();
      return go('test');
    }
    case 'retry': {
      const ids = engine.retryIds(v);
      engine.start({ ids, title: v === 'wrong' ? 'Practice: what you missed' : 'Practice: what you skipped', mode: 'train', name: state().name });
      return go('test');
    }
    case 'again': {
      engine.start({ ids: [...state().ids], title: state().title, mode: state().mode, name: state().name });
      return go('test');
    }
    case 'example':
      micro = { picked: null };
      return renderTest();
    case 'micro':
      micro = { picked: v };
      return renderTest();
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'name') draft.name = t.value;
  if (t.id === 'typed' && page === 'test') engine.setAnswer(current().id, t.value);
  if (t.dataset.seg !== undefined && page === 'test') {
    const it = current();
    const a = state().answers[it.id] ?? timeline.empty(it);
    a.segments[Number(t.dataset.seg)][t.dataset.f] = t.value;
    engine.setAnswer(it.id, a);
    refreshBuilt();
  }
  if (t.dataset.cell !== undefined && page === 'test') {
    const it = current();
    const a = state().answers[it.id] ?? { segments: [{ step: '', end: '' }], cells: [] };
    a.cells[Number(t.dataset.cell)] = t.value;
    engine.setAnswer(it.id, a);
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'paper') draft.paper = t.value;
  if (t.dataset.seg !== undefined) {
    const it = current();
    const a = state().answers[it.id] ?? timeline.empty(it);
    a.segments[Number(t.dataset.seg)][t.dataset.f] = t.value;
    engine.setAnswer(it.id, a);
    refreshBuilt();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) {
    if (e.key === 'Enter' && e.target.id === 'typed' && page === 'test' && state().mode === 'train') engine.check(current().id) && renderTest();
    return;
  }
  if (page !== 'test') return;
  const it = current();
  if (it.options && !engine.isLocked(it.id) && /^[1-6]$/.test(e.key)) {
    const i = Number(e.key) - 1;
    if (i < it.options.length) {
      engine.setAnswer(it.id, i);
      renderTest();
    }
  }
});

document.addEventListener('visibilitychange', () => (document.hidden ? engine.pause() : engine.resume()));
window.addEventListener('pagehide', () => engine.pause());
window.addEventListener('pageshow', () => engine.resume());
setInterval(() => {
  const clock = $('clock');
  if (clock) clock.textContent = fmtTime(engine.elapsed());
}, 1000);

engine.restore();
render();
