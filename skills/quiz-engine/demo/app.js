/*
 * Math demo UI. Same engine as the reference app, a different design:
 * aged paper, red marker, a mark sheet for the result.
 */
import { createEngine, round } from '../engine/quiz-engine.js';
import { truthTable } from './truth-table.js';
import { bank } from './bank.math.js';

const engine = createEngine({
  bank: bank.items,
  config: {
    key: 'quiz.math.discrete.v1',
    version: 1,
    strings: {
      wrongLanguage: 'اكتب المصطلح بالإنجليزي زي ما السؤال بيطلب.',
      sameAsQuestion: 'كتبت نفس الجزء اللي في السؤال. المطلوب البديل اللي يخلّي الجملة صح.',
      incomplete: 'قريبة، بس ناقص جزء بيفرّق المعنى. قارن المصطلح كامل.',
      extra: 'في جزء من الإجابة الصح في كلامك، بس الصياغة الكاملة مش من ضمن الإجابات المقبولة.',
      expectNumber: 'اكتب رقم أو كسر زي 5/2، من غير وحدات.',
    },
  },
  plugins: { truthTable },
});

const root = document.getElementById('app');
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TYPE = {
  mc: 'اختيار من متعدد',
  tf: 'صح أو غلط',
  pair: 'اختر العبارة الصح',
  fill: 'أكمل الفراغ',
  fix: 'صحّح الخطأ',
  term: 'اكتب المصطلح',
  num: 'احسب',
  built: 'مسألة',
};
const LETTERS = 'ABCDEF';

/* Arabic sentence with English terms kept in their own LTR island, so
   "p ∧ ¬p" and "bijection" never break the line's reading order. */
function arText(x) {
  const parts = String(x ?? '').split(/([A-Za-z][A-Za-z0-9]*(?:[ \t/.+–-][A-Za-z0-9]+)*)/g);
  return parts.map((part, i) => (i % 2 ? `<bdi dir="ltr">${esc(part)}</bdi>` : esc(part))).join('');
}

let page = 'home';
let filter = 'all';
let showTranslation = false;
let exampleOpen = null;
let examplePick = null;
let draft = { paper: bank.papers[0].id, mode: 'exam', name: '' };
let confirmDialog = null;

