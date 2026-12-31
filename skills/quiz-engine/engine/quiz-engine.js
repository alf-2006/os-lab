/*
 * quiz-engine.js — a UI-free quiz engine.
 *
 * Behaviour parity target: the engine inside alf-2006/os-lab/index.html
 * (saved state version 6), generalised so it can serve any subject.
 *
 * The engine owns: question types, grading, partial credit, scoring,
 * exam/training modes, per-question review, saved progress.
 * It never touches the DOM. The app owns every pixel.
 *
 * Modules: this file + plugins (one per interactive-problem shape).
 */

export const ENGINE_VERSION = 1;

/* ------------------------------------------------------------------ */
/* text + number utilities                                             */
/* ------------------------------------------------------------------ */

/** Normalise Arabic-Indic and Persian digits, decimal separators, bidi marks. */
export function digits(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[\u066b\u066c,]/g, '.')
    .replace(/\u2212/g, '-')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '');
}

/**
 * Parse a number the way a student types it: "2.5", "5/2", "٣", "40%".
 * Returns null when the text is not a single number or fraction.
 */
export function numeric(value, { percent = false } = {}) {
  let s = digits(value).trim().replace(/\s*\/\s*/g, '/');
  if (percent) s = s.replace(/[\u066a%]$/, '').trim();
  const parts = s.split('/');
  if (
    parts.length > 2 ||
    parts.some((n) => !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(n)) ||
    Number(parts[1]) === 0
  ) {
    return null;
  }
  const f = Number(parts[0]) / (parts.length === 2 ? Number(parts[1]) : 1);
  return Number.isFinite(f) ? f : null;
}

export const near = (a, b, tol = 0.005000001) => a !== null && Math.abs(a - b) <= tol;

export const round = (n, places = 1) => {
  const f = 10 ** places;
  return Math.round((n + Number.EPSILON) * f) / f;
};

export const fmt = (n) => String(round(n, 2));