const S = () => engine.state;
const now = () => engine.item(S().ids[S().pos]);
const time = (t) => [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map((n) => String(n).padStart(2, '0')).join(':');
const answeredCount = () => S().ids.filter((id) => engine.isComplete(engine.item(id), S().answers[id])).length;

/* ---------------- landing ---------------- */

function sectionsOf(paperId) {
  const paper = bank.papers.find((p) => p.id === paperId) ?? bank.papers[0];
  const out = [];
  for (const id of paper.items) {
    const it = bank.items[id];
    const key = it.section ?? it.type;
    let row = out.find((x) => x.key === key);
    if (!row) out.push((row = { key, label: it.sectionLabel ?? it.type, count: 0, marks: 0 }));
    row.count += 1;
    row.marks += it.marks ?? 1;
  }
  return out;
}

function home() {
  page = 'home';
  const saved = engine.restore();
  const sc = saved ? engine.score() : null;
  root.innerHTML = `
  <div class="desk">
    <header class="masthead">
      <p class="kicker">${esc(bank.meta.level)} · ${esc(bank.meta.subject)}</p>
      <h1 class="title">${esc(bank.meta.title)}</h1>
      <p class="subtitle">${esc(bank.meta.subtitle ?? '')}</p>
    </header>

    ${saved ? `<div class="resume">
      <b>${saved.done ? 'نتيجة محفوظة' : 'محاولة ناقصة'}</b>
      <span class="note">${esc(saved.name)} · ${esc(saved.title)} · ${saved.done ? `${sc.earned} / ${sc.max}` : `${saved.ids.filter((id) => engine.isComplete(engine.item(id), saved.answers[id])).length} من ${saved.ids.length}`}</span>
      <button class="btn" data-act="resume">${saved.done ? 'اعرض النتيجة' : 'كمّل'}</button>
      <button class="btn ghost" data-act="erase">امسح</button>
    </div>` : ''}

    <section class="sheet">
      <div class="sheet-head"><span>ورقة الإجابة</span><span>${esc(bank.papers.find((p) => p.id === draft.paper)?.description ?? '')}</span></div>
      <div class="cover">
      <div class="sheet-body">
      <label class="field"><span>الورقة</span>
        <select id="paper">${bank.papers.map((p) => `<option value="${p.id}" ${p.id === draft.paper ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      </label>

      <label class="field"><span>اسمك على الورقة</span>
        <input id="name" value="${esc(draft.name)}" maxlength="50" placeholder="اكتب اسمك" autocomplete="off">
      </label>

      <p class="small" style="color:var(--muted);margin:0 0 8px">طريقة التصحيح</p>
      <div class="tabs">
        <button data-act="mode" data-v="exam" aria-pressed="${draft.mode === 'exam'}">امتحان</button>
        <button data-act="mode" data-v="train" aria-pressed="${draft.mode === 'train'}">تدريب</button>
      </div>
      <p class="hint">${draft.mode === 'exam' ? 'بتسلّم في الآخر، وبعدها تشوف درجتك وشرح كل إجابة.' : 'كل إجابة بتتصحّح فورًا مع الشرح، وتقدر تكمّل بعدها.'}</p>

      <div style="margin-top:22px"><button class="go" data-act="start">ابدأ ${draft.mode === 'exam' ? 'الامتحان' : 'التدريب'} ←</button></div>
      <p class="hint">إجاباتك ودرجتك بيتحفظوا على الجهاز، لو قفلت الصفحة ورجعت تكمّل من نفس المكان.</p>
      </div>
      <aside class="cover-notes">
        <h4>الورقة فيها</h4>
        <ul>${sectionsOf(draft.paper).map((x) => `<li><span>${esc(x.label)}</span><small class="note">${x.count} أسئلة · ${x.marks} درجة</small></li>`).join('')}</ul>
        <h4>إزاي بتتصحّح</h4>
        <p>الامتحان: بتجاوب على الكل وبعدين تشوف الدرجة والشرح. التدريب: كل إجابة بتتصحّح فورًا مع سبب الخطأ، ومش بتتغيّر بعد التصحيح.</p>
        <p>المسألة الكبيرة (20 درجة) بتتقسم على أجزاء: الجدول، والتصنيف، وعدد الصفوف. بتاخد اللي صح منها حتى لو مش كاملة.</p>
      </aside>
      </div>
    </section>

    <p class="note" style="margin-top:18px">${bank.papers[0].items.length} سؤال · ${bank.papers[0].items.reduce((a, id) => a + (bank.items[id].marks ?? 1), 0)} درجة · ${esc(bank.meta.source ?? '')}</p>
  </div>`;
}

/* ---------------- question ---------------- */

function prompt(text) {
  return esc(text)
    .replace(/\[\[(.*?)\]\]/g, '<mark>$1</mark>')
    .replace(/_{3,}/g, '<span class="blank"></span>');
}

function test() {
  const it = now();
  const answer = S().answers[it.id];
  const locked = engine.isLocked(it.id);
  page = 'test';
  const pct = (answeredCount() / S().ids.length) * 100;

  root.innerHTML = `
  <div class="desk">
    <div class="topbar">
      <div class="toolbar">
        <button data-act="exit">← خروج</button>
        <button data-act="theme">${document.documentElement.dataset.mode === 'ink' ? 'ورق' : 'حبر'}</button>
      </div>
      <div class="who">${S().mode === 'exam' ? 'امتحان' : 'تدريب'} · ${esc(S().name)} · <span class="clock" id="clock">${time(engine.elapsed())}</span></div>
    </div>
    <div class="bar"><i style="width:${pct}%"></i></div>

    <div class="layout">
      <aside class="spine">
        <h3>الأسئلة</h3>
        <div class="grid">${S().ids.map((id, i) => {
          const st = engine.status(id);
          return `<button class="cell ${st === 'correct' ? 'correct' : st === 'wrong' ? 'wrong' : st === 'done' ? 'done' : ''} ${i === S().pos ? 'here' : ''} ${S().flags[id] ? 'flagged' : ''}" data-act="goto" data-v="${i}" title="${st}">${i + 1}</button>`;
        }).join('')}</div>
      </aside>

      <main class="card">
        <div class="card-top">
          <span class="idx">${S().pos + 1} / ${S().ids.length}</span>
          <span class="chip">${TYPE[it.type]}</span>
          <span class="chip">${it.marks ?? 1} درجة</span>
          ${(it.marks ?? 1) >= 5 ? `<span class="stamp">${it.marks}</span>` : ''}
        </div>
        <h2 class="prompt" dir="ltr">${prompt(it.prompt)}</h2>
        ${it.promptTranslation ? `<button class="linkbtn" data-act="translate">${showTranslation ? 'اخفي الترجمة' : 'ترجمة السؤال'}</button>
          <p class="translation" ${showTranslation ? '' : 'hidden'}>${esc(it.promptTranslation)}</p>` : ''}
        <div id="response">${response(it, answer, locked)}</div>
        ${locked ? `<div id="feedback">${feedback(it)}</div>` : ''}
        <nav class="nav">
          <button class="btn ghost" data-act="prev" ${S().pos === 0 ? 'disabled' : ''}>السابق</button>
          <div style="display:flex;gap:8px">
            <button class="btn ghost" data-act="flag">${S().flags[it.id] ? 'شيل العلامة' : 'علّم للمراجعة'}</button>
            ${S().mode === 'train' && !locked ? `<button class="btn" data-act="check">صحّح إجابتي</button>` : ''}
            ${S().pos === S().ids.length - 1 ? `<button class="btn mark" data-act="submit">${S().done ? 'النتيجة' : 'تسليم'}</button>` : `<button class="btn primary" data-act="next">التالي</button>`}
          </div>
        </nav>
      </main>
    </div>
  </div>`;
}

function response(it, answer, locked) {
  if (it.built) return built(it, answer, locked);
  if (it.options) {
    return `<div class="options">${it.options.map((text, i) => {
      const chosen = answer === i;
      const correct = locked && it.answer === i;
      const wrong = locked && chosen && !correct;
      return `<button class="opt ${correct ? 'is-good' : wrong ? 'is-bad' : ''}" data-act="answer" data-v="${i}" aria-pressed="${chosen}" ${locked ? 'disabled' : ''}>
        <span class="key">${LETTERS[i]}</span><span dir="ltr" lang="en">${esc(text)}</span>
        <span class="tick">${correct ? '✓' : wrong ? '✕' : chosen ? '•' : ''}</span>
      </button>`;
    }).join('')}</div>`;
  }
  const label = { num: 'النتيجة', fill: 'الكلمة الناقصة', fix: 'البديل الصح', term: 'المصطلح' }[it.type] ?? 'إجابتك';
  return `<div class="write"><label for="typed">${label} — اكتبها ${it.answerLanguage === 'ar' ? 'بالعربي' : 'بالإنجليزي'}</label>
    <input id="typed" value="${esc(answer ?? '')}" ${locked ? 'readonly' : ''} autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="…" inputmode="${it.type === 'num' ? 'decimal' : 'text'}"></div>`;
}

/* ---- truth table ---- */

function built(it, answer, locked) {
  const spec = it.built.spec;
  const a = answer ?? truthTable.empty(it);
  const rows = truthTable.rowsFor(spec.variables);
  const bad = new Set();
  if (locked) {
    const g = engine.grade(it, a);
    (g.checks ?? []).forEach((ok, i) => { if (!ok) bad.add(i); });
  }
  const val = (i) => String(a.cells?.[i] ?? '').trim();
  return `
  <div class="tt">
    <table>
      <thead><tr>
        ${spec.variables.map((v) => `<th class="given">${esc(v)}</th>`).join('')}
        ${spec.columns.map((c) => `<th class="mine">${esc(c.label)}</th>`).join('')}
      </tr></thead>
      <tbody>${rows.map((row, r) => `<tr>
        ${spec.variables.map((v, i) => `<td>${row[i] ? 'T' : 'F'}</td>`).join('')}
        ${spec.columns.map((c, j) => {
          const i = r * spec.columns.length + j;
          return `<td><button class="toggle ${bad.has(i) ? 'is-bad' : ''}" data-act="cell" data-v="${i}" data-cur="${val(i)}" ${locked ? 'disabled' : ''} ${val(i) ? `data-v-set="1"` : ''}>${val(i) || '·'}</button></td>`;
        }).join('')}
      </tr>`).join('')}</tbody>
    </table>
  </div>
  <div class="verdict">${spec.verdict.options.map((o) => `<button data-act="verdict" data-v="${esc(o)}" aria-pressed="${a.verdict === o}" ${locked ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>
  <div class="countbox"><label for="count" dir="ltr">${esc(spec.count.prompt)}</label>
    <input id="count" value="${esc(a.count ?? '')}" inputmode="numeric" ${locked ? 'readonly' : ''}>
    <span class="note">من ${rows.length}</span></div>`;
}

/* ---- feedback ---- */

function arabicNote(note, it) {
  if (note.kind === 'cell') return `الصف ${note.row + 1} في العمود ${note.column}: القيمة الصح مش اللي كتبتها.`;
  if (note.kind === 'verdict') return `التصنيف الصح ${it.built.spec.verdict.answer}.`;
  if (note.kind === 'count') return `العبارة صح في ${it.built.spec.count.answer} صفوف من ${2 ** it.built.spec.variables.length}.`;
  return note.text;
}

function feedback(it) {
  const fb = engine.feedback(it.id);
  const head = fb.ok ? (fb.typo ? 'صح، مع تصحيح إملائي' : 'إجابة صح') : !fb.attempted ? 'سيبتها فاضية' : 'الإجابة مش صح';
  const cls = fb.ok ? '' : fb.attempted ? 'bad' : 'empty';
  const correctText = typeof fb.correctAnswer === 'string' ? fb.correctAnswer : '';
  return `<div class="feedback ${cls}">
    <h4><span>${head} يا ${esc(S().name.split(/\s+/)[0])}</span><span class="frac">${fb.earned} / ${fb.max}</span></h4>
    ${!fb.ok ? `<div class="pairs">
      ${fb.attempted && fb.yourAnswer ? `<div><small>إجابتك</small><b dir="auto">${esc(fb.yourAnswer)}</b></div>` : ''}
      <div><small>الإجابة الصح</small><b dir="ltr">${esc(correctText)}</b></div>
    </div>` : fb.typo ? `<p class="note">حسبناها صح لفرق حرف واحد. الكتابة الصح: <b dir="ltr">${esc(fb.typo)}</b></p>` : ''}
    ${fb.reason ? `<p class="why">${arText(fb.reason)}</p>` : ''}
    ${fb.notes?.length ? `<p class="why">${esc(arabicNote(fb.notes[0], it))}</p>` : ''}
    <p class="explain">${arText(fb.explain)}</p>
    ${fb.canonicalNote ? `<p class="note" dir="ltr">${esc(fb.canonicalNote)}</p>` : ''}
    ${fb.breakdown ? `<div class="breakdown">${fb.breakdown.map((b) => `<span>${esc(b.label)} <span class="frac">${b.earned}/${b.max}</span></span>`).join('')}</div>` : ''}
    ${!fb.ok && fb.options.some((o) => !o.correct && o.note) ? `<details><summary>ليه باقي الاختيارات غلط؟</summary><div class="others">${fb.options.filter((o) => !o.correct && o.note).map((o) => `<p><b dir="ltr">${esc(o.text)}</b> — ${arText(o.note)}</p>`).join('')}</div></details>` : ''}
    ${fb.source ? `<p class="note">راجع: ${esc(fb.source)}</p>` : ''}
    ${fb.followUp ? `<button class="linkbtn" data-act="example">فهّمني بمثال</button>${exampleOpen === it.id ? example(fb) : ''}` : ''}
  </div>`;
}

function example(fb) {
  const f = fb.followUp;
  return `<div class="example">
    <p class="note">تدريب إضافي، مش داخل في الدرجة</p>
    <p>${arText(f.context)}</p>
    <p class="q" dir="ltr">${esc(f.question)}</p>
    <div class="opts">${f.options.map((o) => `<button data-act="pick" data-v="${esc(o)}" class="${examplePick ? (o === f.answer ? 'good' : o === examplePick ? 'bad' : '') : ''}" ${examplePick ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>
    ${examplePick ? `<p class="note">${examplePick === f.answer ? 'بالظبط.' : 'خلّينا نفكر فيها تاني.'} ${arText(f.note)}</p>` : ''}
  </div>`;
}

/* ---------------- result ---------------- */

function result() {
  page = 'result';
  const sc = engine.score();
  const rep = engine.report(filter);
  root.innerHTML = `
  <div class="desk">
    <div class="topbar">
      <div class="toolbar"><button data-act="home">← ورقة جديدة</button><button data-act="theme">${document.documentElement.dataset.mode === 'ink' ? 'ورق' : 'حبر'}</button></div>
      <div class="who">${esc(S().title)} · ${S().mode === 'exam' ? 'امتحان' : 'تدريب'} · ${time(S().time)}</div>
    </div>

    <section class="sheet" style="margin-top:22px">
      <div class="sheet-head"><span>النتيجة</span><span>${esc(S().name)}</span></div>
      <div class="marksheet">
        <div class="score-ring"><b class="frac">${sc.pct}%</b><small class="frac">${sc.earned} / ${sc.max}</small></div>
        <div>
          <div class="counts">
            <div>${sc.right}<span>صح</span></div>
            <div>${sc.wrong}<span>غلط أو ناقص</span></div>
            <div>${sc.blank}<span>فاضي</span></div>
            <div>${time(S().time)}<span>الوقت</span></div>
          </div>
          <div style="margin-top:16px">
            ${sc.sections.map((s) => `<div class="section-row"><span>${esc(s.label)}</span><div class="ruler"><i style="width:${s.max ? (100 * s.earned) / s.max : 0}%"></i></div><b class="frac">${s.earned} / ${s.max}</b></div>`).join('')}
          </div>
        </div>
      </div>
    </section>

    <section class="sheet">
      <div class="sheet-head"><span>مراجعة الإجابات</span><span>اضغط على أي سطر</span></div>
      <div class="filters">${rep.filters.filter((f) => f.count || f.key === 'all').map((f) => `<button data-act="filter" data-v="${f.key}" aria-pressed="${filter === f.key}">${{ all: 'الكل', wrong: 'الأخطاء', blank: 'الفاضي', ok: 'الصح', flag: 'المعلّم' }[f.key]} ${f.count}</button>`).join('')}</div>
      <div class="receipt">${rep.rows.map((r) => `<button class="line" data-act="review" data-v="${r.index}">
        <span class="n">${r.index + 1}</span>
        <span class="txt">${esc(String(r.preview).replace(/\[\[|\]\]/g, '').slice(0, 96))}</span>
        <span class="m frac ${r.earned === r.max ? 'good' : r.earned ? '' : 'bad'}">${r.earned} / ${r.max}</span>
      </button>`).join('')}</div>
      <div class="actions">
        ${sc.wrong ? `<button class="btn primary" data-act="retry" data-v="wrong">اتدرّب على الـ${sc.wrong} اللي غلطت فيهم</button>` : ''}
        ${sc.blank ? `<button class="btn" data-act="retry" data-v="blank">حلّ الـ${sc.blank} اللي فاتوا</button>` : ''}
        <button class="btn ghost" data-act="again">أعد المحاولة</button>
        <button class="btn ghost" data-act="print">اطبع</button>
      </div>
    </section>
  </div>`;
}

/* ---------------- flow ---------------- */

function render() {
  if (page === 'home') home();
  else if (page === 'test') test();
  else result();
}

function go(next) {
  page = next;
  render();
}

function startPaper(ids, title, mode, name) {
  engine.start({ ids, title, mode, name: name || 'طالب', source: draft.paper });
  showTranslation = false;
  exampleOpen = null;
  examplePick = null;
  go('test');
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act;
  const v = b.dataset.v;
  const it = S() ? now() : null;

  switch (act) {
    case 'start': {
      const paper = bank.papers.find((p) => p.id === draft.paper) ?? bank.papers[0];
      return startPaper(paper.items, paper.name, draft.mode, draft.name);
    }
    case 'resume':
      return go(S()?.done ? 'result' : 'test');
    case 'erase':
      engine.erase();
      return home();
    case 'mode':
      draft.mode = v;
      return home();
    case 'theme': {
      const next = document.documentElement.dataset.mode === 'ink' ? 'paper' : 'ink';
      document.documentElement.dataset.mode = next;
      try { localStorage.setItem('quiz.math.theme', next); } catch (err) {}
      return render();
    }
    case 'exit':
      engine.pause();
      return home();
    case 'answer':
      engine.setAnswer(it.id, Number(v));
      return test();
    case 'flag':
      engine.setFlag(it.id);
      return test();
    case 'translate':
      showTranslation = !showTranslation;
      return test();
    case 'cell': {
      const a = S().answers[it.id] ?? truthTable.empty(it);
      const i = Number(v);
      const cur = String(a.cells[i] ?? '').trim();
      a.cells[i] = cur === '' ? 'T' : cur === 'T' ? 'F' : '';
      engine.setAnswer(it.id, a);
      return test();
    }
    case 'verdict': {
      const a = S().answers[it.id] ?? truthTable.empty(it);
      a.verdict = a.verdict === v ? '' : v;
      engine.setAnswer(it.id, a);
      return test();
    }
    case 'check':
      if (engine.check(it.id)) return test();
      return;
    case 'next':
      if (S().pos < S().ids.length - 1) {
        S().pos += 1;
        engine.save();
        showTranslation = false;
        exampleOpen = null;
        examplePick = null;
        return test();
      }
      return;
    case 'prev':
      if (S().pos > 0) {
        S().pos -= 1;
        engine.save();
        showTranslation = false;
        exampleOpen = null;
        examplePick = null;
        return test();
      }
      return;
    case 'goto':
      S().pos = Number(v);
      engine.save();
      showTranslation = false;
      exampleOpen = null;
      examplePick = null;
      return test();
    case 'submit':
      if (!S().done) {
        const blank = S().ids.filter((id) => !engine.hasAnswer(engine.item(id), S().answers[id])).length;
        if (blank && !confirmDialog) {
          confirmDialog = 'open';
          return askSubmit(blank);
        }
      }
      engine.submit();
      filter = 'all';
      return go('result');
    case 'confirmSubmit':
      confirmDialog = null;
      $('ask')?.close();
      engine.submit();
      filter = 'all';
      return go('result');
    case 'closeAsk':
      confirmDialog = null;
      $('ask')?.close();
      return;
    case 'example':
      exampleOpen = it.id;
      examplePick = null;
      return test();
    case 'pick':
      examplePick = v;
      return test();
    case 'filter':
      filter = v;
      return result();
    case 'review':
      S().pos = Number(v);
      engine.save();
      showTranslation = false;
      exampleOpen = null;
      examplePick = null;
      return go('test');
    case 'retry': {
      const ids = engine.retryIds(v);
      return startPaper(ids, v === 'wrong' ? 'تدريب على الأخطاء' : 'تدريب على اللي فات', 'train', S().name);
    }
    case 'again':
      return startPaper([...S().ids], S().title, S().mode, S().name);
    case 'print':
      return window.print();
    case 'home':
      return home();
  }
});

function askSubmit(blank) {
  const dialog = document.createElement('dialog');
  dialog.id = 'ask';
  dialog.innerHTML = `<div class="inner">
    <h3>جاهز تسلّم؟</h3>
    <p>فيه ${blank} سؤال من غير إجابة. بعد التسليم مش هتقدر تغيّر إجاباتك، بس هتشوف الشرح كامل.</p>
    <div class="row"><button class="btn ghost" data-act="closeAsk">ارجع</button><button class="btn mark" data-act="confirmSubmit">سلّم</button></div>
  </div>`;
  document.body.append(dialog);
  dialog.showModal();
}

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'name') draft.name = t.value;
  if (page !== 'test' || !S()) return;
  const it = now();
  if (t.id === 'typed') engine.setAnswer(it.id, t.value);
  if (t.id === 'count') {
    const a = S().answers[it.id] ?? truthTable.empty(it);
    a.count = t.value;
    engine.setAnswer(it.id, a);
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'paper') draft.paper = e.target.value;
});

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) {
    if (e.key === 'Enter' && e.target.id === 'typed' && page === 'test' && S().mode === 'train') {
      if (engine.check(now().id)) test();
    }
    return;
  }
  if (page !== 'test' || !S()) return;
  const it = now();
  if (it.options && !engine.isLocked(it.id) && /^[1-6]$/.test(e.key)) {
    const i = Number(e.key) - 1;
    if (i < it.options.length) {
      engine.setAnswer(it.id, i);
      test();
    }
  }
  if (e.key === 'ArrowLeft' && S().pos < S().ids.length - 1) { S().pos += 1; engine.save(); test(); }
  if (e.key === 'ArrowRight' && S().pos > 0) { S().pos -= 1; engine.save(); test(); }
});

document.addEventListener('visibilitychange', () => (document.hidden ? engine.pause() : engine.resume()));
window.addEventListener('pagehide', () => engine.pause());
window.addEventListener('pageshow', () => engine.resume());
setInterval(() => {
  const c = $('clock');
  if (c) c.textContent = time(engine.elapsed());
}, 1000);

try {
  document.documentElement.dataset.mode = localStorage.getItem('quiz.math.theme') || 'paper';
} catch (e) {
  document.documentElement.dataset.mode = 'paper';
}
engine.restore();
home();