/** Lowercase, strip punctuation and articles, keep letters and digits. */
export function words(x) {
  return digits(x)
    .toLowerCase()
    .replace(/[\u2019']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(?:(?:the answer is|it is|it s|a|an|the)\s+)+/, '');
}

export const norm = (x) => words(x).replace(/ /g, '');

/** True when two normalised words differ by at most one edit (or a swap). */
export function oneEdit(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) [a, b] = [b, a];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

export function cleanName(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50);
}

/* ------------------------------------------------------------------ */
/* per-type contracts                                                  */
/* ------------------------------------------------------------------ */

export const CHOICE_TYPES = ['mc', 'tf', 'pair'];
export const TEXT_TYPES = ['fill', 'fix', 'term'];
export const NUM_TYPES = ['num'];
export const BUILT_TYPES = ['built'];

export const isChoice = (item) => CHOICE_TYPES.includes(item.type);
export const isText = (item) => TEXT_TYPES.includes(item.type);
export const isNum = (item) => NUM_TYPES.includes(item.type);
export const isBuilt = (item) => BUILT_TYPES.includes(item.type);

/** Accepted strings for a text item: the answer list plus whole-sentence forms. */
export function acceptedForms(item) {
  const list = [...(item.accept ?? [])];
  if (['fill', 'fix'].includes(item.type)) {
    for (const w of item.accept ?? []) {
      list.push(item.prompt.replace(/\[\[.*?\]\]|___+/, () => w));
    }
  }
  return [...new Set(list.map(norm).filter(Boolean))];
}

/** Vocabulary used to keep typo tolerance from accepting a different real word. */
export function buildVocab(bank) {
  const vocab = new Set();
  for (const item of Object.values(bank)) {
    for (const v of item.accept ?? []) vocab.add(norm(v));
    for (const k of Object.keys(item.traps ?? {})) vocab.add(norm(k));
    for (const o of item.options ?? []) vocab.add(norm(o));
  }
  return vocab;
}

/**
 * Grade a free-text answer.
 * Order matters: exact forms, then declared traps, then a one-edit typo,
 * then structural hints that explain what went wrong.
 */
export function gradeText(item, answer, { vocab = new Set(), strings = {} } = {}) {
  const s = norm(answer);
  const valid = acceptedForms(item);
  if (valid.includes(s)) return { ok: true };

  const trap = Object.entries(item.traps ?? {}).find(([k]) => norm(k) === s);
  if (trap) return { ok: false, reason: trap[1] };

  const latin = /^[a-z]+$/.test(s);
  const looksLikeRealWord =
    s.length >= 6 &&
    latin &&
    !vocab.has(s) &&
    !/^((?:no|non|not|un|in|a)(?:volatile|interrupt|preemptive|symmetric|synchronous|active|direct|ready|valid|user|process|asymmetric|kernel|processor))/.test(
      s,
    );
  if (looksLikeRealWord) {
    const nearWord = (item.accept ?? []).find((v) => {
      const n = norm(v);
      return n.length >= 6 && oneEdit(s, n) && n[0] === s[0];
    });
    if (nearWord) return { ok: true, typo: nearWord };
  }

  if (/[\u0621-\u064a]/.test(answer) && item.answerLanguage !== 'ar') {
    return { ok: false, reason: strings.wrongLanguage };
  }
  if (item.type === 'fix') {
    const marked = norm(item.prompt.match(/\[\[(.+?)\]\]/)?.[1] ?? '');
    if (marked && marked === s) return { ok: false, reason: strings.sameAsQuestion };
  }
  if (valid.some((n) => n.length > 3 && n.includes(s) && s.length >= 3)) {
    return { ok: false, reason: strings.incomplete };
  }
  if (valid.some((n) => n.length > 2 && s.includes(n))) {
    return { ok: false, reason: strings.extra };
  }
  return { ok: false };
}

/* ------------------------------------------------------------------ */
/* engine                                                              */
/* ------------------------------------------------------------------ */

const DEFAULT_STRINGS = {
  wrongLanguage: 'Write the term in the language the question uses.',
  sameAsQuestion: 'You wrote the same words the question already gives. Give the replacement.',
  incomplete: 'Close, but a part that changes the meaning is missing. Compare the whole term.',
  extra: 'Your answer contains part of the right answer, but not the exact term asked for.',
  expectNumber: 'Write a number or a fraction such as 5/2, with no units.',
};

const STORAGE_KEY_SUFFIX = '';

export function memoryStorage() {
  const map = new Map();
  return {
    available: true,
    get: (k) => map.get(k) ?? null,
    set: (k, v) => map.set(k, v),
    remove: (k) => map.delete(k),
  };
}

export function localStorageAdapter(key) {
  try {
    const probe = '__quiz_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
  } catch (e) {
    return { ...memoryStorage(), available: false, key };
  }
  return {
    available: true,
    get: (k) => {
      try { return localStorage.getItem(k); } catch (e) { return null; }
    },
    set: (k, v) => {
      try { localStorage.setItem(k, v); } catch (e) { /* quota or private mode */ }
    },
    remove: (k) => {
      try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
    },
  };
}

/**
 * @param {object} opts
 * @param {Object<string,object>} opts.bank      id -> item
 * @param {object} [opts.config]                 key, version, strings, tolerance
 * @param {Object<string,object>} [opts.plugins] built-problem plugins, keyed by name
 * @param {object} [opts.storage]                get/set/remove adapter
 */
export function createEngine({ bank, config = {}, plugins = {}, storage } = {}) {
  const cfg = {
    key: 'quiz.v1',
    version: ENGINE_VERSION,
    tolerance: 0.005000001,
    strings: { ...DEFAULT_STRINGS, ...(config.strings ?? {}) },
    ...config,
  };
  cfg.strings = { ...DEFAULT_STRINGS, ...(config.strings ?? {}) };

  const store = storage ?? localStorageAdapter(cfg.key);
  const vocab = buildVocab(bank);
  const clock = { anchor: 0, now: () => Date.now() };

  let state = null;
  let view = [];

  const item = (id) => bank[id];
  const marksOf = (it) => Number(it.marks ?? 1);

  /* ---------------- answers ---------------- */

  function emptyBuilt(it) {
    const plugin = plugins[it.built?.plugin];
    return plugin?.empty ? plugin.empty(it) : {};
  }

  function hasAnswer(it, value) {
    if (isBuilt(it)) {
      const plugin = plugins[it.built?.plugin];
      return !!plugin && !!value && plugin.has(it, value);
    }
    if (isChoice(it)) return Number.isInteger(value);
    if (isNum(it)) return numeric(value, { percent: !!it.percent }) !== null;
    return value !== null && value !== undefined && String(value).trim() !== '';
  }

  function isComplete(it, value) {
    if (!hasAnswer(it, value)) return false;
    if (isBuilt(it)) {
      const plugin = plugins[it.built?.plugin];
      return !!plugin && plugin.complete(it, value);
    }
    return true;
  }

  /* ---------------- grading ---------------- */

  function grade(it, value) {
    const attempted = hasAnswer(it, value);
    const max = marksOf(it);

    if (isBuilt(it)) {
      const plugin = plugins[it.built?.plugin];
      const res = plugin.grade(it, value ?? emptyBuilt(it), { tolerance: cfg.tolerance });
      const earned = attempted ? round(Math.min(max, Math.max(0, res.earned)), 1) : 0;
      return { ...res, attempted, ok: earned === max, earned, max };
    }

    if (isChoice(it)) {
      const ok = attempted && value === it.answer;
      return {
        attempted,
        ok,
        earned: ok ? max : 0,
        max,
        reason: !ok && attempted ? it.optionNotes?.[value] : '',
      };
    }

    if (isNum(it)) {
      const n = numeric(value, { percent: !!it.percent });
      const ok = near(n, Number(it.answer), cfg.tolerance);
      return {
        attempted,
        ok,
        earned: ok ? max : 0,
        max,
        reason: ok
          ? ''
          : n === null
            ? cfg.strings.expectNumber
            : it.traps?.[fmt(n)] ?? '',
      };
    }

    const res = attempted ? gradeText(it, value, { vocab, strings: cfg.strings }) : { ok: false };
    return {
      attempted,
      ok: !!res.ok,
      earned: res.ok ? max : 0,
      max,
      typo: res.typo,
      reason: res.reason ?? '',
    };
  }

  function canonical(it) {
    if (isBuilt(it)) {
      const plugin = plugins[it.built?.plugin];
      return plugin.canonical ? plugin.canonical(it) : null;
    }
    if (isChoice(it)) return it.options?.[it.answer] ?? '';
    if (isNum(it)) return `${fmt(Number(it.answer))}${it.unit ?? ''}`;
    return it.accept?.[0] ?? '';
  }

  function answerLabel(it, value) {
    if (!hasAnswer(it, value)) return '';
    if (isChoice(it)) return it.options?.[value] ?? '';
    if (isBuilt(it)) {
      const plugin = plugins[it.built?.plugin];
      return plugin.label ? plugin.label(it, value) : '';
    }
    return String(value).trim();
  }

  /* ---------------- state ---------------- */

  function save() {
    if (!state) return;
    store.set(cfg.key, JSON.stringify({ ...state, time: elapsed(), version: cfg.version }));
  }

  function restore() {
    const raw = store.get(cfg.key);
    if (!raw) return null;
    let s;
    try { s = JSON.parse(raw); } catch (e) { return null; }
    const valid =
      s &&
      s.version === cfg.version &&
      Array.isArray(s.ids) &&
      s.ids.length > 0 &&
      s.ids.every((id) => Object.prototype.hasOwnProperty.call(bank, id)) &&
      Number.isInteger(s.pos) && s.pos >= 0 && s.pos < s.ids.length &&
      s.answers && s.flags && s.checked &&
      ['exam', 'train'].includes(s.mode) &&
      typeof s.name === 'string' && s.name.length > 0;
    if (!valid) return null;
    state = s;
    state.time = Number(s.time) || 0;
    clock.anchor = 0;
    return state;
  }

  function elapsed() {
    if (!state) return 0;
    return state.time + (clock.anchor ? Math.max(0, Math.floor((clock.now() - clock.anchor) / 1000)) : 0);
  }

  function pause() {
    if (clock.anchor && state) {
      state.time = elapsed();
      clock.anchor = 0;
      save();
    }
  }

  function resume() {
    if (!clock.anchor && state && !state.done) clock.anchor = clock.now();
  }

  function start({ ids, title, mode = 'exam', name, source = '' }) {
    const clean = ids.filter((id) => Object.prototype.hasOwnProperty.call(bank, id));
    if (!clean.length) throw new Error('start(): no valid item ids');
    state = {
      version: cfg.version,
      ids: clean,
      title: title ?? '',
      mode,
      name: cleanName(name),
      source,
      checked: {},
      answers: {},
      flags: {},
      time: 0,
      pos: 0,
      done: false,
    };
    clock.anchor = 0;
    save();
    resume();
    return state;
  }

  function setAnswer(id, value) {
    if (!state || isLocked(id)) return false;
    state.answers[id] = value;
    save();
    return true;
  }

  function setFlag(id, on) {
    if (!state) return;
    state.flags[id] = on === undefined ? !state.flags[id] : !!on;
    save();
  }

  const isLocked = (id) => !!state && (state.done || !!state.checked[id]);

  /** Training mode: lock one answer and show its feedback. */
  function check(id) {
    if (!state || isLocked(id)) return false;
    const it = item(id);
    if (!hasAnswer(it, state.answers[id])) return false;
    state.checked[id] = true;
    save();
    return true;
  }

  function submit() {
    if (!state) return false;
    pause();
    state.done = true;
    save();
    return true;
  }

  function score() {
    if (!state) return null;
    const rows = state.ids.map((id) => grade(item(id), state.answers[id]));
    const earned = round(rows.reduce((a, r) => a + r.earned, 0), 1);
    const max = rows.reduce((a, r) => a + r.max, 0);
    const right = rows.filter((r) => r.ok).length;
    const wrong = rows.filter((r) => !r.ok && r.attempted).length;
    const blank = rows.length - right - wrong;

    const sections = [];
    state.ids.forEach((id, i) => {
      const it = item(id);
      const key = it.section ?? it.type;
      let s = sections.find((x) => x.key === key);
      if (!s) {
        s = { key, label: it.sectionLabel ?? key, earned: 0, max: 0, count: 0 };
        sections.push(s);
      }
      s.earned = round(s.earned + rows[i].earned, 1);
      s.max += rows[i].max;
      s.count += 1;
    });

    return {
      earned,
      max,
      pct: max ? round((100 * earned) / max, 1) : 0,
      right,
      wrong,
      blank,
      rows,
      sections,
    };
  }

  function status(id) {
    const it = item(id);
    if (isLocked(id)) {
      const g = grade(it, state.answers[id]);
      return g.ok ? 'correct' : g.attempted ? 'wrong' : 'blank';
    }
    const v = state.answers[id];
    return isComplete(it, v) ? 'done' : hasAnswer(it, v) ? 'partial' : 'blank';
  }

  function feedback(id) {
    const it = item(id);
    const value = state.answers[id];
    const g = grade(it, value);
    const correct = canonical(it);
    return {
      id,
      type: it.type,
      ok: g.ok,
      attempted: g.attempted,
      earned: g.earned,
      max: g.max,
      breakdown: g.breakdown ?? null,
      notes: g.notes ?? null,
      reason: g.reason ?? '',
      typo: g.typo ?? '',
      yourAnswer: answerLabel(it, value),
      correctAnswer: correct,
      explain: it.explain ?? '',
      canonicalNote: it.canonicalNote ?? '',
      options: (it.options ?? []).map((text, i) => ({
        text,
        correct: i === it.answer,
        note: it.optionNotes?.[i] ?? '',
      })),
      followUp: it.followUp ?? null,
      source: it.source ?? '',
      item: it,
      value,
    };
  }

  function report(filter = 'all') {
    const sc = score();
    const rows = state.ids.map((id, i) => {
      const it = item(id);
      const g = sc.rows[i];
      const key =
        filter === 'all' ||
        (filter === 'wrong' && !g.ok && g.attempted) ||
        (filter === 'blank' && !g.attempted) ||
        (filter === 'ok' && g.ok) ||
        (filter === 'flag' && state.flags[id]);
      return key ? { index: i, id, status: status(id), earned: g.earned, max: g.max, preview: it.preview ?? it.prompt } : null;
    }).filter(Boolean);
    const filters = [
      { key: 'all', count: state.ids.length },
      { key: 'wrong', count: sc.wrong },
      { key: 'blank', count: sc.blank },
      { key: 'ok', count: sc.right },
      { key: 'flag', count: state.ids.filter((id) => state.flags[id]).length },
    ];
    return { filters, rows };
  }

  function retryIds(which) {
    const sc = score();
    return state.ids.filter((id, i) => {
      const g = sc.rows[i];
      if (which === 'wrong') return !g.ok && g.attempted;
      if (which === 'blank') return !g.attempted;
      return false;
    });
  }

  function erase() {
    state = null;
    clock.anchor = 0;
    store.remove(cfg.key);
  }

  return {
    config: cfg,
    storage: store,
    get state() { return state; },
    get items() { return bank; },
    get saved() { return !!state; },
    get storageAvailable() { return store.available !== false; },
    plugins,
    item,
    marksOf,
    hasAnswer,
    isComplete,
    isLocked,
    grade,
    canonical,
    answerLabel,
    emptyBuilt,
    start,
    restore,
    setAnswer,
    setFlag,
    check,
    submit,
    score,
    status,
    feedback,
    report,
    retryIds,
    erase,
    elapsed,
    pause,
    resume,
    save,
    setView(ids) { view = ids; return view; },
    get view() { return view; },
  };
}
