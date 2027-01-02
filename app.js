/* ============================================================
   SWOLESAMMY — app logic (spec v2)
   Offline-first, single-user, data saved on this device.
   Psychology rules: process praise only · streaks never "break"
   (fresh starts, grace) · something always counts · kind copy only.
   ============================================================ */

const STORE_KEY = 'sammy-training-v1';

/* ---------- state ---------- */
const defaultState = () => ({
  v: 3,
  name: 'Sammy',
  theme: 'dark',            // app is dark-only; kept for old saved states
  periods: [],              // [{start, end|null}] sorted by start
  logs: {},                 // dateISO -> log
  pregnant: false,          // pauses all programming with a warm handover
  onBreak: false,           // stepped away on purpose (travel/sick/life) — calm landing, no nudges
  easeBackUntil: null,      // ISO date; while active, gentler effort + no PR/volume-bump nudges
  welcomeBackShownFor: null,// last-logged date the welcome-back card has already shown for → don't re-show every day
  appOpenDates: [],         // silent 'app opened' log (deduped ISO dates) — decouples worth from performance
  onboarded: false,         // first-session welcome shown
  unavailable: {},          // exercise name -> true (gym doesn't have it → auto-swap)
  suppsOff: {},             // supplement key -> true (switched off in Settings)
  periodTab: { len: 10, perDay: 1, start: null }, // period-inducing course: len days (0 = every day), doses/day, ISO start
  careStart: '2026-07-06',  // start of the gentle-easing window
  customMessages: [],        // Muneer's own love notes, mixed into the rotation
  prompts: {},              // evolution prompt id -> {done:true} | {snooze:iso}
  phase1: false,            // volume bump accepted
  lastDeload: null,
  deloadUntil: null,
  gentleLast: 'B',          // so the first gentle pick is A
  birthday: '10-13',        // MM-DD — drives festive mode (hero countdown, special content pool, confetti)
  returnModeExpandedOn: null, // ISO date "show full day" was tapped during Return Mode; keeps full UI for that day
});

let state = load();
let viewDate = todayISO();
let activeTab = 'today';
let calCursor = monthKey(todayISO());
let chartExercise = null;
let currentQuote = null;
const openDone = new Set(); // finished exercises reopened on screen (view only, never saved)
let justDone = null;        // the exercise just finished: stays open a beat so the last tick lands

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const s = Object.assign(defaultState(), p);
      if (p.cycleStartDate && (!p.periods || !p.periods.length)) s.periods = [{ start: p.cycleStartDate, end: null }];
      delete s.cycleStartDate; delete s.quoteCache;
      s.birthday = defaultState().birthday; // lives in code only — ignore any value saved by the old Settings field
      s.periods = (s.periods || []).filter(x => x && x.start).sort((a, b) => a.start < b.start ? -1 : 1);
      s.v = 3;
      return s;
    }
  } catch (e) {
    // unreadable save: park the raw text under its own key so the next save can't erase it
    try { localStorage.setItem(STORE_KEY + '-unreadable-' + Date.now(), localStorage.getItem(STORE_KEY)); } catch (_) { /* nothing more to do */ }
  }
  return defaultState();
}
let saveWarned = false;
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) {
    if (!saveWarned) { saveWarned = true; alert('Your phone is out of space, so new changes can\'t be saved right now. Free up a little room, then Export backup in Settings. 💛'); }
  }
}

/* ---------- date helpers ---------- */
function toISO(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function fromISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function todayISO() { return toISO(new Date()); }
function addDays(iso, n) { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
function daysBetween(a, b) { return Math.round((fromISO(b) - fromISO(a)) / 86400000); }
function weekdayOf(iso) { return fromISO(iso).getDay(); }
function monthKey(iso) { return iso.slice(0, 7); }
function mondayOf(iso) { return addDays(iso, -((weekdayOf(iso) + 6) % 7)); }
function prettyDate(iso) { return fromISO(iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }); }
function shortDate(iso) { return fromISO(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); }
function shortDateW(iso) { return fromISO(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); }
function monthName(iso) { return fromISO(iso + (iso.length === 7 ? '-01' : '')).toLocaleDateString(undefined, { month: 'long' }); }

/* ---------- cycle math (period-log anchored — never calendar-rotated) ---------- */
function lastPeriod() { return state.periods.length ? state.periods[state.periods.length - 1] : null; }
function periodIsOpen() {
  const p = lastPeriod();
  return !!(p && !p.end && daysBetween(p.start, todayISO()) <= 9);
}
function startOnOrBefore(iso) {
  let s = null;
  for (const p of state.periods) { if (p.start <= iso) s = p.start; else break; }
  return s;
}
function cycleInfo(iso) {
  const s = startOnOrBefore(iso);
  if (!s) return null;
  const day = daysBetween(s, iso) + 1;
  let week = Math.ceil(day / 7);
  // long cycle: after week 4 default back to normal programming (spec §4)
  let held = false;
  if (week > 4) { week = day > 35 ? 2 : 4; held = day > 35; }
  return { day, week, start: s, held };
}
function avgCycleLen() {
  const starts = state.periods.map(p => p.start);
  if (starts.length < 2) return 28;
  const diffs = [];
  for (let i = 1; i < starts.length; i++) diffs.push(daysBetween(starts[i - 1], starts[i]));
  const recent = diffs.slice(-6).filter(d => d >= 15 && d <= 90);
  if (!recent.length) return 28;
  return Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
}
function avgPeriodLen() {
  const lens = state.periods.filter(p => p.end).map(p => daysBetween(p.start, p.end) + 1).filter(l => l >= 1 && l <= 12);
  if (!lens.length) return 5;
  return Math.round(lens.reduce((a, b) => a + b, 0) / lens.length);
}
function predictedNextStart() {
  const p = lastPeriod();
  return p ? addDays(p.start, avgCycleLen()) : null;
}
function periodEndFor(p, isLast) {
  if (p.end) return p.end;
  if (isLast && periodIsOpen()) return todayISO();
  return addDays(p.start, avgPeriodLen() - 1);
}
function inPeriod(iso) {
  for (let i = 0; i < state.periods.length; i++) {
    const p = state.periods[i];
    if (iso >= p.start && iso <= periodEndFor(p, i === state.periods.length - 1)) return true;
  }
  return false;
}
function isPeriodStart(iso) { return state.periods.some(p => p.start === iso); }

/* ---------- names & schemes ---------- */
const normName = n => ALIASES[n] || n;
function parseScheme(s) {
  // '3×8–10' → {sets:3, low:8, top:10}; time/breath/distance schemes return top:null
  const m = String(s).match(/(\d+)\s*×\s*(\d+)(?:\s*[–-]\s*(\d+))?/);
  if (!m) return { sets: 1, low: null, top: null };
  const timed = /sec|min|breath|\bm\b/i.test(s);
  return { sets: +m[1], low: +m[2], top: timed ? null : +(m[3] || m[2]) };
}
function bumpSets(s) { return String(s).replace(/^(\d+)/, n => Math.min(3, +n + 1)); } // 3 sets is the ceiling for every move
function dropSet(s) { return String(s).replace(/^(\d+)/, n => Math.max(1, +n - 1)); }
function capSets(s, max) { return String(s).replace(/^(\d+)/, n => Math.min(+n, max)); } // a swap never adds sets

/* ---------- plan resolution ----------
   Sequence-based scheduling (spec §5): serve the next day in the
   D1→2→3→4 rotation based on the last completed session before `iso`.
   Never weekday-locked, nothing is ever "missed". */
function lastCompletedSession(beforeISO) {
  const dates = Object.keys(state.logs).filter(d => d < beforeISO).sort().reverse();
  for (const d of dates) {
    const l = state.logs[d];
    if (typeof l.day === 'number' && (l.completed || (l.ex && l.ex.some(anySetDone)))) return { day: l.day, date: d };
  }
  return null;
}
function lastSessionDay(beforeISO, days) {
  const dates = Object.keys(state.logs).filter(d => d < beforeISO).sort().reverse();
  for (const d of dates) {
    const l = state.logs[d];
    if (days.includes(l.day) && (l.completed || (l.ex && l.ex.some(anySetDone)))) return l.day;
  }
  return null;
}
// Lower days alternate D1 ⇄ D3 and upper days D2 ⇄ D4, interleaved — the same
// D1→2→3→4 rotation, but a lower day held back for the evening is never lost.
function scheduledDay(iso) {
  const last = lastCompletedSession(iso);
  if (!last) return 1;
  const nextLower = lastSessionDay(iso, [1, 3]) === 1 ? 3 : 1;
  const nextUpper = lastSessionDay(iso, [2, 4]) === 2 ? 4 : 2;
  let next = (last.day === 1 || last.day === 3) ? nextUpper : nextLower;
  // After the evening tablet, the lower-body days (RDL, split squats, heaviest
  // thrust) wait for daytime — unless legs haven't come up in LEG_DAY_GAP days.
  if (next === nextLower && afterEveningTablet(iso) && legDayWithin(iso, LEG_DAY_GAP)) next = nextUpper;
  return next;
}
function legDayWithin(iso, days) {
  const since = addDays(iso, -days);
  return Object.keys(state.logs).some(d => d < iso && d > since && (state.logs[d].day === 1 || state.logs[d].day === 3) && isSession(state.logs[d]));
}
const DAY_TYPE_LABEL = {
  rest: 'Rest · Recovery', 'cycle-rest': 'Cycle rest 🌙', walk: 'Gentle walk',
  stretch: 'Cramp-Relief Stretch', 'gentle-A': 'Gentle Session A', 'gentle-B': 'Gentle Session B',
};
function dayLabel(day) { return typeof day === 'number' ? `Day ${day} · ${DAY_TITLES[day]}` : (DAY_TYPE_LABEL[day] || 'Rest'); }

function planFor(week, day, opts) {
  opts = opts || {};
  if (day === 'rest' || day === 'cycle-rest' || day === 'walk' || day === 'stretch') return { type: day };
  if (day === 'gentle-A' || day === 'gentle-B') {
    const g = GENTLE[day.slice(-1)];
    return { type: 'gentle', title: g.title, cardio: g.cardio, ex: g.ex.map(e => ({ ...e, scheme: e.scheme })) };
  }
  const block = DAYS[day];
  let ex = block.ex.map(e => ({ ...e, scheme: resolveScheme(e.scheme, week) }));
  // auto-swap machines the gym doesn't have (Settings → My gym)
  // Skip any alt already in today's session — a duplicate name breaks per-name logging.
  const used = new Set(block.ex.map(x => x.name));
  ex = ex.map(e => {
    if (state.unavailable[e.name] && e.alts && e.alts.length) {
      const a = e.alts.find(al => !used.has(al.name)) || e.alts[0];
      used.add(a.name);
      return { name: a.name, scheme: capSets(a.scheme, parseSetCount(e.scheme)), rest: e.rest, cues: e.cues, note: a.note, tag: e.tag, swappedFrom: e.name };
    }
    return e;
  });
  if (state.phase1 && week !== 1) {
    ex = ex.map((e, i) => i < 2 ? { ...e, scheme: bumpSets(e.scheme) } : e);
    if (day === 4) {
      const at = ex.findIndex(e => e.name === 'Face Pull');
      PHASE1_EXTRA_D4.forEach((extra, k) => {
        if (!ex.some(e => e.name === extra.name)) ex.splice(at === -1 ? ex.length : at + k, 0, { ...extra });
      });
    }
  }
  if (opts.express && EXPRESS[day]) ex = ex.filter(e => EXPRESS[day].includes(e.swappedFrom || e.name));
  if (opts.lighter) ex = ex.map(e => ({ ...e, scheme: dropSet(e.scheme) }));
  return {
    type: 'workout', day, express: !!(opts.express && EXPRESS[day]),
    title: DAY_TITLES[day], hero: DAY_HERO[day], tagline: DAY_TAGLINES[day],
    warmup: block.warmup, burnout: day === 3 && (week === 2 || week === 3) && !opts.express ? block.burnout : null,
    cardio: week === 1 ? (opts.express ? 'Gentle walk · 8 min 🌙' : 'Gentle walk · 15 min 🌙') : opts.express ? EXPRESS_CARDIO : opts.evening ? EVENING_CARDIO : block.cardio,
    ex,
  };
}
function exMeta(day, name) {
  let list = null;
  if (day === 'gentle-A' || day === 'gentle-B') list = GENTLE[day.slice(-1)].ex;
  else if (DAYS[day]) list = DAYS[day].ex.concat(PHASE1_EXTRA_D4);
  if (!list) return null;
  return list.find(e => e.name === name) || null;
}
// Genuine machines a gym might not have → a "My gym" Yes/No toggle that
// auto-swaps to a free-weight / at-home alternative (alts[0]) everywhere.
// (Every exercise has swap alts now; this keeps the Settings list sensible.)
const GYM_MACHINES = new Set([
  'Hip Thrust Machine', 'Hip Abduction Machine', 'Hip Adduction Machine',
  'Leg Press', 'Leg Extension', 'Reverse Pec Deck', 'Machine Chest Press',
]);
function swappableExercises() {
  const seen = {}, out = [];
  // machines, plus anything swapped "for good" (so it can always be undone here)
  [1, 2, 3, 4].forEach(d => DAYS[d].ex.forEach(e => { if ((GYM_MACHINES.has(e.name) || state.unavailable[e.name]) && e.alts && e.alts.length && !seen[e.name]) { seen[e.name] = 1; out.push(e); } }));
  return out;
}
// Swap-tag tooltips (💗 equivalent / 🔄 variation / ⚠️ caution — spec §10)
function tagTitle(tag, note) {
  const m = { '💗': 'Same muscle — a true like-for-like swap.', '🔄': 'Trains it a little differently — great for variety.', '⚠️': 'Only with good, careful form.' };
  return ((m[tag] ? m[tag] + ' ' : '') + (note || '')).trim();
}

/* ---------- logs ----------
   Per-set logging: each exercise holds a `sets` array (the source of truth).
   e.weight/e.reps/e.done are kept as derived mirrors (heaviest set + all-done)
   so every analytic that reads raw logs keeps working unchanged. */
function parseSetCount(scheme) { const m = String(scheme).match(/^(\d+)/); return m ? Math.max(1, +m[1]) : 1; }
function freshExFromPlan(pe) {
  const n = parseSetCount(pe.scheme);
  return { name: pe.name, scheme: pe.scheme, sets: Array.from({ length: n }, () => ({ w: '', r: '', done: false })), done: false, weight: '', reps: '' };
}
function syncEx(e) {
  const sets = e.sets || [];
  e.done = sets.length > 0 && sets.every(s => s.done);
  let topW = null, topR = '', anyR = '';
  sets.forEach(s => {
    if (s.r !== '') anyR = s.r;
    const w = parseFloat(s.w);
    if (!isNaN(w) && (topW === null || w > topW)) { topW = w; topR = s.r; }
  });
  if (topW !== null) { e.weight = String(topW); e.reps = topR || anyR; }
  else { e.weight = ''; e.reps = anyR; }
}
function anySetDone(e) { return !!(e && (e.done || (Array.isArray(e.sets) && e.sets.some(s => s.done)))); }
function blankLog(iso, dayOverride, expressOverride) {
  const info = cycleInfo(iso);
  const week = info ? info.week : 2;
  const day = dayOverride !== undefined ? dayOverride : scheduledDay(iso);
  const express = expressOverride !== undefined ? expressOverride : lunchExpress(iso);
  const plan = planFor(week, day, { express });
  return {
    week, day, express,
    completed: false, notes: '', mood: null,
    symptoms: [], habits: [], supps: [], suppTimes: {},
    posture: POSTURE_RESET.items.map(() => false),
    hips: HIP_ROUTINE.items.map(() => false),
    stretch: CRAMP_RELIEF.items.map(() => false),
    squat: SQUAT_RESET.items.map(() => false),
    wind: WIND_DOWN.items.map(() => false),
    ramp: {}, swaps: {}, lighter: false, chosen: false,
    cardioDone: false, cardioSkipped: false, cardioBonus: false, cardioLog: {}, morningLight: false, offerDismissed: false,
    headache: null,
    ex: plan.ex ? plan.ex.map(freshExFromPlan) : [],
  };
}
function hasHeadacheData(h) {
  return !!h && Object.keys(h).some(k => Array.isArray(h[k]) ? h[k].length : !!(h[k] && String(h[k]).trim()));
}
function applySwaps(fresh, swaps, day) {
  Object.keys(swaps || {}).forEach(orig => {
    const i = fresh.ex.findIndex(e => e.name === orig);
    const meta = exMeta(day, orig);
    const alt = meta && meta.alts && meta.alts.find(a => a.name === swaps[orig]);
    if (i !== -1 && alt) fresh.ex[i] = freshExFromPlan({ ...alt, scheme: capSets(fresh.lighter ? dropSet(alt.scheme) : alt.scheme, parseSetCount(fresh.ex[i].scheme)) });
  });
  fresh.swaps = Object.assign({}, swaps);
}
// Has training actually started today? Only then is the day (and its lunch-
// express shape) locked in — ticking a pill at 9am mustn't freeze the plan.
function hasWork(l) {
  return !!l && !!(l.chosen || l.completed || l.lighter || l.cardioDone ||
    (l.swaps && Object.keys(l.swaps).length) ||
    (l.ramp && Object.values(l.ramp).some(r => (r || []).some(Boolean))) ||
    (l.cardioLog && Object.values(l.cardioLog).some(v => v !== '' && v != null)) ||
    (l.ex || []).some(e => e.done || (e.sets || []).some(s => s.done || s.w !== '' || s.r !== '')));
}
function loggedSetsToday() {
  return (current.ex || []).some(e => (e.sets || []).some(s => s.done || s.w !== '' || s.r !== ''));
}
function buildLog(iso, dayOverride) {
  const saved = state.logs[iso];
  const work = hasWork(saved);
  const day = dayOverride !== undefined ? dayOverride : (work && saved.day !== undefined ? saved.day : scheduledDay(iso));
  const express = work && saved.express !== undefined ? saved.express : lunchExpress(iso);
  const fresh = blankLog(iso, day, express);
  if (!saved) return fresh;
  ['notes', 'completed', 'mood', 'lighter', 'chosen', 'cardioDone', 'cardioSkipped', 'cardioBonus', 'morningLight', 'offerDismissed'].forEach(k => { if (saved[k] !== undefined) fresh[k] = saved[k]; });
  ['symptoms', 'habits', 'supps'].forEach(k => { if (Array.isArray(saved[k])) fresh[k] = saved[k].slice(); });
  fresh.suppTimes = Object.assign({}, saved.suppTimes || {});
  fresh.cardioLog = Object.assign({}, saved.cardioLog || {});
  if (saved.headache) fresh.headache = JSON.parse(JSON.stringify(saved.headache));
  ['posture', 'hips', 'stretch', 'squat', 'wind'].forEach(k => { if (Array.isArray(saved[k])) fresh[k] = fresh[k].map((v, i) => !!saved[k][i]); });
  fresh.ramp = Object.assign({}, saved.ramp || {});
  if (saved.day === day || saved.day === undefined) {
    if (fresh.lighter) applyLighter(fresh, iso, day);
    applySwaps(fresh, saved.swaps, day);
    if (Array.isArray(saved.ex)) {
      const byName = {};
      saved.ex.forEach(e => { byName[e.name] = e; });
      fresh.ex = fresh.ex.map(e => {
        const s = byName[e.name];
        if (!s) return e;
        // keep every logged set even if the plan now has fewer (e.g. an old 4-set day)
        const logged = Array.isArray(s.sets) ? s.sets.reduce((k, x, i) => (x && (x.done || x.w || x.r)) ? i + 1 : k, 0) : 0;
        const n = Math.max(e.sets.length, logged);
        let sets;
        if (Array.isArray(s.sets)) {
          sets = Array.from({ length: n }, (_, k) => s.sets[k] ? { w: s.sets[k].w || '', r: s.sets[k].r || '', done: !!s.sets[k].done } : { w: '', r: '', done: false });
        } else { // migrate old single-entry logs → set 1 (or all sets if it was completed)
          sets = Array.from({ length: n }, (_, k) => s.done ? { w: s.weight || '', r: s.reps || '', done: true } : (k === 0 ? { w: s.weight || '', r: s.reps || '', done: false } : { w: '', r: '', done: false }));
        }
        const ne = { ...e, sets };
        syncEx(ne);
        return ne;
      });
      // never drop logged work if today's list changed shape (lunch express ⇄ full)
      const have = new Set(fresh.ex.map(e => e.name));
      saved.ex.forEach(s => {
        if (!have.has(s.name) && Array.isArray(s.sets) && s.sets.some(x => x.done || x.w !== '' || x.r !== '')) fresh.ex.push(s);
      });
    }
  }
  return fresh;
}
function applyLighter(log, iso, day) {
  const info = cycleInfo(iso);
  const plan = planFor(info ? info.week : 2, day, { lighter: true, express: log.express !== undefined ? log.express : lunchExpress(iso) });
  if (plan.ex) log.ex = plan.ex.map(freshExFromPlan);
}
function isMeaningful(log) {
  if (!log) return false;
  return !!(log.completed || log.chosen || log.lighter ||
    (log.swaps && Object.keys(log.swaps).length) ||
    (log.notes && log.notes.trim()) ||
    (log.mood === 0 || log.mood) ||
    (log.symptoms && log.symptoms.length) || (log.habits && log.habits.length) || (log.supps && log.supps.length) ||
    hasHeadacheData(log.headache) ||
    (log.posture && log.posture.some(Boolean)) || (log.hips && log.hips.some(Boolean)) ||
    (log.stretch && log.stretch.some(Boolean)) || (log.squat && log.squat.some(Boolean)) || (log.wind && log.wind.some(Boolean)) || log.cardioDone || log.cardioBonus || log.morningLight ||
    (log.cardioLog && Object.values(log.cardioLog).some(v => v !== '' && v != null)) ||
    (log.ramp && Object.keys(log.ramp).some(k => (log.ramp[k] || []).some(Boolean))) ||
    (log.ex && log.ex.some(e => e.done || e.weight !== '' || e.reps !== '' || (e.sets || []).some(s => s.done || s.w !== '' || s.r !== ''))));
}

let current = buildLog(viewDate);
function commit() {
  if (isMeaningful(current)) state.logs[viewDate] = current;
  else delete state.logs[viewDate];
  save();
}
function reloadCurrent() { current = buildLog(viewDate); }

/* ---------- performance scanning (alias-aware) ---------- */
function lastPerf(name, beforeISO) {
  const target = normName(name);
  const dates = Object.keys(state.logs).filter(d => d < beforeISO).sort().reverse();
  for (const d of dates) {
    const l = state.logs[d];
    if (!l.ex) continue;
    const e = l.ex.find(x => normName(x.name) === target && (x.weight !== '' || x.reps !== ''));
    if (e) return { date: d, weight: e.weight, reps: e.reps, done: !!e.done };
  }
  return null;
}
// last session's per-set values for an exercise (for set-by-set pre-fill)
function lastSets(name, beforeISO) {
  const target = normName(name);
  const dates = Object.keys(state.logs).filter(d => d < beforeISO).sort().reverse();
  for (const d of dates) {
    const l = state.logs[d]; if (!l.ex) continue;
    const e = l.ex.find(x => normName(x.name) === target && (Array.isArray(x.sets) ? x.sets.some(s => s.w !== '' || s.r !== '') : (x.weight !== '' || x.reps !== '')));
    if (e) {
      const sets = Array.isArray(e.sets) ? e.sets : [{ w: e.weight, r: e.reps, done: !!e.done }];
      return { date: d, sets, done: Array.isArray(e.sets) ? e.sets.every(s => s.done) : !!e.done };
    }
  }
  return null;
}
function ownedLastTime(name, scheme, beforeISO) {
  // spec §3: EVERY working set comfortable at the top of the range → +1–2 reps OR +2.5 kg
  const p = parseScheme(scheme);
  if (!p.top) return false;
  const ls = lastSets(name, beforeISO);
  if (!ls || !ls.done || !ls.sets.length) return false;
  return ls.sets.every(s => { const r = parseInt(s.r, 10); return !isNaN(r) && r >= p.top; });
}
// Core moves grow by reps or seconds, not plates. Same rule: every set at the top last time.
// Returns '' | 'more' | 'harder' (long enough already — a tougher version beats a longer set).
function coreReady(name, scheme, beforeISO) {
  const m = String(scheme).match(/×\s*(\d+)(?:\s*[–-]\s*(\d+))?/);
  if (!m || /\bm\b/.test(scheme)) return '';
  const ls = lastSets(name, beforeISO);
  if (!ls || !ls.done || !ls.sets.length) return '';
  const low = Math.min(...ls.sets.map(s => parseInt(s.r, 10) || 0));
  if (low < +(m[2] || m[1])) return '';
  return low >= (/sec/i.test(scheme) ? 45 : 15) ? 'harder' : 'more';
}
function bestReps(name) {
  let best = null;
  Object.keys(state.logs).sort().forEach(d => (state.logs[d].ex || []).forEach(e => {
    if (normName(e.name) !== name) return;
    (e.sets || [{ r: e.reps, done: e.done }]).forEach(s => {
      const r = parseInt(s.r, 10);
      if (s.done && !isNaN(r) && (!best || r > best.r)) best = { r, d };
    });
  }));
  return best;
}
function seriesFor(name) {
  const target = normName(name);
  const pts = [];
  Object.keys(state.logs).sort().forEach(d => {
    let best = null;
    (state.logs[d].ex || []).forEach(e => {
      if (normName(e.name) === target && e.weight !== '') {
        const w = parseFloat(e.weight);
        if (!isNaN(w) && (best === null || w > best)) best = w;
      }
    });
    if (best !== null) pts.push({ d, w: best });
  });
  return pts;
}
function allBests() {
  const bests = {};
  Object.keys(state.logs).sort().forEach(d => (state.logs[d].ex || []).forEach(e => {
    const w = parseFloat(e.weight);
    if (e.weight === '' || isNaN(w)) return;
    const n = normName(e.name);
    if (!bests[n] || w > bests[n].w) bests[n] = { w, reps: e.reps, d };
  }));
  return bests;
}
function recentNotes(excludeISO, n) {
  return Object.keys(state.logs)
    .filter(d => d !== excludeISO && state.logs[d].notes && state.logs[d].notes.trim())
    .sort().reverse().slice(0, n)
    .map(d => ({ date: d, text: state.logs[d].notes.trim() }));
}

/* ---------- sessions, streaks & grace ---------- */
function isSession(l) { return l && (typeof l.day === 'number' || String(l.day).startsWith('gentle')) && (l.completed || (l.ex && l.ex.some(anySetDone))); }
function isShowedUp(l) { return isMeaningful(l) && (l.completed || isSession(l) || ['cycle-rest', 'walk', 'stretch'].includes(l.day)); }
function sessionDates() { return Object.keys(state.logs).sort().filter(d => isSession(state.logs[d])); }
function weekCounts() {
  const byWeek = {};
  Object.keys(state.logs).forEach(d => {
    const w = mondayOf(d);
    byWeek[w] = byWeek[w] || { sessions: 0, showed: 0 };
    if (isSession(state.logs[d])) byWeek[w].sessions++;
    if (isShowedUp(state.logs[d])) byWeek[w].showed++;
  });
  return byWeek;
}
function weekCountsFor(monISO, byWeek) { return byWeek[monISO] || { sessions: 0, showed: 0 }; }
/* Rolling 7-day blocks (spec §5 — no fixed weekly slots).
   A block "counts" at 2+ sessions (minimum viable week)
   or 3+ showed-up days (grace: cycle rest / walk / stretch count). */
function blockQualifies(endISO) {
  const startISO = addDays(endISO, -6);
  let s = 0, sh = 0;
  Object.keys(state.logs).forEach(d => {
    if (d >= startISO && d <= endISO) {
      if (isSession(state.logs[d])) s++;
      if (isShowedUp(state.logs[d])) sh++;
    }
  });
  return s >= 2 || sh >= 3;
}
function weeklyStreak() {
  let streak = 0;
  let end = todayISO();
  if (blockQualifies(end)) streak++;          // current 7 days join once they qualify
  end = addDays(end, -7);
  while (blockQualifies(end)) { streak++; end = addDays(end, -7); }
  return streak;
}

/* ---------- evolution engine (spec §9) ---------- */
function promptState(id) { return state.prompts[id] || null; }
function promptAvailable(id) {
  const p = promptState(id);
  if (!p) return true;
  if (p.done) return false;
  if (p.snooze && p.snooze > todayISO()) return false;
  return true;
}
function weeksConsistent(nWeeks, minSessions) {
  const byWeek = weekCounts();
  let w = addDays(mondayOf(todayISO()), -7); // last complete week backwards
  for (let i = 0; i < nWeeks; i++) {
    if (weekCountsFor(w, byWeek).sessions < minSessions) return false;
    w = addDays(w, -7);
  }
  return true;
}
function plateauedLift() {
  // no new max on a key lift for 3+ weeks despite training it
  for (const lift of KEY_LIFTS) {
    if (!promptAvailable('plateau-' + lift)) continue;
    const pts = seriesFor(lift);
    if (pts.length < 4) continue;
    const span = daysBetween(pts[0].d, pts[pts.length - 1].d);
    if (span < 28) continue;
    const cut = addDays(todayISO(), -21);
    const recent = pts.filter(p => p.d >= cut);
    const before = pts.filter(p => p.d < cut);
    if (recent.length >= 2 && before.length >= 2 && Math.max(...recent.map(p => p.w)) <= Math.max(...before.map(p => p.w))) return lift;
  }
  return null;
}
function pickEvolutionPrompt() {
  if (viewDate !== todayISO() || state.pregnant) return null;
  const bests = allBests();
  const sessions = sessionDates();

  // volume bump waits until the recovery/ease-back window is over
  if (!state.phase1 && !gentleMode() && promptAvailable('volumeBump') && weeksConsistent(4, 3)) {
    return { id: 'volumeBump', emoji: '📈', title: 'Ready for a little more?', body: 'Four strong weeks in a row. Want split squats and both chest presses up to 3 sets, plus Hammer Curls and Rope Pushdowns back on Day 4? One change, big payoff.', accept: 'Yes — level up', later: 'Not yet' };
  }
  if (promptAvailable('deload') && sessions.length >= 28 && !inPeriod(todayISO()) && (!state.lastDeload || daysBetween(state.lastDeload, todayISO()) > 63)) {
    return { id: 'deload', emoji: '🕊️', title: 'Deload week?', body: 'You\'ve been training hard for a couple of months. One easy week — same exercises, about 40% lighter — and you come back stronger. Recovery is part of the program.', accept: 'Take the easy week', later: 'Maybe later' };
  }
  const pl = plateauedLift();
  if (pl) {
    const dx = plateauDiagnosis(pl);
    return { id: 'plateau-' + pl, emoji: dx.emoji, title: dx.title, body: dx.body, accept: 'Got it', later: 'Snooze' };
  }
  const checks = [
    ['hipthrust60', 'Hip Thrust Machine', 60, 10, '🏆', '60 kg hip thrust!', '60 kg × 10 — pause reps (2-sec hold at the top) and single-leg hip thrusts are now unlocked as variations. New toys!'],
    ['pulldown40', 'Lat Pulldown', 40, 10, '🦅', 'Pull-up path unlocked', '40 kg × 10 on pulldowns — time to visit the assisted pull-up machine. Goal on the horizon: one full pull-up.'],
    ['rdl45', 'Romanian Deadlift', 45, 10, '👑', 'Hinge queen', '45 kg × 10 — barbell RDLs are an option now if you fancy them.'],
    ['bss8', 'Bulgarian Split Squat', 8, 8, '⚡', 'Steady and strong', '8 kg dumbbells in hand — the front-foot-elevated version is unlocked.'],
  ];
  for (const [id, lift, w, reps, emoji, title, body] of checks) {
    const b = bests[lift];
    if (promptAvailable(id) && b && b.w >= w && parseInt(b.reps || 0, 10) >= reps) {
      return { id, emoji, title, body, accept: 'Love it', later: null };
    }
  }
  // knee tucks → hanging progression
  const kt = lastPerf('Knee Tucks', addDays(todayISO(), 1));
  if (promptAvailable('kneetucks') && kt && parseInt(kt.reps || 0, 10) >= 15) {
    return { id: 'kneetucks', emoji: '🐒', title: 'Core level-up', body: 'Knee tucks are getting easy — hanging knee raises are unlocked when you want them. Same slow control, new view.', accept: 'Fun', later: null };
  }
  return null;
}

/* ---------- content rotation ---------- */
function phaseTier(week) { return week === 1 || week === 4 ? 'gentle' : (week === 2 || week === 3 ? 'hype' : 'any'); }
function allContent() {
  const custom = (state.customMessages || []).filter(t => t && t.trim()).map(t => ({ type: 'muneer', phase: 'any', text: t.trim(), signed: true }));
  return CONTENT.concat(custom);
}

/* ---------- festivals ----------
   Singapore festival days by the phone's own date. Decoration only: nothing goes into the logs (just the day the last show played). */
// Singapore festivals: [key, main day, lead-in days, days after]. Dates from MOM's 2027 holiday list; Pongal from the Tamil calendar.
// shortcut: the moving festivals are listed for 2027 only; add 2028's when MOM publishes them (mid-2027).
const FESTIVALS = [['pongal', '2027-01-15', 1, 2], ['cny', '2027-02-06', 2, 1], ['ramadan', '2027-02-08', 0, 29], ['raya', '2027-03-10', 0, 2],
  ['haji', '2027-05-17', 1, 1], ['vesak', '2027-05-20', 1, 1], ['deepavali', '2027-10-28', 2, 1]];
const FEST_NAME = { newyear: 'New Year', pongal: 'Pongal', cny: 'CNY', ramadan: 'Ramadan', raya: 'Hari Raya', haji: 'Hari Raya Haji', vesak: 'Vesak Day', national: 'National Day', deepavali: 'Deepavali', xmas: 'Xmas' };
const FEST_HI = { newyear: 'Happy New Year, Jaan ✨', pongal: 'Happy Pongal ✨', cny: 'Gong Xi Fa Cai 🧧', ramadan: 'Ramadan Mubarak 🌙', raya: 'Selamat Hari Raya ✨', haji: 'Selamat Hari Raya Haji ✨', vesak: 'Happy Vesak Day 🪷', national: 'Happy National Day 🇸🇬', deepavali: 'Happy Deepavali ✨', xmas: 'Merry Christmas, Jaan 🎁' };
function festival(iso = todayISO()) {
  const y = iso.slice(0, 4);
  for (const [key, day, before, after] of [['newyear', y + '-01-01', 0, 2], ['national', y + '-08-09', 2, 0], ['xmas', y + '-12-25', 24, 2], ...FESTIVALS]) {
    const n = daysBetween(iso, day);
    if (n <= before && -n <= after) return { key, n, last: -n === after };
  }
  return null;
}
function season(iso) { const f = festival(iso); return f ? f.key : ''; }
function seasonLine(iso) {
  const f = festival(iso);
  if (!f) return '';
  const { key, n } = f, hi = FEST_HI[key], e = hi.split(' ').pop();
  if (key === 'ramadan') return ramadanNote(1 - n, f.last).join(' ');
  if (n > 1) return `${n} sleeps to ${FEST_NAME[key]} ${e}`;
  if (n === 1) return `${key === 'xmas' ? 'Christmas Eve' : FEST_NAME[key] + ' tomorrow'} ${e}`;
  return key === 'xmas' && n < 0 ? 'Still feeling festive ❄️' : hi;
}
// Ramadan day d (1–30). Each night starts at the previous day's maghrib, so the odd nights 21–29 of the last ten begin on days 20–28.
function ramadanNote(d, last) {
  if (last) return ['Hari Raya tomorrow', '✨'];
  if (d === 1) return ['Ramadan Mubarak', '🌙'];
  if (d === 17) return ['Nuzul Al-Quran', '🤲'];
  if (d === 20) return ['Last 10 nights begin', '🤲'];
  if (d > 20 && d % 2 === 0) return ['Seek Laylatul Qadr tonight', '🤲'];
  return [d > 20 ? `Day ${d} · last 10 nights` : `Ramadan, day ${d}`, '🌙'];
}
// the picture: from day 20 the Ramadan sky gets pelita lamps for the last ten nights
const artKey = f => !f ? '' : f.key === 'ramadan' && f.n <= -19 ? 'ramadan10' : f.key;
// Festive kit, the same in SwoleSammy and RHN: coloured only through the --s-* tokens, so each app keeps its own palette
const fP = (n, f, sep = '') => Array.from({ length: n }, (_, i) => f(i)).join(sep);
const fAt = (x, y, a, d) => `${(x + Math.cos(a) * d).toFixed(1)} ${(y + Math.sin(a) * d).toFixed(1)}`;
const fBurst = (x, y, r, c, cls = 'fw', style = '') => `<g class="${cls}" style="color:var(${c});transform-origin:${x}px ${y}px;${style}">${fP(12, i => `<path d="M${fAt(x, y, i * Math.PI / 6, r * .38)}L${fAt(x, y, i * Math.PI / 6, i % 2 ? r * .72 : r)}"/>`)}</g>`;
const fStar = (x, y, r, c) => `<path class="twinkle" d="M${fP(10, i => fAt(x, y, Math.PI * i / 5 - Math.PI / 2, i % 2 ? r * .45 : r), 'L')}z" fill="var(${c})"/>`;
// Lit look: flat token fills become the radial gradients in festDefs (light top-left, shade bottom-right)
const fLit = s => s.replace(/fill="var\(--s-(\w+)\)"/g, 'fill="url(#fg-$1)"');
const fGlow = (x, y, r, c) => `<circle class="f-glow" cx="${x}" cy="${y}" r="${r}" fill="url(#fg-${c.slice(4)}-glow)"/>`;
const FEST_TONES = ['gold', 'rose', 'pearl', 'lilac', 'garnet'];
const festDefs = () => `<svg class="fest-defs festive" width="0" height="0" aria-hidden="true"><defs>${FEST_TONES.map(t => `<radialGradient id="fg-${t}" cx=".35" cy=".3" r=".8"><stop offset="0" style="stop-color:color-mix(in oklab,var(--s-${t}),#fff 55%)"/><stop offset=".45" style="stop-color:var(--s-${t})"/><stop offset="1" style="stop-color:color-mix(in oklab,var(--s-${t}),#000 30%)"/></radialGradient><radialGradient id="fg-${t}-glow"><stop offset="0" style="stop-color:var(--s-${t})" stop-opacity=".55"/><stop offset=".45" style="stop-color:var(--s-${t})" stop-opacity=".2"/><stop offset="1" style="stop-color:var(--s-${t})" stop-opacity="0"/></radialGradient>`).join('')}<linearGradient id="fg-metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--s-pearl)"/><stop offset=".48" style="stop-color:var(--s-gold)"/><stop offset=".52" style="stop-color:color-mix(in oklab,var(--s-gold),#000 22%)"/><stop offset="1" style="stop-color:var(--s-gold)"/></linearGradient></defs></svg>`;
// Firework shell: a flash, then n sparks fly out, sag and fade. Loops in the hero pictures; plays once, t seconds in, in the show
const fShell = (x, y, r, c, t = 0, n = 16, dot = 2) => `<g style="color:var(${c})"><circle class="f-flash" cx="${x}" cy="${y}" r="${(r * .8).toFixed(1)}" fill="url(#fg-pearl-glow)" style="animation-delay:${t}s"/>${fP(n, i => {
  const a = (i + i % 2 * .5) * 2 * Math.PI / n, d = r * (i % 3 ? 1 : .68);
  return `<circle class="f-spark" cx="${x}" cy="${y}" r="${i % 4 ? dot : dot * .75}" fill="${i % 4 ? 'currentColor' : 'var(--s-pearl)'}" style="--x:${(Math.cos(a) * d).toFixed(1)}px;--y:${(Math.sin(a) * d).toFixed(1)}px;animation-delay:${t}s"/>`;
})}</g>`;
// Garland: a scalloped string w px wide with a festival charm every 30px, none in the last `skip` px (where a hero picture hangs)
function festBand(key, w, skip = 0) {
  const C = ['--s-rose', '--s-pearl', '--s-gold', '--s-garnet', '--s-lilac'], wire = (x, y) => `<path class="wire" d="M${x} 6V${y}"/>`;
  const charms = {
    xmas: (x, i) => `<g class="bulb">${fGlow(x, 15, 10, C[i % 5])}<rect x="${x - 1.6}" y="8" width="3.2" height="3.6" rx="1" fill="var(--s-gold)"/><ellipse cx="${x}" cy="15.4" rx="3.1" ry="4.4" fill="var(${C[i % 5]})"/></g>`,
    newyear: (x, i) => [wire(x, 12) + fStar(x, 17, 6, '--s-gold'), wire(x, 9) + `<path d="M${x} 9l4 6-4 6-4-6z" fill="var(--s-rose)"/>`, wire(x, 14) + `<circle cx="${x}" cy="18" r="3.5" fill="var(--s-lilac)"/>`][i % 3],
    cny: (x, i) => wire(x, 9) + fGlow(x, 15, 11, '--s-garnet') + `<rect x="${x - 3}" y="8.5" width="6" height="2" fill="var(--s-gold)"/><ellipse cx="${x}" cy="15" rx="6.5" ry="5.5" fill="var(${i % 2 ? '--s-rose' : '--s-garnet'})"/><rect x="${x - 3}" y="19.6" width="6" height="2" fill="var(--s-gold)"/><path d="M${x} 21.6v5" stroke="var(--s-gold)" stroke-width="1.4"/>`,
    ramadan: (x, i) => i % 2 ? wire(x, 10 + i % 4 * 2) + fStar(x, 14 + i % 4 * 2, 4, '--s-pearl')
      : wire(x, 9) + fGlow(x, 15, 10, '--s-gold') + `<path d="M${x - 3} 9h6l2 3v7l-2 3h-6l-2-3v-7z" fill="var(--s-gold)"/><path d="M${x} 22v3" stroke="var(--s-gold)"/>`,
    raya: (x, i) => i % 2 ? wire(x, 8) + `<path d="M${x} 8l6 6-6 6-6-6z" fill="var(--s-gold)"/><path d="M${x - 3} 11l6 6M${x + 3} 11l-6 6" stroke="var(--s-pearl)" opacity=".6"/><path d="M${x} 20l-2 5M${x} 20l2 5" stroke="var(--s-gold)"/>`
      : `<g class="bulb">${fGlow(x, 13, 8, '--s-pearl')}<circle cx="${x}" cy="13" r="2.6" fill="var(--s-pearl)"/></g>`,
    vesak: (x, i) => wire(x, 8) + `<circle cx="${x}" cy="15" r="7" fill="var(${i % 2 ? '--s-pearl' : '--s-lilac'})"/><path d="M${x - 7} 15h14M${x} 8c-4 4-4 10 0 14M${x} 8c4 4 4 10 0 14" stroke="var(--s-garnet)" fill="none" opacity=".35"/>`,
    national: (x, i) => `<path d="M${x - 13} 4L${x + 13} 4L${x} 24z" fill="var(${i % 2 ? '--s-pearl' : '--s-garnet'})"/>`,
    deepavali: (x, i) => i % 2 ? wire(x, 10) + fGlow(x, 16, 10, '--s-gold') + `<path d="M${x - 5} 19c0-6 2-9 5-9s5 3 5 9z" fill="var(--s-gold)"/><circle cx="${x}" cy="21" r="1.6" fill="var(--s-gold)"/>`
      : wire(x, 12) + `<g transform="translate(${x} 17)">${fP(5, k => `<circle transform="rotate(${k * 72})" cy="-3.4" r="2.4" fill="var(--s-rose)"/>`)}<circle r="1.8" fill="var(--s-gold)"/></g>`,
    pongal: x => `<g transform="translate(${x} 15)">${fP(4, k => `<circle transform="rotate(${k * 90 + 45})" cy="-5" r="1.3" fill="var(--s-pearl)"/>`)}<path d="M0 -7c5 2 7 4.5 0 13c-7-8.5-5-11 0-13z" stroke="var(--s-gold)" fill="none" opacity=".7"/></g>`,
  };
  const charm = charms[{ haji: 'raya', ramadan10: 'ramadan' }[key] || key] || charms.newyear, n = Math.ceil(w / 30);
  return fLit(`<path class="wire" d="M0 2${' q15 8 30 0'.repeat(n)}"/>` + fP(n, i => 15 + i * 30 > w - skip ? '' : `<g class="charm" style="animation-delay:-${(i * .37 % 3).toFixed(2)}s">${charm(15 + i * 30, i)}</g>`));
}
// The big moment: on a festival's main day, the first time the app opens that day — rockets climb and burst into sparks in
// three waves (sky lanterns float up on the calmer days), confetti flutters down and the greeting fills the screen. Never blocks a tap.
function festCelebrate(f, iso, key, hello) {
  if (!f || f.n !== 0 || f.key === 'ramadan' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try { if (localStorage.getItem(key) === iso) return; localStorage.setItem(key, iso); } catch (_) { return; }
  const w = innerWidth, h = innerHeight, C = ['--s-gold', '--s-rose', '--s-pearl', '--s-lilac', '--s-garnet'];
  const calm = ['vesak', 'pongal', 'haji'].includes(f.key);
  const sky = calm
    ? fP(30, i => {
      const x = Math.round(w * ((i * .618 + .05) % 1)), y = h + 40 + i % 3 * 25, k = (.8 + i % 3 * .3).toFixed(2), d = ((i % 15) * .17 + (i >= 15 ? 1.6 : 0)).toFixed(2);
      return `<g class="rise" style="animation-delay:${d}s"><g transform="translate(${x} ${y}) scale(${k})">${fGlow(0, -2, 30, '--s-gold')}<path d="M-9 -14H9L5 8H-5z" fill="url(#fg-${C[i % 5].slice(4)})"/><path d="M-5 8H5" stroke="var(--s-gold)" stroke-width="2" stroke-linecap="round"/><ellipse cy="3" rx="2.4" ry="3.6" fill="var(--s-pearl)"/></g></g>`;
    })
    : fP(18, i => {
      const x = Math.round(w * (.1 + .8 * (i * .618 % 1))), y = Math.round(h * (.1 + .42 * ((i * .382 + .1) % 1))), t = Math.floor(i / 6) * 1.9 + (i % 6) * .3, r = 50 + i % 3 * 24;
      return `<path class="trail" d="M${x} ${h}V${y}" style="color:var(${C[i % 5]});--len:${h - y}px;animation-delay:${t.toFixed(2)}s"/>`
        + fShell(x, y, r, C[i % 5], +(t + .55).toFixed(2), 24, 3.2) + fShell(x, y, Math.round(r * .45), '--s-pearl', +(t + 1).toFixed(2), 10, 1.8);
    });
  const confetti = fP(40, i => `<rect class="conf" x="${Math.round(w * (i * .618 % 1))}" y="-20" width="6" height="11" rx="1.5" fill="var(${C[i % 5]})" style="--dx:${(i % 7 - 3) * 14}px;animation-delay:${(1 + i * .37 % 3).toFixed(2)}s;animation-duration:${(2.6 + i % 4 * .5).toFixed(1)}s,.5s"/>`);
  const fs = hello ? Math.min(38, Math.floor(w * 1.7 / [...hello].length)) : 0;
  const words = hello ? `<text class="fest-hello" x="${w / 2}" y="${Math.round(h * .42)}" text-anchor="middle" style="font-size:${fs}px">${esc(hello)}</text>` : '';
  document.body.insertAdjacentHTML('beforeend', `<svg class="fest-show" viewBox="0 0 ${w} ${h}" aria-hidden="true">${sky}${confetti}${words}</svg>`);
  setTimeout(() => document.querySelectorAll('.fest-show').forEach(n => n.remove()), 7800);
}
// Festival shapes drifting over the whole screen for the full festival window
const FEST_SHAPE = {
  flake: `<g stroke="currentColor" stroke-width="1.3" stroke-linecap="round" fill="none">${fP(6, k => `<path transform="rotate(${k * 60} 10 10)" d="M10 10V1.2M10 4.2L7.6 2.2M10 4.2l2.4-2M10 7.2L8.2 5.8M10 7.2l1.8-1.4"/>`)}</g>`,
  blossom: fP(5, k => `<path transform="rotate(${k * 72} 10 10)" d="M10 9.5C6.6 7.4 6.6 2.6 8.7 1.3L10 2.6l1.3-1.3c2.1 1.3 2.1 6.1-1.3 8.2z" fill="currentColor"/>`) + '<circle cx="10" cy="10" r="2.3" fill="url(#fg-gold)"/>',
  coin: '<path d="M10 1.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17zM7.6 7.6h4.8v4.8H7.6z" fill="currentColor" fill-rule="evenodd"/><circle cx="10" cy="10" r="6.5" fill="none" stroke="var(--s-pearl)" stroke-opacity=".4" stroke-width=".8"/>',
  star: '<path d="M10 1l2.6 6 6.4.6-4.9 4.2 1.5 6.3L10 14.8l-5.6 3.3 1.5-6.3L1 7.6l6.4-.6z" fill="currentColor"/>',
  petal: '<path d="M10 1C15 6 15 14 10 19C5 14 5 6 10 1z" fill="currentColor"/><path d="M10 4V16" stroke="var(--s-pearl)" stroke-opacity=".45" stroke-width=".8"/>',
  spark: '<path d="M10 3l1.2 5.8L17 10l-5.8 1.2L10 17l-1.2-5.8L3 10l5.8-1.2z" fill="currentColor" opacity=".55" transform="rotate(45 10 10)"/><path d="M10 0l2 8 8 2-8 2-2 8-2-8-8-2 8-2z" fill="currentColor"/>',
  confetti: '<rect x="6" y="2" width="8" height="16" rx="1.5" fill="currentColor"/>',
  ribbon: '<path d="M3 16c2-7 5-1 7-6s5 1 7-6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/>',
  ketupat: `<path d="M10 1l9 9-9 9-9-9z" fill="currentColor"/><path d="${fP(2, k => { const t = 3 * (k + 1); return `M${10 - t} ${1 + t}l9 9M${10 + t} ${1 + t}l-9 9`; })}" stroke="var(--s-pearl)" stroke-opacity=".5" stroke-width=".8"/>`,
};
const FEST_SKY = { xmas: ['flake'], newyear: ['confetti', 'ribbon', 'star', 'spark'], cny: ['blossom', 'coin'], ramadan: ['star'], ramadan10: ['star'], raya: ['ketupat', 'star'],
  haji: ['ketupat', 'star'], vesak: ['petal'], national: ['confetti', 'ribbon', 'star'], deepavali: ['spark'], pongal: ['spark', 'petal'] };
function festSky(key) {
  const shapes = FEST_SKY[key];
  if (!shapes) return '';
  const C = key === 'xmas' ? ['pearl'] : key.startsWith('ramadan') ? ['gold', 'pearl'] : FEST_TONES;
  const mode = key.startsWith('ramadan') ? 'still' : key === 'deepavali' ? 'rise' : '';
  // three depths: far shapes small, dim and slow; near ones bigger, quicker and glowing
  return festDefs() + `<div class="fest-sky festive ${mode}" aria-hidden="true">${fP(21, i => {
    const z = i % 3, s = [9, 13, 18][z] + i * 7 % 5, d = [20, 14, 10][z] + i * 3.7 % 4, c = C[i % C.length];
    return `<i class="z${z}" style="left:${(i * 61.8 % 100).toFixed(1)}%;width:${s}px;height:${s}px;color:var(--s-${c});${mode === 'still' ? `top:${i * 37 % 72 + 4}%;animation-delay:-${(i * .7 % 2.6).toFixed(1)}s` : `animation-duration:${d.toFixed(1)}s;animation-delay:-${(i * 1.9 % d).toFixed(1)}s`}"><svg viewBox="0 0 20 20">${FEST_SHAPE[shapes[(i + (i / 3 | 0)) % shapes.length]].replaceAll('currentColor', `url(#fg-${c})`)}</svg></i>`;
  })}</div>`;
}
// Hero picture for every festival but Christmas: one 132×92 drawing, coloured only through the --s-* tokens
function festArt(key, year) {
  const P = fP, star = fStar, glow = fGlow;
  const moon = (x, y, r, c) => glow(x - r * .35, y, r * 1.8, c) + `<path d="M${x} ${y - r}A${r} ${r} 0 0 0 ${x} ${y + r}A${r * 1.25} ${r * 1.25} 0 0 1 ${x} ${y - r}z" fill="var(${c})"/>`;
  const hang = (x, y, art) => `<g class="orn"><path class="wire" d="M${x} -6V${y}"/>${art}</g>`;
  const lantern = (x, y, c) => hang(x, y, glow(x, y + 16, 26, c) + `<rect x="${x - 6}" y="${y}" width="12" height="4" rx="1.5" fill="var(--s-gold)"/><ellipse cx="${x}" cy="${y + 16}" rx="14" ry="12" fill="var(${c})"/><path d="M${x} ${y + 4}V${y + 28}M${x - 7} ${y + 5}Q${x - 13} ${y + 16} ${x - 7} ${y + 27}M${x + 7} ${y + 5}Q${x + 13} ${y + 16} ${x + 7} ${y + 27}" stroke="var(--s-gold)" fill="none" opacity=".55"/><rect x="${x - 6}" y="${y + 27}" width="12" height="4" rx="1.5" fill="var(--s-gold)"/><path d="M${x} ${y + 31}v3" stroke="var(--s-gold)" stroke-width="2"/><path d="M${x - 2.4} ${y + 34}l-1 10M${x} ${y + 34}v11M${x + 2.4} ${y + 34}l1 10" stroke="var(--s-garnet)" stroke-width="1.3" stroke-linecap="round"/>`);
  const fu = (x, y) => hang(x, y, `<rect x="${x - 12}" y="${y + 5}" width="24" height="24" rx="3" transform="rotate(45 ${x} ${y + 17})" fill="var(--s-garnet)" stroke="var(--s-gold)" stroke-width="1.2"/><text x="${x}" y="${y + 23}" text-anchor="middle" style="font:700 17px serif;letter-spacing:0">福</text>`);
  const ketupat = (x, y, s, c) => hang(x, y - s, glow(x, y, s * 1.9, c) + `<path d="M${x} ${y - s}L${x + s} ${y}L${x} ${y + s}L${x - s} ${y}z" fill="var(${c})"/><path d="${P(2, k => { const t = +(s * (k + 1) / 3).toFixed(1); return `M${x - t} ${y - s + t}l${s} ${s}M${x + t} ${y - s + t}l${-s} ${s}`; })}" stroke="var(--s-pearl)" stroke-width=".9" opacity=".55"/><path d="M${x} ${y + s}l-4 9M${x} ${y + s}l4 9" stroke="var(${c})" stroke-width="2" stroke-linecap="round"/>`);
  const diya = (x, y) => glow(x, y - 10, 15, '--s-gold') + `<path class="flame" d="M${x} ${y - 18}C${x + 5} ${y - 11} ${x + 4} ${y - 5} ${x} ${y - 4}C${x - 4} ${y - 5} ${x - 5} ${y - 11} ${x} ${y - 18}z" fill="var(--s-gold)"/><path class="flame" d="M${x} ${y - 12}C${x + 2.4} ${y - 8.5} ${x + 2} ${y - 5.5} ${x} ${y - 5}C${x - 2} ${y - 5.5} ${x - 2.4} ${y - 8.5} ${x} ${y - 12}z" fill="var(--s-pearl)" opacity=".9"/><path d="M${x - 13} ${y - 3}H${x + 13}C${x + 11} ${y + 6} ${x - 11} ${y + 6} ${x - 13} ${y - 3}z" fill="var(--s-garnet)"/><path d="M${x - 13} ${y - 3}H${x + 13}" stroke="var(--s-gold)" stroke-width="1.5" stroke-linecap="round"/>`;
  const lotus = (x, y, k) => glow(x, y - 14 * k, 30 * k, '--s-rose') + `<g transform="translate(${x} ${y}) scale(${k})">${[[-60, '--s-lilac'], [60, '--s-lilac'], [-30, '--s-pearl'], [30, '--s-pearl'], [0, '--s-rose']].map(([d, c]) => `<path transform="rotate(${d})" d="M0 0C-8 -10 -7 -22 0 -30C7 -22 8 -10 0 0z" fill="var(${c})"/>`).join('')}</g>`;
  const mosque = '<path d="M91 92V80h2a11 11 0 0 1 22 0h2v12zM103.2 69v-5h1.6v5zM86 92V64l2.5-5 2.5 5v28zM117 92V64l2.5-5 2.5 5v28z" fill="var(--s-lilac)" opacity=".45"/>';
  const text = t => `<text x="126" y="68" text-anchor="end" style="fill:url(#fg-metal)">${t}</text>`;
  const raya = moon(22, 28, 14, '--s-gold') + star(40, 16, 4, '--s-pearl') + mosque + ketupat(76, 40, 13, '--s-gold') + ketupat(110, 30, 10, '--s-rose');
  return fLit({
    newyear: fShell(30, 38, 20, '--s-gold', -.3, 14, 1.3) + fShell(100, 26, 24, '--s-rose', -1.5, 16, 1.4) + fShell(64, 20, 15, '--s-lilac', -2.3, 12, 1.1) + text(year),
    national: fShell(28, 34, 19, '--s-garnet', -.3, 14, 1.3) + fShell(98, 24, 24, '--s-pearl', -1.5, 16, 1.4) + fShell(62, 20, 14, '--s-rose', -2.3, 12, 1.1) + text('SG' + (year - 1965)),
    cny: lantern(26, 6, '--s-garnet') + fu(66, 14) + lantern(106, 2, '--s-rose'),
    ramadan: moon(40, 36, 22, '--s-gold') + star(70, 18, 6, '--s-pearl') + star(66, 58, 3, '--s-gold') + star(112, 30, 4, '--s-pearl') + star(124, 10, 3, '--s-gold') + mosque,
    ramadan10: moon(38, 30, 18, '--s-gold') + star(66, 14, 5, '--s-pearl') + star(96, 26, 4, '--s-gold') + star(120, 10, 4, '--s-pearl') + diya(66, 67) + diya(92, 67) + diya(118, 67),
    raya, haji: raya,
    vesak: glow(104, 24, 30, '--s-pearl') + '<circle cx="104" cy="24" r="10" fill="var(--s-pearl)"/>' + lotus(58, 74, 1.1) + lotus(98, 76, .65) + '<path d="M30 80q14-5 28 0t28 0t28 0" stroke="var(--s-lilac)" stroke-width="1.2" fill="none" opacity=".45"/>',
    deepavali: `<g transform="translate(66 24)">${glow(0, 0, 30, '--s-rose')}${P(12, i => `<circle transform="rotate(${i * 30 + 15})" cy="-20" r="1.3" fill="var(--s-gold)"/>`)}${P(8, i => `<ellipse transform="rotate(${i * 45})" cy="-11" rx="4.5" ry="7.7" fill="var(${i % 2 ? '--s-lilac' : '--s-rose'})"/>`)}${P(8, i => `<ellipse transform="rotate(${i * 45 + 22.5})" cy="-7" rx="2" ry="3.4" fill="var(--s-pearl)" opacity=".8"/>`)}<circle r="5" fill="var(--s-gold)"/></g>` + diya(28, 64) + diya(66, 67) + diya(104, 64),
    pongal: glow(100, 28, 28, '--s-gold') + fBurst(100, 28, 20, '--s-gold', 'sun') + '<circle cx="100" cy="28" r="7" fill="var(--s-gold)"/>' +
      '<path d="M34 72L22 16M58 72L70 16" stroke="var(--s-lilac)" stroke-width="3" stroke-linecap="round" stroke-dasharray="10 1.5"/><path d="M22 16q-6-3-10 0M22 16q2-7 8-8M70 16q6-3 10 0M70 16q-2-7-8-8" stroke="var(--s-lilac)" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
      '<path d="M36 41c-3-9 6-13 10-8c4-6 13-2 10 8z" fill="var(--s-pearl)"/><circle cx="46" cy="58" r="17" fill="var(--s-garnet)"/><rect x="34" y="38" width="24" height="6" rx="3" fill="var(--s-gold)"/><path d="M31 56H61" stroke="var(--s-gold)" stroke-width="2" opacity=".7"/>',
  }[key] || '');
}
function seasonArt(iso) {
  const f = festival(iso), k = artKey(f), xmas = f.key === 'xmas';
  // the garland runs right-aligned; outside Christmas it leaves the right 145px to the hero picture
  const band = `<svg class="s-lights" width="480" height="30" aria-hidden="true">${festBand(k, 480, xmas ? 0 : 145)}</svg>`;
  if (!xmas) return band + `<svg class="s-art" viewBox="0 0 132 92" aria-hidden="true">${festArt(k, +iso.slice(0, 4))}</svg>`;
  return fLit(`${band}
    <svg class="s-art" viewBox="0 0 132 92" aria-hidden="true">
      <g class="orn"><path class="wire" d="M30 0V34"/><circle cx="30" cy="48" r="12" fill="var(--s-garnet)"/><path d="M18.6 45q11.4 6 22.8 0M18.6 51q11.4 6 22.8 0" stroke="var(--s-pearl)" stroke-width="1.4" fill="none" opacity=".75"/><rect x="27" y="33" width="6" height="4.4" rx="1.2" fill="var(--s-gold)"/><ellipse cx="25.6" cy="42.6" rx="2.6" ry="1.7" fill="#fff" opacity=".5" transform="rotate(-35 25.6 42.6)"/></g>
      <g class="orn"><path class="wire" d="M70 0V50"/><path d="M70 82C53 71 56 57 63 57c4 0 6.300 2.600 7 5 .7-2.400 3-5 7-5 7 0 10 14-7 25z" fill="var(--s-rose)"/><rect x="67" y="51" width="6" height="8" rx="1.2" fill="var(--s-gold)"/><ellipse cx="62.6" cy="63" rx="1.6" ry="2.800" fill="#fff" opacity=".5" transform="rotate(25 62.6 63)"/></g>
      <g class="orn"><path class="wire" d="M108 0V26"/>${fGlow(108, 34, 18, '--s-gold')}<path d="M108 24l3.900 8.200 9 1.200-6.600 6.200 1.700 8.900-8-4.400-8 4.400 1.700-8.900-6.600-6.200 9-1.200z" fill="var(--s-gold)"/></g>
    </svg>`);
}

/* ---------- birthday mode ----------
   Festive window: 7 days before through 6 days after the birthday (MM-DD, set in code).
   Drives the hero countdown, a dedicated content pool, and confetti.
   100% kindness-safe — no age, no "new year new you", no goal pressure. */
function birthdayInfo(iso) {
  if (!state.birthday || !/^\d{2}-\d{2}$/.test(state.birthday)) return null;
  const [bm, bd] = state.birthday.split('-').map(Number);
  const today = fromISO(iso || todayISO());
  const y = today.getFullYear();
  // compute the closest birthday (this year or next) to today
  let bday = new Date(y, bm - 1, bd);
  const diff = Math.round((bday - today) / 86400000);
  // if birthday passed by more than the afterglow window (6 days), roll to next year
  if (diff < -6) bday = new Date(y + 1, bm - 1, bd);
  const daysUntil = Math.round((bday - today) / 86400000);
  const isToday = daysUntil === 0;
  const dayAfter = daysUntil === -1;              // the "yesterday" state (special copy)
  const afterglow = daysUntil <= -2 && daysUntil >= -6; // the softer rest-of-week glow
  // 7 days before through 6 days after — the full "birthday week"
  const inWindow = daysUntil <= 7 && daysUntil >= -6;
  return { daysUntil, isToday, dayAfter, afterglow, inWindow, bdayISO: bday.toISOString().slice(0, 10) };
}

function contentPool() {
  const info = cycleInfo(todayISO());
  const tier = info ? phaseTier(info.week) : 'any';
  const bd = birthdayInfo();
  // During birthday week, STRONGLY prefer birthday-tagged content (sprinkle, not deluge).
  // On the day itself, 70% chance of a birthday message. Other days in window: 40%.
  if (bd && bd.inWindow) {
    const birthdayPool = allContent().filter(c => c.phase === 'birthday');
    if (birthdayPool.length) {
      const regularPool = allContent().filter(c => c.phase === 'any' || c.phase === tier);
      const birthdayWeight = bd.isToday ? 10 : (bd.daysUntil <= 2 ? 7 : 4);
      // return merged pool; pickContent will randomize across types
      return birthdayPool.concat(birthdayPool).concat(birthdayPool).slice(0, birthdayWeight).concat(regularPool);
    }
  }
  return allContent().filter(c => c.phase === 'any' || c.phase === tier);
}
function hashStr(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
function pickContent(seed) {
  const pool = contentPool();
  const types = Object.keys(CONTENT_WEIGHTS).filter(t => pool.some(c => c.type === t));
  const total = types.reduce((a, t) => a + CONTENT_WEIGHTS[t], 0);
  let r = seed % total;
  let type = types[0];
  for (const t of types) { r -= CONTENT_WEIGHTS[t]; if (r < 0) { type = t; break; } }
  const items = pool.filter(c => c.type === type);
  return items[Math.floor(seed / 7) % items.length];
}
function dailyContent() { return pickContent(hashStr(todayISO())); }
function randomContent() { return pickContent(Math.floor(Math.random() * 1e6)); }
/* Muneer line for Return Mode card — biased toward gentle + reassuring tones.
   Falls back to any muneer line if the pool is thin. */
function pickReturnMuneer() {
  // gentle notes only — a soft "welcome back" moment, not gym banter; skip ones
  // that assume cramps or a headache today
  const pool = allContent().filter(c => c.type === 'muneer' && c.phase === 'gentle' && !/cramp|head heavy/i.test(c.text));
  if (!pool.length) return null;
  // Deterministic by date so the same note shows all day, different notes across days
  const idx = hashStr('return-' + todayISO()) % pool.length;
  return pool[idx].text;
}
function quoteCardHTML(q) {
  const isBdayHim = q.type === 'birthday_muneer';
  const isBday = q.type === 'birthday' || isBdayHim;
  const fromHim = isBdayHim || q.type === 'muneer' || q.type === 'pickup' || q.signed;
  const isPoem = q.type.startsWith('poem');
  const isQuran = q.type === 'quran';
  const mark = isBday ? '🎂' : (isQuran ? '🤲' : (fromHim ? '💌' : '“'));
  return `
    <div class="quote ${fromHim ? 'from-him' : ''} ${isPoem ? 'poem' : ''} ${isQuran ? 'quran' : ''} ${isBday ? 'birthday' : ''}" id="quote-card">
      <div class="mark">${mark}</div>
      <div class="q-text">
        <p>${esc(q.text)}</p>
        ${fromHim ? '<span class="sig">— Jaan(War) 🐯</span>' : ''}
        ${isQuran && q.ref ? `<span class="ref">— Qur'an, ${esc(q.ref)}</span>` : ''}
      </div>
      <button class="q-new" data-action="quote-new" aria-label="Another one"><svg><use href="#i-refresh"/></svg></button>
    </div>`;
}

/* ---------- rendering ---------- */
const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function render() {
  document.body.dataset.tab = activeTab;
  const info = cycleInfo(activeTab === 'today' ? viewDate : todayISO());
  document.body.dataset.phase = info ? PHASES[info.week].key : '';
  const fest = season();
  if (fest) document.documentElement.dataset.season = fest; else delete document.documentElement.dataset.season;
  festCelebrate(festival(), todayISO(), 'swolesammy-show', FEST_HI[fest]);
  const sky = artKey(festival());
  if ((document.body.dataset.sky || '') !== sky) { document.querySelectorAll('.fest-sky, .fest-defs').forEach(n => n.remove()); if (sky) document.body.insertAdjacentHTML('beforeend', festSky(sky)); document.body.dataset.sky = sky; }
  if (activeTab === 'today') renderToday();
  if (activeTab === 'cycle') renderCycle();
  if (activeTab === 'progress') renderProgress();
  if (activeTab === 'program') renderProgram();
  if (activeTab === 'settings') renderSettings();
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === activeTab));
}

/* ===================== TODAY ===================== */
/* Ramp-up sets (spec §3): 1–2 lighter feel sets before the big lifts.
   Idiot-proof rendering: compute real kg from today's typed weight,
   falling back to the last logged weight; round to 2.5 kg plates. */
function rampWeights(e, last) {
  const base = parseFloat(e.sets && e.sets[0] && e.sets[0].w) || parseFloat(e.weight) || (last && parseFloat(last.weight)) || null;
  if (!base) return null;
  const round = w => Math.max(2.5, Math.round(w / 2.5) * 2.5);
  return [round(base * 0.5), round(base * 0.75)];
}
function rampLabelText(r, rw) {
  const reps = r === 0 ? '6 easy reps' : '5 smooth reps';
  const frac = r === 0 ? 'half' : 'about ¾';
  return `Warm-up set ${r + 1} · ${rw ? '≈' + rw[r] + ' kg' : frac + ' of your working weight'} × ${reps}`;
}
function exRowHTML(e, i, day) {
  const meta = exMeta(day, e.name) || exMeta(day, Object.keys(current.swaps).find(k => current.swaps[k] === e.name) || '');
  const origName = Object.keys(current.swaps).find(k => current.swaps[k] === e.name);
  const baseMeta = origName ? exMeta(day, origName) : meta;
  const isDist = !!(meta && meta.dist);
  const last = lastPerf(e.name, viewDate);
  const lastTxt = last ? `Last: ${last.weight ? esc(last.weight) + ' kg' : ''}${last.weight && last.reps ? ' × ' : ''}${last.reps ? esc(last.reps) + (isDist ? ' m' : '') : ''} · ${esc(shortDate(last.date))}` : '';
  const bw = isBodyweight(e.name);
  const unit = isDist ? 'm' : (/sec/i.test(e.scheme) ? 'sec' : (/breath/i.test(e.scheme) ? 'breaths' : 'reps'));
  // "go heavier" hints follow the same rule as the nudge: never in period week, on
  // course days, after the evening tablet, or in the softer weeks
  const owned = ownedLastTime(e.name, e.scheme, viewDate) && !(meta && meta.tag === 'core') && !bw && goHeavierOk(viewDate) && !gentleMode(viewDate);
  const core = ((baseMeta && baseMeta.tag === 'core') || (meta && meta.tag === 'core')) && goHeavierOk(viewDate) && !gentleMode(viewDate) ? coreReady(e.name, e.scheme, viewDate) : '';
  const hasCues = meta && (meta.cues || meta.note || meta.rest || meta.avoid);
  const doneKey = viewDate + '|' + e.name;
  const collapsed = e.done && !openDone.has(doneKey) && justDone !== doneKey;
  const best = e.weight ? ` · ${esc(e.weight)} kg${e.reps ? ' × ' + esc(e.reps) : ''}` : (e.reps ? ` · ${esc(e.reps)} ${unit}` : '');
  // Don't offer an alternative that's already in today's session (same name → broken logging).
  const sessionNames = new Set((current.ex || []).map(x => x.name));
  const altList = (baseMeta && baseMeta.alts || []).filter(a => !(sessionNames.has(a.name) && a.name !== e.name));
  const hasAlts = altList.length > 0;
  const rw = (meta && meta.ramp) ? rampWeights(e, last) : null;
  const rampRows = (meta && meta.ramp) ? [0, 1].map(r => {
    const on = (current.ramp[e.name] || [])[r];
    return `
      <div class="ramp-row ${on ? 'done' : ''}">
        <button class="check mini-check" data-action="toggle-ramp" data-name="${esc(e.name)}" data-i="${r}" aria-label="Warm-up set ${r + 1} done">${on ? '✓' : ''}</button>
        <span class="ramp-label" data-r="${r}">${esc(rampLabelText(r, rw))}</span>
      </div>`;
  }).join('') + `<div class="ramp-note">These two don't count — they just switch the muscle on. Your real sets start below 👇</div>` : '';
  const ls = lastSets(e.name, viewDate);
  const setRows = (e.sets || []).map((s, si) => {
    const pw = ls && ls.sets[si] ? ls.sets[si].w : '';
    const pr = ls && ls.sets[si] ? ls.sets[si].r : '';
    return `
      <div class="set-row ${s.done ? 'done' : ''} ${bw ? 'bw' : ''}">
        <span class="set-no">Set ${si + 1}</span>
        ${bw ? '' : `<input class="mini" inputmode="decimal" placeholder="${pw ? esc(pw) : 'kg'}" value="${esc(s.w)}" data-action="set-field" data-field="w" data-i="${i}" data-s="${si}" aria-label="Set ${si + 1} kg"><span class="setx">×</span>`}
        <input class="mini" inputmode="text" placeholder="${pr ? esc(pr) : unit}" value="${esc(s.r)}" data-action="set-field" data-field="r" data-i="${i}" data-s="${si}" aria-label="Set ${si + 1} ${esc(unit)}">
        <button class="check" data-action="toggle-set" data-i="${i}" data-s="${si}" aria-label="Set ${si + 1} done">${s.done ? '✓' : ''}</button>
      </div>`;
  }).join('');
  return `
    <div class="ex-row ${e.done ? 'done' : ''} ${collapsed ? 'collapsed' : ''}">
      ${rampRows}
      <div class="top">
        <div class="ex-main" ${collapsed ? `data-action="open-done" data-key="${esc(doneKey)}" role="button" aria-expanded="false"` : hasCues ? `data-action="toggle-cues"` : ''}>
          <div class="ex-name">${esc(e.name)}${hasCues ? ' <span class="info-dot">ⓘ</span>' : ''}</div>
          <div class="ex-scheme">${esc(e.scheme)}${meta && meta.rest ? ` · rest ${esc(meta.rest)}` : ''}</div>
          ${lastTxt ? `<div class="ex-last">${lastTxt}</div>` : ''}
          ${collapsed ? `<div class="ex-done-sum">✓ All ${(e.sets || []).length} sets done${best} · tap to open</div>` : ''}
          ${owned ? `<div class="nudge">🏆 Owned last time — add 1–2 reps <b>or</b> 2.5 kg. One, not both.</div>` : ''}
          ${core ? `<div class="nudge">🏆 Owned last time — ${core === 'more' ? (unit === 'sec' ? 'add 5 sec a set.' : 'add 1–2 slow reps a set.') : (bw || unit === 'sec' ? 'try a tougher version from ⇄, or keep it right here.' : 'go up one small weight, back to 12 reps.')}</div>` : ''}
        </div>
        ${hasAlts ? `<button class="swap-btn" data-action="toggle-swaps" title="Swap — for variety, or if a machine's taken / you can't set it up" aria-label="Swap exercise">⇄</button>` : ''}
      </div>
      <div class="set-list">
        ${setRows}
        ${(e.sets || []).length > 1 ? `<button class="copy-sets" data-action="copy-sets" data-i="${i}">↓ copy set 1 to all</button>` : ''}
        ${e.done ? `<button class="copy-sets" data-action="close-done" data-key="${esc(doneKey)}">▴ Tuck it away</button>` : ''}
      </div>
      ${hasCues ? `
      <div class="ex-cues">
        ${meta.note ? `${esc(meta.note)}<br>` : ''}
        ${meta.cues ? `<b>Form</b><ul>${meta.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
        ${meta.avoid ? `<span class="avoid">☝️ ${esc(meta.avoid)}</span>` : ''}
      </div>` : ''}
      ${hasAlts ? `
      <div class="ex-swaps">
        <div class="swap-safety">🤝 Machine taken, or plates stuck? <b>Never wrestle plates alone</b> — ask gym staff or another lifter, everyone does it. Setup feels heavy or off? Don't force it — just swap below. 💛</div>
        <div class="swap-head"><b>Swap it out 🔁</b><span class="swap-legend">💗 same job · 🔄 a fun twist — your call</span></div>
        ${altList.map(a => `<button class="chip-toggle ${e.name === a.name ? 'on' : ''}" data-action="swap-pick" data-orig="${esc(origName || e.name)}" data-alt="${esc(a.name)}" title="${esc(tagTitle(a.tag, a.note))}">${a.tag ? a.tag + ' ' : ''}${esc(a.name)} · ${esc(a.scheme)}</button>`).join('')}
        ${origName ? `<button class="chip-toggle" data-action="swap-pick" data-orig="${esc(origName)}" data-alt="">↩ back to ${esc(origName)}</button>` : ''}
        <button class="chip-toggle pain" data-action="pain-swap" data-orig="${esc(origName || e.name)}">🚫 This one hurts — swap for good</button>
        <div class="swap-tip">🔄 swaps train it a little differently — lovely for variety. To watch a number climb cleanly, keep one “main” and rotate the rest in. 💛</div>
      </div>` : ''}
    </div>`;
}

function tickListHTML(items, stateArr, action) {
  return items.map((p, i) => `
    <div class="ex-row small ${stateArr[i] ? 'done' : ''}">
      <div class="top">
        <button class="check" data-action="${action}" data-i="${i}" aria-label="Done">${stateArr[i] ? '✓' : ''}</button>
        <div class="ex-main">
          <div class="ex-name">${esc(p.name)}</div>
          <div class="ex-scheme">${esc(p.scheme)}</div>
          ${p.hint ? `<div class="ex-last">${esc(p.hint)}</div>` : ''}
        </div>
      </div>
    </div>`).join('');
}

function nowTimeLabel(d) { d = d || new Date(); let h = d.getHours(); const m = String(d.getMinutes()).padStart(2, '0'); const ap = h < 12 ? 'am' : 'pm'; h = h % 12 || 12; return `${h}:${m}${ap}`; }

/* ---------- recovery easing ----------
   [INTERNAL] For ~10 wks from careStart the app quietly eases: gentler effort
   hint, no PB nudges, no volume-bump prompt. The UI never says why. */
const CARE_EASE_DAYS = 70;     // ~wk 10: easing ends
function careDay(iso) { return state.careStart ? daysBetween(state.careStart, iso || todayISO()) : Infinity; }
function recovering(iso) { return careDay(iso) < CARE_EASE_DAYS; }
const EASE_BACK_DAYS = 34;    // ~5 wks (council v2: physio + detraining + psych converged on 5-wk window for long gaps)
/* Easing back in after a break (the break toggle, or a manual "ease back in" tap) —
   same gentle treatment as recovering(): softer effort hint, no PB/volume-bump
   nudges. Never says why beyond "easing back in". */
function easingBack(iso) { return !!(state.easeBackUntil && (iso || todayISO()) <= state.easeBackUntil); }
function gentleMode(iso) { return recovering(iso) || easingBack(iso) || inReturnMode(iso) || (afterEveningTablet(iso) && tabletSettling()); }
/* [INTERNAL] Evening tablet at ~5:45 pm. "After the tablet" starts at the time
   it's ticked (or 5 pm if not yet). Evenings then get a bike finisher,
   no PB nudges and upper-body days first; the softer effort cue only applies during
   the first TABLET_SETTLE_DAYS. Reads state, never `current` (called while building it). */
function timeLabelMinutes(label) {
  const m = /^(\d{1,2}):(\d{2})(am|pm)$/i.exec(label || '');
  if (!m) return null;
  return ((+m[1] % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0)) * 60 + +m[2];
}
function afterEveningTablet(iso) {
  if ((iso || todayISO()) !== todayISO()) return false;
  if (!activeSupps().some(s => s.key === 'evetab')) return false;
  const now = new Date();
  const tick = timeLabelMinutes(((state.logs[todayISO()] || {}).suppTimes || {}).evetab);
  return tick !== null ? now.getHours() * 60 + now.getMinutes() >= tick : now.getHours() >= 17;
}
// Weekday lunch hour (11am–1pm, Mon–Fri) → the trimmed ~40-min session by default; the full one is one tap away
function lunchExpress(iso) {
  if ((iso || todayISO()) !== todayISO()) return false;
  const now = new Date(), wd = now.getDay(), h = now.getHours();
  return wd >= 1 && wd <= 5 && h >= 11 && h < 13;
}
function tabletSettling() {
  const first = Object.keys(state.logs).sort().find(d => (state.logs[d].supps || []).includes('evetab'));
  const since = first && first < TABLET_SINCE_FALLBACK ? first : TABLET_SINCE_FALLBACK;
  return daysBetween(since, todayISO()) < TABLET_SETTLE_DAYS;
}
function startEaseBack() { state.easeBackUntil = addDays(todayISO(), EASE_BACK_DAYS); }

/* ---------- Return Mode ----------
   Council v2 (Nov 2026): after ~45+ days away, the regular Today tab reads as
   a dashboard of "what you abandoned." Return Mode replaces it with a single
   soft card (3 chips: Walk / Stretch / Rest) and suppresses the continuity-coded
   surfaces (PB Hall, forecasts, date strip, deload banner, stale cycle chip,
   lingering birthday mode). A "show full day" tap reveals the normal
   Today for that session — never gated, just default-collapsed.
   Threshold: 45 days (kindness reviewer's gentler line).
   Auto-ends when: easeBackUntil expires (5 wks of logging), OR it's dismissed
   from Settings. */
const RETURN_MODE_DAYS = 45;
// Movement, not just any log: ticking pills or a symptom doesn't mean training is back
// to training, so it mustn't end Return Mode or hide the welcome-back offer.
function isActivity(l) {
  return !!l && (isSession(l) || (!!l.day && (l.completed || l.chosen)) || !!l.cardioBonus);
}
function lastActivityBefore(iso) {
  const days = Object.keys(state.logs).filter(d => d < iso && isActivity(state.logs[d])).sort();
  return days[days.length - 1] || null;
}
function daysSinceLastActivity() {
  // Look at logs BEFORE today — otherwise tapping a Return Mode chip immediately
  // leaves the gentle re-entry UI by making today "the most recent log".
  const today = todayISO();
  const last = lastActivityBefore(today);
  if (!last) return null;  // never moved with the app → not a "return", a first-start
  return daysBetween(last, today);
}
function inReturnMode(iso) {
  if (iso && iso !== todayISO()) return false;  // only applies to Today
  const gap = daysSinceLastActivity();
  return gap !== null && gap >= RETURN_MODE_DAYS;
}
function returnModeExpandedToday() { return state.returnModeExpandedOn === todayISO(); }
function suppOn(s) { return !state.suppsOff[s.key]; }
/* [INTERNAL] Period-inducing course, as prescribed — a period usually follows within
   a week of the last tablet. Course length (or every day) + once/twice daily are
   set in Settings. Keys ptab1/ptab2 live in log.supps. */
function periodTabInfo(iso) {
  const p = state.periodTab;
  if (!p || !p.start) return null;
  const day = daysBetween(p.start, iso || todayISO()) + 1;
  if (day < 1) return null;
  if (p.len && day > p.len) return { done: true, daysSinceEnd: day - p.len };
  return { active: true, day, len: p.len, perDay: p.perDay === 2 ? 2 : 1 };
}
function activeSupps() { return SUPPLEMENTS.filter(suppOn); }
/* Daily care — supplement/pill tracker, grouped by evidence-based timing.
   On-device only: no background notifications, so it shows what's due "now"
   and offers exact alarm times to set once. */
// Add N minutes to a "h:mmam/pm" label. Returns the same format, or '' on parse fail.
function addMinutesToTimeLabel(label, addMin) {
  if (!label) return '';
  const m = /^(\d{1,2}):(\d{2})(am|pm)$/i.exec(label);
  if (!m) return '';
  let h = +m[1] % 12; if (m[3].toLowerCase() === 'pm') h += 12;
  const d = new Date(); d.setHours(h, +m[2] + addMin, 0, 0);
  return nowTimeLabel(d);
}

/* Headache details — only shown while the Headache chip is on. */
function haChipsHTML(f) {
  const spec = HEADACHE_FORM[f];
  const val = (current.headache || {})[f];
  return `<div class="section-label">${esc(spec.label)}</div><div class="chips">${spec.opts.map(o => {
    const [v, label] = Array.isArray(o) ? o : [o, o];
    const on = spec.multi ? (val || []).includes(v) : val === v;
    return `<button class="chip-toggle ${on ? 'on' : ''}" data-action="ha" data-f="${f}" data-v="${esc(v)}">${esc(label)}</button>`;
  }).join('')}</div>`;
}
function headachePanelHTML() {
  const h = current.headache || {};
  const tookSomething = (h.meds || []).some(m => m !== 'Nothing');
  const checkIn = (h.with || []).some(w => HEADACHE_CHECK_IN.includes(w));
  const moreFilled = HEADACHE_MORE.some(f => Array.isArray(h[f]) ? h[f].length : h[f]);
  return `<div class="ha-panel">
      <div class="ha-head">🤍 About this headache<span>All optional — a quick record for your doctor</span></div>
      ${HEADACHE_MAIN.map(haChipsHTML).join('')}
      ${tookSomething ? haChipsHTML('helped') : ''}
      ${checkIn ? `<p class="ha-note">New or different from your usual headaches? Give your doctor a call the same day — always worth it. 💛</p>` : ''}
      <details class="ha-more" ${moreFilled ? 'open' : ''}><summary>More details ›</summary>${HEADACHE_MORE.map(haChipsHTML).join('')}</details>
      <div class="section-label">Anything else</div>
      <textarea class="notes" rows="2" data-action="ha-notes" placeholder="e.g. started at my desk, eased after a nap and water…">${esc(h.notes || '')}</textarea>
    </div>`;
}

function dailyCareHTML(isToday) {
  const active = activeSupps();
  const pt = periodTabInfo(viewDate);
  if (!active.length && !(pt && (pt.active || pt.done))) return '';
  const taken = current.supps || [];
  const hr = isToday ? new Date().getHours() : -1;
  // 5–8 pm: the 5:45 tablet slot is "now" until it's ticked
  const tabletDue = active.some(s => s.key === 'evetab') && !taken.includes('evetab') && hr >= 17 && hr < 20;
  const nowSlot = hr < 0 ? '' : (hr < 11 ? 'morning' : tabletDue ? 'tablet' : hr < 20 ? 'meal' : 'evening');
  const times = current.suppTimes || {};
  let html = `<div class="card care-card"><h2>Daily care 💊<span class="sub">Tap each as you take it — it saves the time too ✓</span></h2>`;
  // Iron traffic-light — SA nutritionist F + Endo D convergence: dairy/tea/coffee/calcium
  // within ~90 min slashes iron absorption. Named times, no shame.
  if (taken.includes('iron') && times.iron) {
    const clearUntil = addMinutesToTimeLabel(times.iron, 90);
    if (clearUntil) html += `<div class="iron-window">🫖 Hold off tea, milk & yogurt until <b>~${esc(clearUntil)}</b> so today's iron actually lands.</div>`;
  }
  if (inPeriod(viewDate) && !state.suppsOff.iron) {
    html += `<div class="care-cycle">🍓 Period week — iron matters extra now. Pair it with a vitamin-C food (orange, lemon, tomato) and an iron-rich plate: chicken thigh, or spinach with a squeeze of lemon.</div>`;
  }
  CARE_SLOTS.forEach(slot => {
    const items = active.filter(s => s.slot === slot.key);
    if (!items.length) return;
    const now = slot.key === nowSlot;
    html += `<div class="care-slot ${now ? 'now' : ''}">
      <div class="care-when">${slot.icon} ${esc(slot.label)}${now ? ' <b>· now</b>' : ''}</div>
      <div class="chips">${items.map(s => { const on = taken.includes(s.key); return `<button class="chip-toggle habit ${on ? 'on' : ''}" data-action="supp" data-k="${esc(s.key)}" title="${esc(s.why)}">${s.emoji} ${esc(s.name)}${on ? ` <span class="t-time">✓${times[s.key] ? ' ' + esc(times[s.key]) : ''}</span>` : ''}</button>`; }).join('')}</div>
      ${now ? `<div class="care-tip">${esc(slot.tip)}</div>` : ''}
    </div>`;
  });
  if (pt && pt.active) {
    const doses = pt.perDay === 2 ? [['ptab1', '🌸 Morning'], ['ptab2', '🌸 Night']] : [['ptab1', '🌸 Course tablet']];
    // from 10 pm the 10:30 tablet is "now" until it's ticked
    const courseDue = hr >= 22 && !taken.includes(pt.perDay === 2 ? 'ptab2' : 'ptab1');
    html += `<div class="care-slot ${courseDue ? 'now' : ''}">
      <div class="care-when">🌸 Period course · ${pt.len ? `day ${pt.day} of ${pt.len}` : 'every day'} · 10:30 pm${courseDue ? ' <b>· now</b>' : ''}</div>
      <div class="chips">${doses.map(([k, label]) => { const on = taken.includes(k); return `<button class="chip-toggle habit ${on ? 'on' : ''}" data-action="supp" data-k="${k}">${esc(label)}${on ? ` <span class="t-time">✓${times[k] ? ' ' + esc(times[k]) : ''}</span>` : ''}</button>`; }).join('')}</div>
      <div class="care-tip">${pt.len ? 'Same time each day, the way your doctor showed you. Your period usually comes within a week of the last one. 🌸' : 'Same time each day, the way your doctor showed you. 🌸'}</div>
    </div>`;
  } else if (pt && pt.done && pt.daysSinceEnd <= 14 && !state.periods.some(pr => pr.start >= state.periodTab.start)) {
    html += pt.daysSinceEnd <= 7
      ? `<div class="care-cycle">🌸 Course done — your period usually arrives within a week of the last tablet. Log it in Cycle when it does.</div>`
      : `<div class="care-cycle">🌸 No period yet? That's okay — worth a quick message to your doctor.</div>`;
  }
  // all of today's doses ticked (the teas are rituals, so they don't count)
  const doses = active.filter(s => s.slot !== 'sips').map(s => s.key).concat(pt && pt.active ? (pt.perDay === 2 ? ['ptab1', 'ptab2'] : ['ptab1']) : []);
  if (doses.length && doses.every(k => taken.includes(k))) html += `<div class="care-done">All your care is done for today — proud of you&nbsp;💗</div>`;
  if (festival(viewDate)?.key === 'ramadan') html += `<div class="care-cycle">🌙 Ramadan: on fasting days, daytime doses move into the night, between iftar and suhoor. Check the new times with your doctor (the 5:45 tablet especially), then reset your alarms.</div>`;
  const alarms = CARE_ALARMS.filter(([, , k]) => !k || [].concat(k).some(key => active.some(s => s.key === key)));
  if (pt && pt.active) alarms.push([pt.perDay === 2 ? 'morning & 10:30 pm' : '10:30 pm', `Course tablet — ${pt.len ? `day ${pt.day} of ${pt.len}` : 'every day'}`]);
  html += `<details class="care-guide"><summary>Best times &amp; phone alarms ⏰</summary>
    <p class="hint" style="margin-top:8px">This app lives fully on your phone, so it can't buzz you on its own — the surest nudge is to set these as alarms once in your Clock app 💛</p>
    <div class="alarm-list">${alarms.map(([t, d]) => `<div class="alarm-row"><b>${esc(t)}</b><span>${esc(d)}</span></div>`).join('')}</div>
    <p class="care-foot">${esc(CARE_NOTE)}</p>
  </details></div>`;
  return html;
}

function renderToday() {
  reloadCurrent();
  const isToday = viewDate === todayISO();
  const info = cycleInfo(viewDate);
  const week = current.week;
  const day = current.day;
  const phase = info ? PHASES[week] : null;
  const L = Math.max(avgCycleLen(), info ? info.day : 0);
  const onPeriod = inPeriod(viewDate);
  const parts = [];

  // hero
  const chip = info ? `
      <button class="cycle-chip" data-action="goto-cycle">
        <div class="emo">${phase.emoji}</div>
        <div class="t">
          <b>Week ${week} · ${esc(phase.phase)}${info.held ? ' · long cycle, normal training' : ''}</b>
          <span>Cycle day ${info.day} · ${esc(phase.goal)}</span>
          <div class="bar"><i style="width:${Math.min(100, Math.round(info.day / L * 100))}%"></i></div>
        </div>
        <div class="arrow">›</div>
      </button>`
    : '';  // no period logged yet → no redundant prompt (it's logged in the Cycle tab)
  const inReturn = inReturnMode(viewDate);
  const returnExpanded = inReturn && returnModeExpandedToday();
  // Return Mode suppresses: stale cycle chip (if period log >45d old), birthday countdown debris, date-strip scroll.
  // Kept: hero greeting, Muneer note (via special pool), Return Mode card itself.
  const chipSuppressed = inReturn && info && info.day > 45;  // cycle chip is stale
  const chipFinal = chipSuppressed ? '' : chip;
  const bd = isToday && !inReturn ? birthdayInfo() : null;  // kill lingering birthday debris in Return Mode
  const heroClass = bd && bd.inWindow ? 'hero birthday' : 'hero';
  // a festival's main day: the greeting becomes the headline, shimmering (its emoji stays outside the shimmer)
  const fMain = isToday && !(bd && bd.isToday) && festival()?.n === 0 ? FEST_HI[festival().key] : '';
  const heroTitle = bd && bd.isToday
    ? `Happy birthday, ${esc(state.name)} 🎂💕`
    : fMain ? `<span class="fest-hi">${esc(fMain.replace(/ \S+$/, ''))}</span>&nbsp;${esc(fMain.split(' ').pop())}`
    : (isToday ? `Hi ${esc(state.name)} 💕` : esc(prettyDate(viewDate)));
  // Hero chip copy by position in the birthday week
  let bdayCountdownText = '';
  if (bd && bd.inWindow && !bd.isToday) {
    if (bd.daysUntil > 0) {
      bdayCountdownText = `🎂 ${bd.daysUntil === 1 ? 'Tomorrow is your birthday' : bd.daysUntil + ' days until your birthday'} — the whole week is yours 💐`;
    } else if (bd.dayAfter) {
      bdayCountdownText = '💐 Birthday glow still on — hope yesterday was gentle and full of love.';
    } else if (bd.afterglow) {
      // Days -2 to -6 — soft "still your week" copy
      const d = Math.abs(bd.daysUntil);
      bdayCountdownText = `✨ Still your birthday week — ${d === 2 ? 'two days in' : d + ' days in'}, keep soaking it up 💐`;
    }
  }
  const bdayCountdown = bdayCountdownText ? `<div class="bday-countdown">${bdayCountdownText}</div>` : '';
  parts.push(`
    <div class="${heroClass}">
      ${bd && bd.inWindow ? '<div class="confetti" aria-hidden="true"></div>' : ''}
      ${isToday && season() ? seasonArt(viewDate) : ''}
      <div class="brand">SwoleSammy</div>
      <h1>${heroTitle}</h1>
      <div class="date">${isToday ? esc(prettyDate(viewDate)) + (season() && !fMain ? ' · ' + seasonLine(viewDate).replace(/ /g, '\u00a0') : '') : 'Viewing another day'}</div>
      ${bdayCountdown}
      ${chipFinal}
    </div>`);

  // Birthday day-of: dedicated full-width letter card right under the hero.
  // Pregnancy guard still wins (checks run after), but this surfaces for everything else.
  if (bd && bd.isToday && !state.pregnant && !state.onBreak) {
    parts.push(`
      <div class="card birthday-card">
        <div class="bday-emoji">🎂💐🎉</div>
        <h2>It's your day, Sammy 💕</h2>
        <p>No workout pressure, no RIR targets, no streaks to chase — today is pure celebration. Pick anything from the menu if you want to move, or pick nothing at all. The app, the weights, and I will all be right here tomorrow.</p>
        <p>You deserve <b>cake, nap, kindness, and whatever makes you smile</b> — in any order, as many times as you like. 💐</p>
        <span class="sig">— Jaan(War) 🐯💌</span>
      </div>`);
  }

  // New Year letter, 1–3 Jan 2027, until it's tucked away
  if (isToday && viewDate <= '2027-01-03' && viewDate >= '2027-01-01' && state.nyWish !== '2027') {
    parts.push(`
      <div class="card birthday-card ny-card">
        <div class="bday-emoji">🎆💕✨</div>
        <h2>Happy New Year, Jaan</h2>
        <p>2026 was my favourite year so far, because it had you in it. Thank you for every laugh, every hug, and every time you showed up for yourself, even on the hard days. I'm so proud of you.</p>
        <p>Here's to <b>2027: more adventures, more laughs, more us</b>. I love you. 💕</p>
        <span class="sig">— Jaan(War) 🐯💌</span>
        <button class="primary" data-action="ny-wish">Love you too 💕</button>
      </div>`);
  }

  // pregnancy guard (spec §8): pause all programming with a warm handover
  if (state.pregnant) {
    parts.push(`
      <div class="card offer-card" style="text-align:center">
        <span style="font-size:40px">🤍</span>
        <h2 style="margin-top:8px">A new chapter</h2>
        <p class="hint">This chapter needs a real-life professional — talk to your doctor about training, and we'll be right here after 💛</p>
        <p class="hint">Everything you've built is saved and waiting. Gentle walks and rest are always yours.</p>
      </div>`);
    $('#tab-today').innerHTML = parts.join('');
    return;
  }

  // on a break: a self-chosen pause, for any reason — travel, sick, life. No nudges while it's on.
  if (state.onBreak) {
    parts.push(`
      <div class="card offer-card" style="text-align:center">
        <span style="font-size:40px">🤍</span>
        <h2 style="margin-top:8px">Taking a breather</h2>
        <p class="hint">However long you need — nothing here is keeping score. Everything's saved and waiting for you.</p>
        <button class="primary" data-action="break-off">I'm back 💪</button>
      </div>`);
    $('#tab-today').innerHTML = parts.join('');
    return;
  }

  // RETURN MODE: 45+ days since the last movement logged. Replace Today with one soft card.
  // A "show full day" tap reveals the rest (that choice sticks for today only).
  if (inReturn && !returnExpanded) {
    const picked = (current.completed || current.chosen) ? current.day : null;
    parts.push(`
      <div class="card return-card">
        <div class="return-mark">🤍</div>
        <h2>Hey. Glad you opened this.</h2>
        <p class="hint">It's been a while — and that's okay. No catching up, no plan to follow today. Just pick what feels right in this moment.</p>
        <div class="return-chips">
          <button class="return-chip ${picked === 'walk' ? 'on' : ''}" data-action="return-walk">🚶‍♀️<span>${picked === 'walk' ? 'A walk today — lovely 💛' : 'A gentle walk'}</span></button>
          <button class="return-chip ${picked === 'stretch' ? 'on' : ''}" data-action="return-stretch">🌙<span>A couple of stretches</span></button>
          <button class="return-chip ${picked === 'cycle-rest' ? 'on' : ''}" data-action="return-rest">🤍<span>${picked === 'cycle-rest' ? "Today's rest counts 💛" : 'Just resting today'}</span></button>
        </div>
        <button class="link-btn return-expand" data-action="return-expand">show full day ›</button>
        <button class="link-btn return-expand" data-action="return-headache">🤍 log a headache</button>
      </div>`);
    // Soft Muneer note — only surfaces in Return Mode. Pulls from the regular muneer pool
    // but we give it a dedicated warm frame so it reads as "a note from him for this moment".
    const muneerForReturn = pickReturnMuneer();
    if (muneerForReturn) {
      parts.push(`
        <div class="card return-muneer">
          <div class="mark">💌</div>
          <p>${esc(muneerForReturn)}</p>
          <span class="sig">— Jaan(War) 🐯</span>
        </div>`);
    }
    // daily pills don't pause when training does
    parts.push(dailyCareHTML(isToday));
    $('#tab-today').innerHTML = parts.join('');
    return;
  }

  // quote / message
  if (!currentQuote) currentQuote = dailyContent();
  parts.push(quoteCardHTML(currentQuote));

  // date strip
  parts.push(`
    <div class="datestrip">
      <button class="ds-arrow" data-action="prev-day" aria-label="Previous day">‹</button>
      <button class="ds-mid" data-action="goto-today">${isToday ? 'Today' : `${esc(shortDateW(viewDate))} · <span class="back">back to today</span>`}</button>
      <button class="ds-arrow" data-action="next-day" aria-label="Next day">›</button>
    </div>`);

  // ---- proactive cards (max a couple, all kind) ----
  // morning light — highest-leverage circadian nudge, only in the morning window
  if (isToday) {
    const h = new Date().getHours();
    if (current.morningLight) {
      if (h < 12) parts.push(`<div class="phase-note"><span>☀️</span><span>${esc(MORNING_LIGHT.done)}</span></div>`);
    } else if (h >= 5 && h < 11) {
      parts.push(`
        <div class="card offer-card">
          <h2>${esc(MORNING_LIGHT.title)}</h2>
          <p class="hint">${esc(MORNING_LIGHT.body)}</p>
          <button class="primary" data-action="morning-light">${esc(MORNING_LIGHT.cta)}</button>
        </div>`);
    }
  }
  // (After-dinner wander moved to Plan tab · Sleep section — one-line practice,
  //  not a daily nudge, per user feedback: don't add proactive cards here.)
  // Recheck proactive removed per user request — the doctor is the doctor,
  // the app shouldn't nag the lab booking.
  // period day 1–2: rest is the right call (spec §7)
  if (info && info.day <= 2 && onPeriod && day !== 'cycle-rest' && isToday) {
    parts.push(`
      <div class="card offer-card">
        <h2>🌙 Day ${info.day} is the hardest</h2>
        <p class="hint">Rest today — you've earned it. Heat on the belly or back, water nearby, regular meals, a cosy evening. That IS the program today.</p>
        <button class="primary" data-action="cycle-rest">Take a cycle rest 🌙 — counts fully</button>
      </div>`);
    if (promptAvailable('painInfo')) {
      parts.push(`<div class="phase-note"><span>💛</span><span>If period pain regularly flattens you, that's common — and very treatable. Worth mentioning to your doctor sometime, no rush. <button class="link-btn" data-action="prompt-accept" data-id="painInfo">ok 💛</button></span></div>`);
    }
  }
  // welcome back after a break (≥14 days) — zero guilt, cap at once per gap
  const lastLogged = lastActivityBefore(todayISO());
  const welcomeBackShownFor = state.welcomeBackShownFor;
  if (isToday && lastLogged && daysBetween(lastLogged, todayISO()) >= 14 && !easingBack() && welcomeBackShownFor !== lastLogged) {
    state.welcomeBackShownFor = lastLogged; save();
    parts.push(`
      <div class="card offer-card">
        <h2>Welcome back 💛</h2>
        <p class="hint">Fresh start, zero guilt. Go about 20% lighter than your old numbers for the next few weeks — strength comes back fast, and it comes back happier.</p>
        <button class="primary" data-action="ease-back">Ease back in 🌸</button>
      </div>`);
  }
  // evolution engine prompt (one at a time, always optional)
  const prompt = isToday ? pickEvolutionPrompt() : null;
  if (prompt) {
    parts.push(`
      <div class="card offer-card">
        <h2>${prompt.emoji} ${esc(prompt.title)}</h2>
        <p class="hint">${esc(prompt.body)}</p>
        <button class="primary" data-action="prompt-accept" data-id="${prompt.id}">${esc(prompt.accept)}</button>
        ${prompt.later ? `<button class="ghost-btn" data-action="prompt-later" data-id="${prompt.id}">${esc(prompt.later)}</button>` : ''}
      </div>`);
  }

  // phase note
  if (phase) parts.push(`<div class="phase-note"><span>${phase.emoji}</span><span><b>${esc(phase.goal)}.</b> ${esc(phase.note)}</span></div>`);
  // deload banner
  if (state.deloadUntil && viewDate <= state.deloadUntil) {
    parts.push(`<div class="phase-note"><span>🕊️</span><span><b>Deload week.</b> Everything about 40% lighter, smooth and easy. You come back stronger — that's the whole trick.</span></div>`);
  }
  // easing back in after a break
  if (easingBack(viewDate)) {
    parts.push(`<div class="phase-note"><span>🌸</span><span><b>Easing back in.</b> Go about 20% lighter than your old numbers — strength comes back fast, and it comes back happier.</span></div>`);
  }
  if (festival(viewDate)?.key === 'ramadan' && typeof day === 'number')
    parts.push(`<div class="phase-note"><span>🌙</span><span><b>Fasting today?</b> Train light, or after iftar with water first — and leave an extra rep or two in the tank. Every session still counts.</span></div>`);
  // DOMS onboarding (first ~2 weeks of training)
  const sCount = sessionDates().filter(d => d < viewDate).length; // earlier days only, so the note never pops in or out mid-session and shoves the sets
  if (isToday && sCount >= 1 && sCount <= 6 && typeof day === 'number') {
    parts.push(`<div class="phase-note"><span>🫶</span><span><b>New-muscle soreness is normal</b> — it peaks a day or two after and fades. Mildly sore: train, movement helps. Can't-sit-down sore: extra rest day + a little lighter next time.</span></div>`);
  }

  // ---- Workout picker — ALWAYS visible (spec §5 ★ free choice always) ----
  // Any workout, any time, period or not. The app suggests; the choice is yours.
  const pickerHTML = `
      <div class="session-pick">
        <label for="day-pick">Choose any workout — your call 💗</label>
        <select id="day-pick" data-action="set-day" class="select">
          ${[1, 2, 3, 4].map(d => `<option value="${d}" ${day === d ? 'selected' : ''}>Day ${d} · ${DAY_TITLES[d]}</option>`).join('')}
          <option value="gentle-A" ${day === 'gentle-A' ? 'selected' : ''}>Gentle Session A · short & sweet</option>
          <option value="gentle-B" ${day === 'gentle-B' ? 'selected' : ''}>Gentle Session B · short & sweet</option>
          <option value="walk" ${day === 'walk' ? 'selected' : ''}>Gentle walk</option>
          <option value="stretch" ${day === 'stretch' ? 'selected' : ''}>Cramp-relief stretch</option>
          <option value="rest" ${day === 'rest' ? 'selected' : ''}>Rest · Recovery</option>
        </select>
      </div>`;

  // ---- Period Week Movement Menu (spec §7) — gentle SUGGESTIONS, never a lock ----
  if (week === 1 && onPeriod) {
    const nextGentle = state.gentleLast === 'A' ? 'B' : 'A';
    const tiers = [
      ['stretch', '🌙', 'In pain', 'Cramp-relief stretch · 8 min'],
      ['walk', '🚶‍♀️', 'Low but restless', 'Gentle walk · 15–30 min'],
      ['gentle-' + nextGentle, '🌤', 'Okay-ish', 'Gentle session ' + nextGentle],
    ];
    parts.push(`
      <div class="card">
        <h2>How are you feeling today?<span class="sub">Every option counts as showing up — no tier is better than another 💗</span></h2>
        <div class="tier-grid">
          ${tiers.map(([v, emo, t, s]) => `
            <button class="tier ${String(day) === v ? 'on' : ''}" data-action="menu-pick" data-day="${v}">
              <span class="emo">${emo}</span><b>${t}</b><span>${s}</span>
            </button>`).join('')}
        </div>
        <div class="free-choice-note">💪 Feeling good? You're the boss — pick any workout below. Go a little lighter than usual and listen to your body. 💗</div>
        ${pickerHTML}
      </div>`);
  } else {
    parts.push(pickerHTML);
  }

  // spacing nudge (spec §5): soft note when leg days stack — never blocks
  if (typeof day === 'number' && (day === 1 || day === 3)) {
    const prev = state.logs[addDays(viewDate, -1)];
    if (prev && typeof prev.day === 'number' && (prev.day === 1 || prev.day === 3) && (prev.completed || (prev.ex || []).some(e => e.done))) {
      parts.push(`<div class="phase-note"><span>🌶️</span><span>Back-to-back leg days are spicy — Day 2 instead? Your legs, your call. <button class="link-btn" data-action="menu-pick" data-day="2">Switch to Day 2</button></span></div>`);
    }
  }

  // adaptive offer — no need to confess a bad day to be offered care
  // (Psychologist G: 3+ sessions this week OR Monday auto-surfaces the lighter option)
  // 'Slept badly' covers groggy mornings (council v3) without a new symptom chip.
  const rough = (current.mood !== null && current.mood <= 1) || current.symptoms.some(s => ROUGH_SYMPTOMS.includes(s));
  const weekSessionCount = (() => { let n = 0; for (let i = 0; i < 7; i++) { const l = state.logs[addDays(todayISO(), -i)]; if (l && isSession(l)) n++; } return n; })();
  const isMonday = new Date(viewDate + 'T00:00:00').getDay() === 1;
  // Course days: energy can wobble — soft-surface the lighter option
  // (council v4: replaces the old luteal-week trigger, which assumed ovulation).
  const ptToday = periodTabInfo(viewDate);
  const courseOn = !!(ptToday && ptToday.active && ptToday.day <= 3);
  const autoOffer = isToday && !rough && (weekSessionCount >= 3 || isMonday || courseOn);
  if (typeof day === 'number' && (rough || autoOffer) && !current.lighter && !current.offerDismissed && week !== 1) {
    const hint = rough
      ? 'Rough days still count. Pick whatever feels kind:'
      : (courseOn ? 'Steady days — energy can wobble a little, so softer today is totally on the table:'
        : isMonday ? 'Fresh week — sometimes a softer start feels best. Totally your call:'
        : 'You\'ve been showing up all week — kind to yourself if you want it easier today:');
    parts.push(`
      <div class="card offer-card" id="adaptive-offer">
        <h2>Want today a little lighter? 💗</h2>
        <p class="hint">${esc(hint)}</p>
        <button class="primary" data-action="lighter">Same workout, one set less everywhere</button>
        <button class="ghost-btn" data-action="offer-gentle">Switch to a gentle session</button>
        <button class="link-btn" data-action="offer-no">I'm okay — full session 💪</button>
      </div>`);
  }
  // predictive: headache heads-up (water + iron), surfaced a day or two early from the logged pattern
  const headsUp = isToday ? headacheHeadsUp(viewDate) : null;
  if (headsUp) parts.push(`<div class="phase-note"><span>💧</span><span>Heads-up: headaches often visit you around cycle day ${headsUp.day} — likely in the next day or two. Front-loading water and an iron-rich meal today really helps. 🍋</span></div>`);
  // proactive: go-heavier nudge — earned from the logged lifts (a lift where every set
  // hit the top of the range last time), never from the calendar
  const roughToday = current.mood !== null && current.mood !== undefined && current.mood <= 1;
  const liftReady = (current.ex || []).some(e => ownedLastTime(e.name, e.scheme, viewDate));
  if (typeof day === 'number' && liftReady && goHeavierOk(viewDate) && !gentleMode(viewDate) && !roughToday && !rough) {
    parts.push(`<div class="overload" id="power-nudge">✨ Last time moved well — where a lift felt comfortable, today's a lovely day to go a little heavier. 💪</div>`);
  }

  // ---- render the day ----
  const plan = planFor(week, day, { lighter: current.lighter, evening: afterEveningTablet(viewDate), express: current.express });

  if (plan.type === 'rest') {
    parts.push(`
      <div class="card rest-card">
        <h2>🌙 ${REST_DAY.title}</h2>
        <ul class="rest-list">${REST_DAY.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
        <p class="hint" style="margin-top:10px">Smallest win available: one stretch from the Posture Reset below — 60 seconds, still counts. 💗</p>
      </div>`);
  } else if (plan.type === 'cycle-rest') {
    parts.push(`
      <div class="card rest-card">
        <h2>🌙 Cycle rest — a completed day</h2>
        <p class="hint">Resting on the hard days is the strong move. This day counts, fully.</p>
        <ul class="rest-list">
          <li>Heat pad or a warm shower 🫶</li>
          <li>Water + regular meals (they genuinely help the headaches)</li>
          <li>10–15 min gentle walk — only if it sounds nice</li>
          <li>A cosy evening, Jaan 👑</li>
        </ul>
      </div>`);
  } else if (plan.type === 'walk') {
    parts.push(`
      <div class="card rest-card">
        <h2>🚶‍♀️ Gentle walk</h2>
        <p class="hint">15–30 minutes, easy pace, outside if the sky cooperates. Movement + daylight = mood magic.</p>
      </div>`);
  } else if (plan.type === 'stretch') {
    parts.push(`
      <div class="card">
        <h2>🌙 ${CRAMP_RELIEF.title}<span class="sub">${esc(CRAMP_RELIEF.tip)}</span></h2>
        <div class="ex-list">${tickListHTML(CRAMP_RELIEF.items, current.stretch, 'toggle-stretch')}</div>
      </div>`);
  } else {
    // gentle or full workout
    if (plan.type === 'workout') {
      parts.push(`
        <div class="day-hero">
          <div class="micro">${esc(plan.hero.micro)}${plan.express ? ' · LUNCH EXPRESS ⚡' : ''}${current.lighter ? ' · LIGHTER 💗' : ''}</div>
          <div class="big">${esc(plan.hero.big)}<span>${esc(plan.hero.small)}</span></div>
          <div class="statement">${plan.tagline}</div>
          ${isToday && (current.express || lunchExpress(viewDate)) ? `<div class="chips">
            <button class="chip-toggle ${current.express ? 'on' : ''}" data-action="set-express" data-v="1" aria-pressed="${!!current.express}">⚡ Lunch version</button>
            <button class="chip-toggle ${current.express ? '' : 'on'}" data-action="set-express" data-v="0" aria-pressed="${!current.express}">💪 Full session</button>
          </div>` : ''}
        </div>`);
      if (plan.warmup) {
        parts.push(`
          <details class="card warmup-card">
            <summary>♨️ Warm-up</summary>
            <ul class="warmup-list">${plan.warmup.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
          </details>`);
      }
    } else {
      parts.push(`<div class="day-hero"><div class="micro">SHORT & SWEET</div><div class="big">GENTLE<span>DAY</span></div><div class="statement">Showing up softly still counts as <b>showing up</b>.</div></div>`);
    }

    parts.push(`<div class="card"><h2>${esc(plan.title || dayLabel(day))}</h2>`);
    if (!state.phase1 && plan.type === 'workout') parts.push(`<div class="rir-hint">${esc(gentleMode(viewDate) ? RIR_HINT_GENTLE : RIR_HINT)}</div>`);
    parts.push(`<div class="ex-list">`);
    current.ex.forEach((e, i) => parts.push(exRowHTML(e, i, day)));
    parts.push(`</div>`);

    // cardio — part of the session, tickable; skipping is logged kindly, never blocks.
    // The plan text stays a suggestion — the logged incline/speed/minutes are your OWN,
    // pre-filled from the last session of this day (autonomy: it suggests, you decide).
    if (plan.cardio) {
      const walkDay = /incline walk/i.test(plan.cardio);
      const fields = walkDay
        ? [['inc', '%'], ['kmh', 'km/h'], ['min', 'min']]
        : [['lvl', 'level'], ['min', 'min']];
      const lastCl = (() => {
        const dates = Object.keys(state.logs).filter(d => d < viewDate).sort().reverse();
        for (const d of dates) { const l = state.logs[d]; if (l.day === current.day && l.cardioLog && Object.values(l.cardioLog).some(v => v)) return l.cardioLog; }
        return {};
      })();
      const cl = current.cardioLog || {};
      // a finisher logged at 20+ min last time earns one small step up (full daytime sessions only)
      const cardioUp = !plan.express && week !== 1 && !afterEveningTablet(viewDate) && parseFloat(lastCl.min) >= 20 && goHeavierOk(viewDate) && !gentleMode(viewDate) && !roughToday && !rough;
      parts.push(`
        <div class="ex-row cardio-row ${current.cardioDone ? 'done' : ''}">
          <div class="top">
            <button class="check" data-action="toggle-cardio" aria-label="Cardio done">${current.cardioDone ? '✓' : ''}</button>
            <div class="ex-main"><div class="ex-name">🚶‍♀️ Cardio finisher</div><div class="ex-scheme">${esc(plan.cardio)} · ease off for the last 2 min, then step off slowly</div></div>
          </div>
          ${cardioUp ? `<div class="nudge">✨ Felt easy last time? Go up one small notch — ${walkDay ? 'incline <b>or</b> speed' : 'one level'}. You should still be able to chat.</div>` : ''}
          <div class="cardio-fields">
            <span class="cf-label">Your settings — your call 💗</span>
            ${fields.map(([k, u]) => `<span class="cf-unit"><input class="mini" inputmode="decimal" placeholder="${lastCl[k] ? esc(lastCl[k]) : u}" value="${esc(cl[k] || '')}" data-action="cardio-field" data-field="${k}" aria-label="${u}"><i>${u}</i></span>`).join('')}
          </div>
        </div>`);
    }
    if (plan.burnout) {
      parts.push(`
        <details class="burnout">
          <summary>✨ ${esc(plan.burnout.title)}</summary>
          <p class="hint">${esc(plan.burnout.note)}</p>
          <ul class="warmup-list">${plan.burnout.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </details>`);
    }
    // (Post-lift plate prompt removed per user request — less scroll, not more.)
    parts.push(`</div>`);
  }

  // check-in
  const showVacuumChip = !onPeriod;
  parts.push(`
    <div class="card">
      <h2>Today's check-in</h2>
      <div class="mood-row">
        ${MOODS.map((m, i) => `<button class="mood-btn ${current.mood === i ? 'on' : ''}" data-action="mood" data-i="${i}">${m}<span>${MOOD_LABELS[i]}</span></button>`).join('')}
      </div>
      ${MOOD_REPLY[current.mood] ? `<p class="mood-reply">${esc(MOOD_REPLY[current.mood])}</p>` : ''}
      <div class="section-label">Symptoms</div>
      <div class="chips">${SYMPTOMS.map(s => `<button class="chip-toggle ${current.symptoms.includes(s) ? 'on' : ''}" data-action="symptom" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      ${current.symptoms.includes('Headache') ? headachePanelHTML() : ''}
      <div class="section-label">Daily targets</div>
      <div class="chips">${TARGETS.filter(t => showVacuumChip || !t.skipOnPeriod).map(t => `<button class="chip-toggle habit ${current.habits.includes(t.label) ? 'on' : ''}" data-action="habit" data-s="${esc(t.label)}" title="${esc(t.detail)}">${t.icon} ${esc(t.label)}</button>`).join('')}</div>
      ${!showVacuumChip ? '<p class="hint" style="margin-top:8px">Deep core breathing takes the week off during your period 🌙</p>' : ''}
    </div>`);

  parts.push(poemCardHTML());

  // daily care — supplements & pills (the doctor's plan)
  parts.push(dailyCareHTML(isToday));

  // bonus movement — optional extra cardio, framed for heart & energy
  parts.push(`
    <div class="card bonus-card">
      <h2>${esc(CARDIO_BONUS.title)}<span class="sub">${esc(CARDIO_BONUS.sub)}</span></h2>
      <p class="hint">${esc(CARDIO_BONUS.note)}</p>
      <button class="chip-toggle habit ${current.cardioBonus ? 'on' : ''}" data-action="cardio-bonus">${current.cardioBonus ? '✓ Moved my body — lovely 💗' : 'I got some movement in 💗'}</button>
    </div>`);

  // first-session welcome — retires on tap OR after 2 completed sessions (UX: don't cling)
  if (isToday && !state.onboarded && sessionDates().length < 2) {
    parts.push(`
      <div class="card offer-card onboard">
        <h2>Welcome, gorgeous 💪💕</h2>
        <p class="hint">Three tiny things, then you\'re off:</p>
        <ul class="onboard-list">
          <li><b>Leave 2–3 in the tank.</b> Pick a weight you could lift 2–3 more times with pretty form. Form first, always.</li>
          <li><b>Tap the circle</b> to tick a set, and type your weight + reps — the app remembers everything for next time.</li>
          <li><b>Warm-ups & cardio track separately</b> — no numbers needed there.</li>
          <li><b>Week 1 is for learning.</b> Go lighter than feels necessary. You\'ll build fast, promise. 🤍</li>
        </ul>
        <button class="primary" data-action="onboard-done">Let\'s go 💪</button>
      </div>`);
  }

  // notes + memory
  const prev = recentNotes(viewDate, 3);
  parts.push(`
    <div class="card">
      <h2>📝 Notes<span class="sub">Crowded gym? Swapped something? Write it here — future you reads these.</span></h2>
      <textarea class="notes" rows="4" placeholder="e.g. Hip thrust machine taken → did dumbbell hip thrusts on a bench, 3×12 with 30 kg…" data-action="notes">${esc(current.notes)}</textarea>
      ${prev.length ? `
      <details class="prev-notes">
        <summary>Remember what you did — recent notes ↓</summary>
        ${prev.map(p => `<div class="prev-note"><b>${esc(shortDateW(p.date))}</b>${esc(p.text)}</div>`).join('')}
      </details>` : ''}
    </div>`);

  // daily mini-routines
  const isGymDay = typeof day === 'number' && (day === 1 || day === 3);
  parts.push(`
    <details class="card" ${current.hips.some(Boolean) ? 'open' : ''}>
      <summary>🦩 ${HIP_ROUTINE.title}</summary>
      <p class="hint">${esc(HIP_ROUTINE.sub)}.${isGymDay ? ' ' + esc(HIP_ROUTINE.gymNote) : ''}</p>
      <div class="ex-list">${tickListHTML(HIP_ROUTINE.items, current.hips, 'toggle-hips')}</div>
    </details>`);
  parts.push(`
    <details class="card" ${current.squat.some(Boolean) ? 'open' : ''}>
      <summary>🧘‍♀️ ${SQUAT_RESET.title}</summary>
      <p class="hint">${esc(SQUAT_RESET.sub)}.</p>
      <div class="ex-list">${tickListHTML(SQUAT_RESET.items, current.squat, 'toggle-squat')}</div>
      <p class="hint" style="margin-top:10px">${esc(SQUAT_RESET.safety)}</p>
    </details>`);
  parts.push(`
    <details class="card" ${current.posture.some(Boolean) ? 'open' : ''}>
      <summary>🧘 ${POSTURE_RESET.title}</summary>
      <p class="hint">${esc(POSTURE_RESET.sub)}.</p>
      <div class="ex-list">${tickListHTML(POSTURE_RESET.items, current.posture, 'toggle-posture')}</div>
      <p class="hint" style="margin-top:10px">${esc(POSTURE_RESET.safety)}</p>
    </details>`);
  parts.push(`
    <details class="card" ${current.wind.some(Boolean) ? 'open' : ''}>
      <summary>🌙 ${WIND_DOWN.title}</summary>
      <p class="hint">${esc(WIND_DOWN.sub)}.</p>
      <div class="ex-list">${tickListHTML(WIND_DOWN.items, current.wind, 'toggle-wind')}</div>
      <p class="hint" style="margin-top:10px">${esc(WIND_DOWN.safety)}</p>
    </details>`);

  // finish
  if (plan.type !== 'rest' && plan.type !== 'cycle-rest') {
    parts.push(`<button class="finish ${current.completed ? 'is-done' : ''}" data-action="finish">${current.completed ? '✓ Done — that\'s discipline, Jaan 💪' : 'Finish session 💪'}</button>`);
    // logs live only on this phone: after a finished session, a gentle monthly nudge to save a copy
    if (current.completed && isToday && sessionDates().length >= 4 && (!state.lastExport || daysBetween(state.lastExport, viewDate) >= 30))
      parts.push(`<p class="hint" style="text-align:center">💾 Your story lives only on this phone — <button class="link-btn" data-action="export">save a copy</button> now and then.</p>`);
    if (current.cardioSkipped && current.completed) parts.push(`<p class="hint" style="text-align:center">Cardio logged as skipped today — zero stress, steps still count. 🚶‍♀️</p>`);
  }

  $('#tab-today').innerHTML = parts.join('');
}

/* ===================== CYCLE ===================== */
const PHASE_COLORS = { 1: '#e5566c', 2: '#8fb1ff', 3: '#efcc7c', 4: '#b9a3f2' };

function arcPath(cx, cy, r, a0, a1) {
  const rad = a => (a - 90) * Math.PI / 180;
  const x0 = cx + r * Math.cos(rad(a0)), y0 = cy + r * Math.sin(rad(a0));
  const x1 = cx + r * Math.cos(rad(a1)), y1 = cy + r * Math.sin(rad(a1));
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
function ringSVG(day, L) {
  const cx = 110, cy = 110, r = 92, gap = 4;
  const bounds = [0, 7, 14, 21, L];
  let arcs = '';
  for (let i = 0; i < 4; i++) {
    const f0 = Math.min(bounds[i], L) / L, f1 = Math.min(bounds[i + 1], L) / L;
    if (f1 <= f0) continue;
    const a0 = f0 * 360 + gap / 2, a1 = f1 * 360 - gap / 2;
    if (a1 <= a0) continue;
    arcs += `<path d="${arcPath(cx, cy, r, a0, a1)}" stroke="${PHASE_COLORS[i + 1]}" stroke-width="15" fill="none" stroke-linecap="round" opacity=".9"/>`;
  }
  const ang = (Math.min(day, L) - 0.5) / L * 360;
  const rad = (ang - 90) * Math.PI / 180;
  const mx = cx + r * Math.cos(rad), my = cy + r * Math.sin(rad);
  return `
    <svg viewBox="0 0 220 220">
      <circle cx="${cx}" cy="${cy}" r="${r}" class="ring-track" stroke-width="15" fill="none"/>
      ${arcs}
      <circle cx="${mx.toFixed(2)}" cy="${my.toFixed(2)}" r="9" class="ring-marker" stroke-width="4"/>
    </svg>`;
}

function renderCycle() {
  const parts = [`<h1 class="tab-title">Cycle<small>Period tracker · synced to your training</small></h1>`];
  const info = cycleInfo(todayISO());

  if (!info) {
    parts.push(`
      <div class="card" style="text-align:center">
        <span style="font-size:40px">🌸</span>
        <h2 style="margin-top:8px">Let's sync your cycle</h2>
        <p class="hint">Log day 1 of your period and the app matches training to your month — gentle when it should be, strong when you are. Long or irregular cycles are handled gracefully, always.</p>
        <button class="primary" data-action="period-start">🩸 My period started today</button>
        <label class="field"><span>Or pick the date it started</span>
          <input type="date" class="select" max="${todayISO()}" data-action="set-start"></label>
      </div>`);
  } else {
    const phase = PHASES[info.week];
    const L = Math.max(avgCycleLen(), info.day);
    const next = predictedNextStart();
    const open = periodIsOpen();
    const dleft = next ? daysBetween(todayISO(), next) : null;
    parts.push(`
      <div class="card ring-card">
        <div class="ring-wrap">
          ${ringSVG(info.day, L)}
          <div class="ring-center">
            <div class="d"><small>cycle day</small>${info.day}</div>
            <div class="ph">${phase.emoji} ${esc(phase.phase)}${info.held ? '' : ' · W' + info.week}</div>
          </div>
        </div>
        ${next && dleft >= 0 && state.periods.length >= 3 ? `<div class="next-period">Next period expected around <b>${esc(shortDateW(next))}</b> · in ${dleft} day${dleft === 1 ? '' : 's'}</div>` : ''}
        ${next && dleft < 0 ? `<div class="next-period">Cycles wander sometimes — all good. Log day 1 whenever it arrives. 💗</div>` : ''}
        <div class="period-actions">
          ${open
            ? `<button class="primary green" data-action="period-end">My period ended today 🤍</button>`
            : `<button class="primary" data-action="period-start">🩸 My period started today</button>`}
        </div>
        <div class="legend">
          ${[1, 2, 3, 4].map(w => `<span><i style="background:${PHASE_COLORS[w]}"></i>${PHASES[w].phase}</span>`).join('')}
        </div>
      </div>`);

    // ---- Your Month, Decoded (intelligence layer) ----
    const dPhase = PHASES[info.week];
    const dec = PHASE_DECODE[info.week];
    const fc = strengthForecast();
    const pats = patternsDetected();
    const fcLines = [];
    // Psychologist G: future-tense praise becomes a debt on rough days.
    // Gate forward-projection copy behind mood ≥ Okay; use retrospective on rough/meh days.
    const todaysMood = (state.logs[todayISO()] || {}).mood;
    const roughMoodToday = todaysMood !== null && todaysMood !== undefined && todaysMood <= 1;
    if (fc && !roughMoodToday) fcLines.push(`📈 At this pace, <b>${fc.target} kg ${esc(fc.name.replace(' Machine', ''))}</b> around <b>${esc(monthYear(fc.etaISO))}</b> — give or take ~${fc.bandWeeks} weeks.`);
    if (roughMoodToday) {
      const doneThisMonth = Object.keys(state.logs).filter(d => monthKey(d) === monthKey(todayISO()) && isShowedUp(state.logs[d])).length;
      if (doneThisMonth) fcLines.push(`💛 You showed up <b>${doneThisMonth} time${doneThisMonth === 1 ? '' : 's'}</b> this month. That’s the whole story.`);
    }
    parts.push(`
      <div class="card decode-card">
        <h2>Your Month, Decoded 🌙<span class="sub">Your body, explained back to you — from your own data</span></h2>
        <div class="decode-phase">
          <div class="emo">${dPhase.emoji}</div>
          <div class="dtext"><b>Right now · ${esc(dPhase.phase)}</b><p>${esc(dec.what)}</p><p class="how">${esc(dec.training)}</p></div>
        </div>
        ${fcLines.length ? `<div class="decode-forecast">${fcLines.map(l => `<div class="fc-line">${l}</div>`).join('')}</div>` : ''}
        ${pats.length
          ? `<div class="section-label">What your data leans toward</div>${pats.map(p => `<div class="insight">🔍 <span>${esc(p.text)}</span><span class="src">${typeof p.n === 'number' ? p.n + ' sessions' : p.n + ' logs'}</span></div>`).join('')}`
          : `<p class="hint" style="margin-top:10px">Keep logging — as your story grows, the app starts spotting your own patterns here. 🌸</p>`}
        ${info.held ? `<p class="hint" style="margin-top:8px">Your cycle\'s been a little unpredictable lately, so the app is keeping things gentle and flexible — no guessing, no pressure. 💗</p>` : ''}
      </div>`);
  }

  // calendar
  const [cy, cm] = calCursor.split('-').map(Number);
  const first = new Date(cy, cm - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const dim = new Date(cy, cm, 0).getDate();
  const monthTitle = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const today = todayISO();
  const next = predictedNextStart();
  const predEnd = next ? addDays(next, avgPeriodLen() - 1) : null;
  let cells = '';
  for (const d of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) cells += `<div class="cal-dow">${d}</div>`;
  for (let i = 0; i < lead; i++) cells += `<div></div>`;
  for (let d = 1; d <= dim; d++) {
    const iso = `${calCursor}-${String(d).padStart(2, '0')}`;
    const cls = ['cal-cell'];
    if (inPeriod(iso)) { cls.push('period'); if (isPeriodStart(iso)) cls.push('p-start'); }
    else if (next && iso >= next && iso <= predEnd && iso > today) cls.push('pred');
    if (iso === today) cls.push('today');
    if (iso > today) cls.push('dim');
    const hasLog = isMeaningful(state.logs[iso]);
    cells += `<button class="${cls.join(' ')}" data-action="open-date" data-date="${iso}">${d}${hasLog ? '<span class="dot"></span>' : ''}</button>`;
  }
  parts.push(`
    <div class="card">
      <div class="cal-head">
        <b>${esc(monthTitle)}</b>
        <div class="cal-nav">
          <button data-action="cal-prev" aria-label="Previous month">‹</button>
          <button data-action="cal-next" aria-label="Next month">›</button>
        </div>
      </div>
      <div class="cal-grid">${cells}</div>
      <div class="legend">
        <span><i style="background:var(--p-menstrual)"></i>Period</span>
        <span><i class="legend-pred"></i>Expected</span>
        <span><i style="background:var(--text)"></i>Logged day</span>
      </div>
    </div>`);

  // history + adjust
  if (state.periods.length) {
    const rows = state.periods.slice(-6).reverse().map((p, idx) => {
      const i = state.periods.length - 1 - idx;
      const isLast = i === state.periods.length - 1;
      const end = p.end || (isLast && periodIsOpen() ? null : periodEndFor(p, isLast));
      const len = end ? daysBetween(p.start, end) + 1 : daysBetween(p.start, todayISO()) + 1;
      const cyc = i > 0 ? daysBetween(state.periods[i - 1].start, p.start) : null;
      return `<div class="ph-row">
        <span>${esc(shortDate(p.start))}${end ? ' – ' + esc(shortDate(end)) : ' · ongoing'}</span>
        <span class="len">${len} day${len === 1 ? '' : 's'}${cyc ? ` · ${cyc}-day cycle` : ''}</span>
      </div>`;
    }).join('');
    parts.push(`
      <div class="card">
        <h2>Period history<span class="sub">Average cycle ${avgCycleLen()} days · average period ${avgPeriodLen()} days</span></h2>
        ${rows}
      </div>`);

    const lp = lastPeriod();
    const wk = cycleInfo(todayISO());
    parts.push(`
      <details class="card">
        <summary>Adjust dates</summary>
        <label class="field"><span>Last period started</span>
          <input type="date" class="select" value="${esc(lp.start)}" max="${todayISO()}" data-action="set-start"></label>
        <label class="field"><span>Last period ended</span>
          <input type="date" class="select" value="${esc(lp.end || '')}" min="${esc(lp.start)}" max="${todayISO()}" data-action="set-end"></label>
        <label class="field"><span>Or jump straight to a week</span>
          <select class="select" data-action="set-week">
            <option value="">—</option>
            ${[1, 2, 3, 4].map(w => `<option value="${w}" ${wk && wk.week === w ? 'selected' : ''}>Week ${w} · ${PHASES[w].phase}</option>`).join('')}
          </select></label>
        <button class="danger" data-action="undo-period">Remove last period entry</button>
      </details>`);
  }

  $('#tab-cycle').innerHTML = parts.join('');
}

/* ===================== PROGRESS ===================== */
function chartSVG(pts) {
  const W = 320, H = 150, pl = 34, pr = 14, pt = 16, pb = 24;
  const iw = W - pl - pr, ih = H - pt - pb;
  let min = Math.min(...pts.map(p => p.w)), max = Math.max(...pts.map(p => p.w));
  if (min === max) { min -= 2.5; max += 2.5; }
  const pad = (max - min) * 0.15;
  min -= pad; max += pad;
  const X = i => pts.length === 1 ? pl + iw / 2 : pl + (i / (pts.length - 1)) * iw;
  const Y = w => pt + (1 - (w - min) / (max - min)) * ih;
  const line = pts.map((p, i) => `${i ? 'L' : 'M'} ${X(i).toFixed(1)} ${Y(p.w).toFixed(1)}`).join(' ');
  const area = `${line} L ${X(pts.length - 1).toFixed(1)} ${pt + ih} L ${X(0).toFixed(1)} ${pt + ih} Z`;
  const dots = pts.map((p, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.w).toFixed(1)}" r="${i === pts.length - 1 ? 5 : 3.5}" class="ch-dot" stroke-width="${i === pts.length - 1 ? 3 : 2.5}"/>`).join('');
  const lastP = pts[pts.length - 1];
  return `
    <svg viewBox="0 0 ${W} ${H}">
      <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ff6b9d" stop-opacity=".28"/><stop offset="1" stop-color="#ff6b9d" stop-opacity="0"/>
      </linearGradient></defs>
      <text x="${pl - 6}" y="${Y(max - pad) + 4}" text-anchor="end" class="ch-label">${Math.round(max - pad)}</text>
      <text x="${pl - 6}" y="${Y(min + pad) + 4}" text-anchor="end" class="ch-label">${Math.round(min + pad)}</text>
      <line x1="${pl}" y1="${pt + ih}" x2="${W - pr}" y2="${pt + ih}" class="ch-base" stroke-width="1.5"/>
      ${pts.length > 1 ? `<path d="${area}" fill="url(#cg)"/>` : ''}
      <path d="${line}" fill="none" class="ch-line" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
      <text x="${X(pts.length - 1).toFixed(1)}" y="${Y(lastP.w) - 10}" text-anchor="middle" class="ch-big">${lastP.w} kg</text>
      <text x="${X(0).toFixed(1)}" y="${H - 6}" text-anchor="${pts.length === 1 ? 'middle' : 'start'}" class="ch-label">${shortDate(pts[0].d)}</text>
      ${pts.length > 1 ? `<text x="${X(pts.length - 1).toFixed(1)}" y="${H - 6}" text-anchor="end" class="ch-label">${shortDate(lastP.d)}</text>` : ''}
    </svg>`;
}

/* Progress told in words — never photos (spec feature 18) */
function narratives() {
  const out = [];
  KEY_LIFTS.forEach(lift => {
    const pts = seriesFor(lift);
    if (pts.length >= 2) {
      const first = pts[0], last = pts[pts.length - 1];
      if (last.w > first.w) {
        const weeks = Math.max(1, Math.round(daysBetween(first.d, last.d) / 7));
        out.push({ gain: (last.w - first.w) / first.w, text: `In ${monthName(monthKey(first.d))}, ${first.w} kg on the ${lift.toLowerCase()} felt like work. This week: ${last.w} kg. That's not luck — that's ${weeks} week${weeks === 1 ? '' : 's'} of showing up.` });
      }
    }
  });
  return out.sort((a, b) => b.gain - a.gain);
}
function monthlyLetter(mk) {
  const dates = Object.keys(state.logs).filter(d => monthKey(d) === mk && isMeaningful(state.logs[d])).sort();
  if (!dates.length) return null;
  const sessions = dates.filter(d => isSession(state.logs[d])).length;
  const showed = dates.filter(d => isShowedUp(state.logs[d])).length;
  const moods = dates.map(d => state.logs[d].mood).filter(m => m === 0 || m);
  const avgMood = moods.length ? MOODS[Math.round(moods.reduce((a, b) => a + b, 0) / moods.length)] : null;
  const habitCount = dates.reduce((a, d) => a + (state.logs[d].habits || []).length, 0);
  const lines = [`Dear ${state.name},`,
    `${monthName(mk)}: you showed up ${showed} day${showed === 1 ? '' : 's'} and trained ${sessions} session${sessions === 1 ? '' : 's'}. That's not a fluke — that's who you're becoming.`];
  if (habitCount >= 10) lines.push(`${habitCount} little daily targets ticked. The quiet stuff is the real program, and you did the quiet stuff.`);
  if (avgMood) lines.push(`Average mood: ${avgMood} — and you trained anyway on the days it wasn't.`);
  lines.push('Keep going. Softly, weekly, kindly. — your app (and your biggest fan) 💌');
  return lines.join('\n\n');
}
function moodByPhase() {
  const sums = { 1: [0, 0], 2: [0, 0], 3: [0, 0], 4: [0, 0] };
  Object.keys(state.logs).forEach(d => {
    const l = state.logs[d];
    if (l.mood === null || l.mood === undefined) return;
    const info = cycleInfo(d);
    if (!info) return;
    sums[info.week][0] += l.mood; sums[info.week][1]++;
  });
  return [1, 2, 3, 4].map(w => sums[w][1] ? { w, emoji: MOODS[Math.round(sums[w][0] / sums[w][1])], n: sums[w][1] } : { w, emoji: '·', n: 0 });
}
/* Headache diary — plain record for the doctor (Progress tab + copy-to-share). */
function headacheEntries() {
  return Object.keys(state.logs)
    .filter(d => (state.logs[d].symptoms || []).includes('Headache'))
    .sort().reverse()
    .map(d => ({ d, h: state.logs[d].headache || {}, info: cycleInfo(d), period: inPeriod(d), course: (state.logs[d].supps || []).some(k => k === 'ptab1' || k === 'ptab2') }));
}
function headacheDetailBits(h) {
  const list = (f, prefix) => (h[f] && h[f].length) ? [`${prefix}${h[f].join(', ').toLowerCase()}`] : [];
  const meds = (h.meds || []).filter(m => m !== 'Nothing');
  return [
    ...(h.sev ? [HEADACHE_SEV[h.sev]] : []),
    ...(h.dur ? [h.dur] : []),
    ...(h.start ? [`started: ${h.start.toLowerCase()}`] : []),
    ...list('where', ''),
    ...list('feel', ''),
    ...list('with', 'with: '),
    ...list('trig', 'possible triggers: '),
    ...(meds.length ? [`took: ${meds.join(', ').toLowerCase()}${h.helped ? ` (helped: ${h.helped.toLowerCase()})` : ''}`] : (h.meds || []).includes('Nothing') ? ['took nothing'] : []),
  ];
}
function headacheDayLabel(e) {
  return `${shortDateW(e.d)}${e.info ? ` · cycle day ${e.info.day}` : ''}${e.period ? ' (period)' : ''}${e.course ? ' · course day' : ''}`;
}
function headacheMonths(entries) {
  const by = {};
  entries.forEach(e => {
    const mk = monthKey(e.d);
    const m = by[mk] || (by[mk] = { mk, days: 0, strong: 0, meds: 0, vomited: 0 });
    m.days++;
    if (e.h.sev === '3') m.strong++;
    if ((e.h.meds || []).some(x => x !== 'Nothing')) m.meds++;
    if ((e.h.with || []).includes('Vomited')) m.vomited++;
  });
  return Object.values(by).sort((a, b) => a.mk < b.mk ? 1 : -1).slice(0, 6);
}
function headacheMonthText(m) {
  return `${m.days} headache day${m.days === 1 ? '' : 's'}${m.strong ? ` · ${m.strong} strong` : ''}${m.meds ? ` · painkillers on ${m.meds}` : ''}${m.vomited ? ` · vomited on ${m.vomited}` : ''}`;
}
function eveningTabletStart() {
  return Object.keys(state.logs).sort().find(d => (state.logs[d].supps || []).includes('evetab')) || null;
}
function headacheDiaryHTML() {
  const entries = headacheEntries();
  if (!entries.length) return '';
  const tabStart = eveningTabletStart();
  return `<div class="card"><h2>Headache diary 🤍<span class="sub">A plain record for your doctor — your notes, no verdicts</span></h2>
      ${headacheMonths(entries).map(m => `<div class="ha-month"><b>${esc(monthYear(m.mk + '-01'))}</b><span>${esc(headacheMonthText(m))}</span></div>`).join('')}
      ${tabStart ? `<p class="hint" style="margin-top:10px">Evening tablet first ticked on ${esc(shortDate(tabStart))}.</p>` : ''}
      <details class="prev-notes"><summary>All entries (${entries.length}) ↓</summary>
        ${entries.slice(0, 90).map(e => {
          const bits = headacheDetailBits(e.h);
          return `<div class="ha-entry"><b>${esc(headacheDayLabel(e))}</b>${bits.length ? `<br>${esc(bits.join(' · '))}` : ''}${e.h.notes && e.h.notes.trim() ? `<br><i>“${esc(e.h.notes.trim())}”</i>` : ''}</div>`;
        }).join('')}
      </details>
      <button class="ghost-btn" data-action="share-headaches" style="margin-top:12px">📋 Copy for my doctor</button>
    </div>`;
}
function buildHeadacheText() {
  const entries = headacheEntries();
  const tabStart = eveningTabletStart();
  const lines = [`Headache diary — ${state.name || 'Sammy'}`, `(from my tracker app · ${prettyDate(todayISO())})`, '', 'Monthly summary'];
  headacheMonths(entries).forEach(m => lines.push(`- ${monthYear(m.mk + '-01')}: ${headacheMonthText(m)}`));
  if (tabStart) lines.push('', `Evening tablet first ticked: ${shortDate(tabStart)}`);
  lines.push('', 'Entries (newest first)');
  entries.forEach(e => {
    const bits = headacheDetailBits(e.h);
    const note = e.h.notes && e.h.notes.trim() ? ` · notes: ${e.h.notes.trim()}` : '';
    lines.push(`- ${headacheDayLabel(e)}${bits.length ? ': ' + bits.join(' · ') : ''}${note}`);
  });
  return lines.join('\n');
}

function headachePattern() {
  const days = [];
  // only learns from HEADACHE_PATTERN_SINCE onward — older patterns would mislead
  Object.keys(state.logs).forEach(d => {
    if (d >= HEADACHE_PATTERN_SINCE && (state.logs[d].symptoms || []).includes('Headache')) {
      const info = cycleInfo(d);
      if (info) days.push(info.day);
    }
  });
  if (days.length < 3) return null;
  return Math.round(days.reduce((a, b) => a + b, 0) / days.length);
}

/* ============================================================
   INTELLIGENCE LAYER (P24) — 100% on-device, reads only the local logs.
   Reasons + predicts from the local data; degrades gracefully when
   data is sparse; confidence-honest; kindness rules on every string.
   ============================================================ */
function monthYear(iso) { return fromISO(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); }

// how often a recovery habit was ticked over a recent window
function habitRate(habit, sinceISO) {
  let total = 0, hit = 0;
  Object.keys(state.logs).forEach(d => {
    if (d >= sinceISO && d <= todayISO() && isMeaningful(state.logs[d])) {
      total++; if ((state.logs[d].habits || []).includes(habit)) hit++;
    }
  });
  return { total, rate: total ? hit / total : null };
}

// least-squares line over [{x,y}] with residual spread
function linReg(pts) {
  const n = pts.length; if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  pts.forEach(p => { sx += p.x; sy += p.y; sxx += p.x * p.x; sxy += p.x * p.y; });
  const den = n * sxx - sx * sx; if (den === 0) return null;
  const slope = (n * sxy - sx * sy) / den;
  const intercept = (sy - slope * sx) / n;
  let ss = 0; pts.forEach(p => { const e = p.y - (slope * p.x + intercept); ss += e * e; });
  return { slope, intercept, resStd: Math.sqrt(ss / Math.max(1, n - 2)), n };
}

// may the app suggest going heavier today? Not in period week, not on
// course days, never after the evening tablet. (Readiness itself comes from the logged lifts.)
function goHeavierOk(iso) {
  const info = cycleInfo(iso);
  return !(info && info.week === 1) && !(periodTabInfo(iso) || {}).active && !afterEveningTablet(iso);
}

// headache forecast from the logged clustering (only if the pattern exists)
function headacheHeadsUp(iso) {
  const info = cycleInfo(iso);
  const d = headachePattern();
  if (!info || !d) return null;
  return (info.day >= d - 2 && info.day <= d) ? { day: d } : null;
}

// strength ETA: the nearest key-lift milestone the trend is heading toward (strength only — never weight)
function strengthForecast() {
  let best = null;
  MILESTONES.forEach(m => {
    const pts = seriesFor(m.name);
    if (pts.length < 3) return;
    if (pts[pts.length - 1].w >= m.target) return;
    const reg = linReg(pts.map(p => ({ x: daysBetween(pts[0].d, p.d), y: p.w })));
    if (!reg || reg.slope <= 0) return;
    const xTarget = (m.target - reg.intercept) / reg.slope;
    const etaDays = xTarget - daysBetween(pts[0].d, todayISO());
    if (etaDays <= 3 || etaDays > 540) return;
    const bandWeeks = Math.max(2, Math.round(Math.min(120, (reg.resStd / reg.slope) * 1.6) / 7));
    if (!best || etaDays < best.etaDays) best = { name: m.name, target: m.target, etaISO: addDays(todayISO(), Math.round(etaDays)), bandWeeks, etaDays };
  });
  return best;
}

// gentle on-device pattern detection across the local logs (each gated by sample size)
function patternsDetected() {
  const out = [];
  const wk = { 1: 0, 2: 0, 3: 0, 4: 0 };
  KEY_LIFTS.forEach(lift => {
    const pts = seriesFor(lift);
    if (pts.length < 3) return;
    let mx = -1, mxd = null;
    pts.forEach(p => { if (p.w > mx) { mx = p.w; mxd = p.d; } });
    const info = mxd && cycleInfo(mxd);
    if (info) wk[info.week]++;
  });
  const totalMax = wk[1] + wk[2] + wk[3] + wk[4];
  if (totalMax >= 4 && (wk[2] + wk[3]) > (wk[1] + wk[4])) {
    out.push({ text: 'Your heaviest lifts tend to land in the week or two right after your period.', n: totalMax });
  }
  const ms = { 1: [0, 0], 2: [0, 0], 3: [0, 0], 4: [0, 0] };
  Object.keys(state.logs).forEach(d => {
    const l = state.logs[d]; if (l.mood === null || l.mood === undefined) return;
    const info = cycleInfo(d); if (!info) return;
    ms[info.week][0] += l.mood; ms[info.week][1]++;
  });
  const avg = w => ms[w][1] ? ms[w][0] / ms[w][1] : null;
  const moodN = ms[1][1] + ms[2][1] + ms[3][1] + ms[4][1];
  const others = [1, 2, 3].map(avg).filter(x => x != null);
  if (moodN >= 8 && avg(4) != null && others.length && avg(4) < Math.min(...others)) {
    out.push({ text: 'Lower-mood days tend to land in your steady week — a pattern, not a failing. 🤍', n: moodN });
  }
  const hd = headachePattern();
  if (hd) out.push({ text: `Headaches tend to cluster around cycle day ${hd} for you.`, n: '3+' });
  let sg = [0, 0], sa = [0, 0];
  Object.keys(state.logs).forEach(d => {
    const l = state.logs[d]; if (l.mood === null || l.mood === undefined) return;
    if ((l.habits || []).includes('Sleep')) { sg[0] += l.mood; sg[1]++; } else { sa[0] += l.mood; sa[1]++; }
  });
  if (sg[1] >= 4 && sa[1] >= 4 && (sg[0] / sg[1]) - (sa[0] / sa[1]) >= 0.5) {
    out.push({ text: 'Your best-feeling days follow the nights you logged good sleep. Sleep is quietly your superpower.', n: sg[1] + sa[1] });
  }
  return out;
}

// differential plateau diagnosis: recovery → cycle-timed → real training stall
function plateauDiagnosis(lift) {
  const since = addDays(todayISO(), -14);
  const sleep = habitRate('Sleep', since), protein = habitRate('Protein', since);
  const low = h => h.total >= 4 && h.rate !== null && h.rate < 0.4;
  if (low(sleep) || low(protein)) {
    const which = (low(sleep) && low(protein)) ? 'sleep and protein' : (low(sleep) ? 'sleep' : 'protein');
    return { emoji: '💛', title: `${lift} stalled? Recovery first`, body: `Your ${lift.toLowerCase()} hasn't budged in a few sessions — but your ${which}'s been light these two weeks, and that's almost always the real reason. Let's top that up first and leave the weights exactly where they are. The strength tends to follow. 💛` };
  }
  const recent = seriesFor(lift).slice(-4);
  const lowEnergyWk = recent.filter(p => { const i = cycleInfo(p.d); return i && (i.week === 1 || i.week === 4); }).length;
  if (recent.length >= 3 && lowEnergyWk >= Math.ceil(recent.length / 2)) {
    return { emoji: '🌙', title: `${lift} — this dip is cycle-timed`, body: `This little plateau lines up with your lower-energy weeks, not your strength. It tends to lift right when your energy does. Nothing to change — just keep showing up. 🌙` };
  }
  return { emoji: '🎉', title: `${lift} plateau — the fun part`, body: `Easy beginner gains are over, which means you're properly strong now. Let's give ${lift.toLowerCase()} a fresh stimulus: drop it about 10% and rebuild for two weeks with slower, stricter reps. One change at a time — we've got this. 💪` };
}

function renderProgress() {
  const parts = [`<h1 class="tab-title">Progress<small>Told in words and numbers you chose — never comparisons</small></h1>`];
  const sessions = sessionDates();
  const today = todayISO();
  const last7 = sessions.filter(d => d >= addDays(today, -6)).length;
  const thisMonth = sessions.filter(d => monthKey(d) === monthKey(today)).length;
  const streak = weeklyStreak();
  const weekTier = last7 >= 3 ? 'great week 🌟' : last7 >= 2 ? 'week made ✓' : last7 === 1 ? 'on the board' : 'fresh page';

  parts.push(`
    <div class="stat-grid">
      <div class="stat"><b>${last7}</b><span>${weekTier}</span></div>
      <div class="stat"><b>${thisMonth}</b><span>this month</span></div>
      <div class="stat"><b>${streak || '💛'}</b><span>${streak ? 'week streak' : 'fresh start'}</span></div>
      <div class="stat"><b>${sessions.length}</b><span>all time</span></div>
    </div>`);

  // progress in words
  const stories = narratives();
  const lastMk = monthKey(addDays(today, -28));
  const letter = monthlyLetter(lastMk) || monthlyLetter(monthKey(today));
  if (stories.length || letter) {
    parts.push(`<div class="card words-card"><h2>Your story so far 💗</h2>`);
    if (stories.length) parts.push(`<p class="story">${esc(stories[0].text)}</p>`);
    if (stories.length > 1) {
      parts.push(`<details class="prev-notes"><summary>More chapters ↓</summary>${stories.slice(1, 4).map(s => `<div class="prev-note">${esc(s.text)}</div>`).join('')}</details>`);
    }
    if (letter) parts.push(`<details class="prev-notes"><summary>📮 This month's letter</summary><div class="prev-note letter">${esc(letter)}</div></details>`);
    parts.push(`<details class="prev-notes"><summary>📜 Poems from Jaan · ${POEMS.length}</summary>${POEMS.map(p => `<div class="prev-note poem"><b>${esc(p.title)}</b>${poemHTML(p)}</div>`).join('')}</details>`);
    parts.push(`</div>`);
  }

  // strength chart
  const names = (() => {
    const set = new Set();
    Object.values(state.logs).forEach(l => (l.ex || []).forEach(e => { if (e.weight !== '' && !isNaN(parseFloat(e.weight))) set.add(normName(e.name)); }));
    const arr = [...set];
    arr.sort((a, b) => {
      const ka = KEY_LIFTS.indexOf(a), kb = KEY_LIFTS.indexOf(b);
      if (ka !== -1 || kb !== -1) return (ka === -1 ? 99 : ka) - (kb === -1 ? 99 : kb);
      return a.localeCompare(b);
    });
    return arr;
  })();
  if (!chartExercise || !names.includes(chartExercise)) chartExercise = names[0] || null;
  parts.push(`<div class="card"><h2>Strength curve<span class="sub">Heaviest weight logged per session</span></h2>`);
  if (names.length) {
    parts.push(`
      <select class="select" data-action="chart-ex">
        ${names.map(n => `<option ${n === chartExercise ? 'selected' : ''}>${esc(n)}</option>`).join('')}
      </select>
      <div class="chart-wrap">${chartSVG(seriesFor(chartExercise))}</div>`);
  } else {
    parts.push(`<div class="chart-empty">Log a weight on any exercise and the chart blooms here 🌷</div>`);
  }
  parts.push(`</div>`);

  // hall of fame (milestones) — soft-archive during Return Mode: those old numbers
  // read as debt, not motivation, after a long gap. Un-hide is always one tap away.
  if (inReturnMode()) {
    parts.push(`<details class="card"><summary>Past chapter — tap when you're ready to peek 💛</summary>
      <p class="hint" style="margin-top:10px">Your lifts and milestones are saved, waiting. We're resting them while you find your rhythm again.</p>
    </details>`);
    parts.push(headacheDiaryHTML());
    $('#tab-progress').innerHTML = parts.join('');
    return;
  }
  const bests = allBests();
  const shortLift = n => n.replace(' Machine', '');
  parts.push(`<div class="card"><h2>Hall of Fame 🏆<span class="sub">Measured against one person only: past you</span></h2><div class="fame-grid">`);
  MILESTONES.forEach((m, i) => {
    const b = bests[m.name];
    const cur = b ? b.w : 0;
    const hit = b && b.w >= m.target && parseInt(b.reps || 0, 10) >= (m.reps || 0);
    const pct = Math.min(100, Math.round(cur / m.target * 100));
    parts.push(hit ? `
      <button class="fame hit" data-action="fame-flip">
        <div class="ff-front"><span class="medal">🏆</span><b>${esc(m.label)}</b><span>${esc(shortLift(m.name))}</span></div>
        <div class="ff-back"><b>${esc(m.label)}</b><span>${esc(m.story)}</span><span class="d">${b ? esc(shortDate(b.d)) : ''}</span></div>
      </button>` : `
      <div class="fame">
        <div class="ff-front">
          <b>${esc(m.label)}</b><span>${esc(shortLift(m.name))} · ${m.target} kg${m.reps ? ' × ' + m.reps : ''}</span>
          <div class="bar"><i style="width:${pct}%"></i></div>
          <span class="d">${cur ? cur + ' kg so far' : 'waiting for you'}</span>
        </div>
      </div>`);
  });
  CORE_MILESTONES.forEach(m => {
    const b = bestReps(m.name);
    const goal = `${esc(m.name)} · ${m.target} ${m.unit}`;
    parts.push(b && b.r >= m.target ? `
      <button class="fame hit" data-action="fame-flip">
        <div class="ff-front"><span class="medal">🏆</span><b>${esc(m.label)}</b><span>${goal}</span></div>
        <div class="ff-back"><b>${esc(m.label)}</b><span>${esc(m.story)}</span><span class="d">${esc(shortDate(b.d))}</span></div>
      </button>` : `
      <div class="fame">
        <div class="ff-front">
          <b>${esc(m.label)}</b><span>${goal}</span>
          <div class="bar"><i style="width:${b ? Math.round(b.r / m.target * 100) : 0}%"></i></div>
          <span class="d">${b ? `${b.r} ${m.unit} so far` : 'waiting for you'}</span>
        </div>
      </div>`);
  });
  parts.push(`</div></div>`);

  // personal bests
  const bestRows = Object.keys(bests).sort((a, b) => {
    const ka = KEY_LIFTS.indexOf(a), kb = KEY_LIFTS.indexOf(b);
    return (ka === -1 ? 99 : ka) - (kb === -1 ? 99 : kb) || bests[b].w - bests[a].w;
  }).slice(0, 6);
  if (bestRows.length) {
    parts.push(`
      <div class="card"><h2>Personal bests</h2>
        <div class="pr-grid">
          ${bestRows.map(n => `
            <div class="pr-row">
              <span class="medal">${KEY_LIFTS.includes(n) ? '💖' : '💪'}</span>
              <span class="n">${esc(n)}</span>
              <span><span class="v">${bests[n].w} kg${bests[n].reps ? ' × ' + esc(bests[n].reps) : ''}</span><br><span class="d">${esc(shortDate(bests[n].d))}</span></span>
            </div>`).join('')}
        </div>
      </div>`);
  }

  // patterns (check-ins doing something)
  const mbp = moodByPhase();
  const hd = headachePattern();
  if (mbp.some(x => x.n) || hd) {
    parts.push(`<div class="card"><h2>Your patterns 🔍</h2>`);
    if (mbp.some(x => x.n)) {
      parts.push(`<div class="section-label">Mood by cycle week</div><div class="mood-phase">${mbp.map(x => `<div class="mp"><span>${x.emoji}</span><b>W${x.w}</b></div>`).join('')}</div>`);
    }
    if (hd) parts.push(`<p class="hint" style="margin-top:10px">Headaches tend to visit you around cycle day ${hd}. The app gives you a heads-up when it's close — water and regular meals genuinely help. 💛</p>`);
    parts.push(`</div>`);
  }
  parts.push(headacheDiaryHTML());

  parts.push(`<button class="primary" data-action="share">💌 Share an update</button>`);

  // recent days
  const all = Object.keys(state.logs).filter(d => isMeaningful(state.logs[d])).sort().reverse().slice(0, 14);
  if (all.length) {
    parts.push(`<h2 class="sect-head">Recent days</h2>`);
    all.forEach(d => {
      const l = state.logs[d];
      const ph = l.week ? PHASES[l.week] : null;
      const trained = l.completed || (l.ex || []).some(anySetDone);
      const title = trained ? dayLabel(l.day) : 'Check-in 💗';
      const done = (l.ex || []).filter(e => e.done).length, total = trained ? (l.ex || []).length : 0;
      const note = l.notes && l.notes.trim();
      parts.push(`
        <button class="sess" data-action="open-date" data-date="${esc(d)}">
          <div class="row1"><span class="date">${esc(shortDateW(d))}</span>${ph ? `<span class="pill pill-${ph.key}">${esc(ph.phase)}</span>` : ''}</div>
          <div class="title">${(l.mood === 0 || l.mood) ? MOODS[l.mood] + ' ' : ''}${esc(title)} ${l.completed ? '<span class="ok">✓</span>' : ''}</div>
          ${total ? `<div class="meta">${done}/${total} exercises${l.cardioDone ? ' · cardio ✓' : ''}${l.symptoms && l.symptoms.length ? ' · ' + esc(l.symptoms.join(', ')) : ''}</div>` : (l.symptoms && l.symptoms.length ? `<div class="meta">${esc(l.symptoms.join(', '))}</div>` : '')}
          ${note ? `<div class="note">“${esc(note.slice(0, 110))}${note.length > 110 ? '…' : ''}”</div>` : ''}
        </button>`);
    });
  } else {
    parts.push(`<div class="empty"><span class="big">🌷</span>Nothing logged yet.<br>Finished sessions, notes and check-ins will all show up here.</div>`);
  }

  parts.push(`<div class="statement-footer">Always showing up.</div>`);
  $('#tab-progress').innerHTML = parts.join('');
}

function buildShareText() {
  const info = cycleInfo(todayISO());
  const sessions = sessionDates();
  const last7 = sessions.filter(d => d >= addDays(todayISO(), -6)).length;
  const thisMonth = sessions.filter(d => monthKey(d) === monthKey(todayISO())).length;
  const lines = ['💪 My SwoleSammy update'];
  if (info) lines.push(`Cycle: Day ${info.day} · Week ${info.week} ${PHASES[info.week].phase}`);
  lines.push(`Last 7 days: ${last7} session${last7 === 1 ? '' : 's'} · This month: ${thisMonth}`);
  const bests = allBests();
  const top = Object.keys(bests).filter(n => KEY_LIFTS.includes(n)).slice(0, 4);
  if (top.length) {
    lines.push('Bests:');
    top.forEach(n => lines.push(`• ${n} — ${bests[n].w} kg${bests[n].reps ? ' × ' + bests[n].reps : ''}`));
  }
  const moods = Object.keys(state.logs).filter(d => monthKey(d) === monthKey(todayISO())).map(d => state.logs[d].mood).filter(m => m === 0 || m);
  if (moods.length) lines.push(`Mood this month: ${MOODS[Math.round(moods.reduce((a, b) => a + b, 0) / moods.length)]}`);
  const story = narratives()[0];
  if (story) lines.push(story.text);
  const last = Object.keys(state.logs).filter(d => isMeaningful(state.logs[d])).sort().pop();
  if (last) {
    const l = state.logs[last];
    lines.push(`Last logged: ${shortDateW(last)} — ${dayLabel(l.day)}${l.completed ? ' ✓' : ''}`);
    if (l.notes && l.notes.trim()) lines.push(`“${l.notes.trim().slice(0, 120)}”`);
  }
  return lines.join('\n');
}

/* ===================== PLAN ===================== */
function schemeLabel(scheme) {
  if (typeof scheme !== 'object') return scheme;
  return [1, 2, 3, 4].map(w => `W${w} ${scheme[w]}`).join(' · ');
}
function renderProgram() {
  const parts = [`<h1 class="tab-title">The Plan<small>Your program · built around your month</small></h1>`];

  parts.push(`
    <div class="card"><h2>Training split</h2>
      <div class="split-bars">
        ${SPLIT.map(([l, p]) => `<div class="split-row"><div class="lbl"><span>${esc(l)}</span><span>${p}%</span></div><div class="bar"><i style="width:${p}%"></i></div></div>`).join('')}
      </div>
      <p class="hint" style="margin-top:12px">Busy week? <b>Two sessions (one lower + one upper) is a complete week.</b> Celebrate it.</p>
    </div>`);

  parts.push(`
    <div class="card"><h2>The rotation<span class="sub">No fixed weekdays — life happens on its own schedule</span></h2>
      <div class="rota">
        ${[1, 2, 3, 4].map(d => `<div class="rota-step"><b>Day ${d}</b><span>${esc(DAY_TITLES[d])}</span></div>`).join('<div class="rota-arrow">→</div>')}
        <div class="rota-arrow">↻</div>
      </div>
      <p class="hint" style="margin-top:12px">Whenever you open the app, it simply queues up <b>whatever comes next</b> and waits for you — nothing is ever missed. Two or three sessions a week is a lovely rhythm, rest whenever life asks, and give the two leg days a little breathing room (the app nudges if they stack).</p>
      <div class="tagline" style="margin-top:10px">🌙 Rest days are part of the plan, not time off from it — muscle is built while you recover. Two or three across the rotation is perfect.</div>
    </div>`);

  // hormone structure
  parts.push(`<h2 class="sect-head">Your month, structured</h2>`);
  [1, 2, 3, 4].forEach(w => {
    const ph = PHASES[w];
    parts.push(`<div class="phase-head pill-${ph.key}">${ph.emoji} Week ${w} · ${esc(ph.phase)} <span>${esc(ph.sub)} — ${esc(ph.goal)}</span></div>`);
  });

  // training days
  parts.push(`<h2 class="sect-head">Training days</h2>`);
  [1, 2, 3, 4].forEach(day => {
    const block = DAYS[day];
    parts.push(`<details class="card"><summary>Day ${day} · ${esc(DAY_TITLES[day])}</summary>`);
    parts.push(`<div class="statement" style="margin:4px 0 12px">${DAY_TAGLINES[day]}</div>`);
    parts.push(`<div class="section-label">Warm-up</div><ul class="warmup-list">${block.warmup.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="section-label">Exercises</div>`);
    block.ex.forEach(e => {
      parts.push(`<div class="plan-ex"><span class="nm">${esc(e.name)}${e.note ? `<small>${esc(e.note)}</small>` : ''}${e.ramp ? `<small>starts with 2 light warm-up sets (≈half, then ≈¾ of your weight)</small>` : ''}${e.alts ? `<small>⇄ swaps: ${e.alts.map(a => esc(a.name)).join(', ')}</small>` : ''}</span><span class="sc">${esc(schemeLabel(e.scheme))}</span></div>`);
    });
    if (block.burnout) parts.push(`<div class="section-label">${esc(block.burnout.title)}</div><ul class="warmup-list">${block.burnout.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
    parts.push(`<div class="cardio">🚶‍♀️ ${esc(block.cardio)} — part of the session (week 1 swaps to a gentle walk)</div></details>`);
  });

  // gentle sessions
  parts.push(`
    <details class="card"><summary>🌙 Gentle sessions A & B</summary>
      <p class="hint">For period week or any rough day — short, sweet, and they count fully.</p>
      ${['A', 'B'].map(k => `<div class="section-label">Gentle ${k}</div>${GENTLE[k].ex.map(e => `<div class="plan-ex"><span class="nm">${esc(e.name)}</span><span class="sc">${esc(e.scheme)}</span></div>`).join('')}<div class="plan-ex"><span class="nm">Walk</span><span class="sc">15 min</span></div>`).join('')}
    </details>`);

  // progression
  parts.push(`
    <div class="card"><h2>Progression 📈</h2>
      <p class="hint">${esc(PROGRESSION_RULE)}</p>
      <div class="tagline">${esc(RIR_HINT)}</div>
      <p class="hint" style="margin-top:10px">The app watches your logs and offers the next step when you're ready — extra sets, new variations, deload weeks. One change at a time, always your choice.</p>
    </div>`);

  // how to brace — one skill that protects the spine on every lift
  parts.push(`
    <div class="card"><h2>How to brace 🛡️<span class="sub">One little skill that keeps every lift safe and strong</span></h2>
      <ol class="prio-list">
        <li>Breathe <b>into your belly</b>, not your chest.</li>
        <li>Gently tighten your core, like bracing for a light poke.</li>
        <li>Keep your back <b>flat and neutral</b> — not rounded, not over-arched.</li>
        <li>Exhale through the hard part of the rep.</li>
      </ol>
      <div class="tagline" style="margin-top:10px">Golden rule: if you can't hold a flat back at a weight, it's too heavy — drop it a little. Strong form first, always. 💛</div>
    </div>`);

  // nutrition
  parts.push(`<h2 class="sect-head">Fuel 🍳</h2>`);
  [NUTRITION.calories, NUTRITION.principles, NUTRITION.heart, NUTRITION.meals].forEach(sec => {
    parts.push(`<div class="card"><h2>${esc(sec.title)}</h2><ul class="nut-list">${sec.lines.map(l => `<li>${l}</li>`).join('')}</ul></div>`);
  });
  parts.push(`<div class="card"><h2>${esc(HEART_CARDIO.title)}</h2><ul class="nut-list">${HEART_CARDIO.lines.map(l => `<li>${l}</li>`).join('')}</ul></div>`);

  // daily targets
  parts.push(`
    <div class="card"><h2>Daily targets</h2>
      <div class="target-grid">${TARGETS.filter(t => !t.skipOnPeriod || true).map(t => `<div class="target"><span class="ic">${t.icon}</span><span><b>${esc(t.label)}</b><span>${esc(t.detail)}</span></span></div>`).join('')}</div>
    </div>`);

  // timeline
  parts.push(`
    <div class="card"><h2>What to expect 🗺️</h2>
      ${TIMELINE.map(([t, d]) => `<div class="plan-ex"><span class="nm">${esc(t)}</span><span class="sc" style="white-space:normal;text-align:right">${esc(d)}</span></div>`).join('')}
    </div>`);

  // routines
  const routineRows = items => items.map(p => `
    <div class="plan-ex">
      <span class="nm">${esc(p.name)}${p.hint ? `<small>${esc(p.hint)}</small>` : ''}</span>
      <span class="sc">${esc(p.scheme)}</span>
    </div>`).join('');
  parts.push(`
    <div class="card"><h2>🦩 ${esc(HIP_ROUTINE.title)}</h2><p class="hint">${esc(HIP_ROUTINE.sub)}.</p>
      ${routineRows(HIP_ROUTINE.items)}
    </div>
    <div class="card"><h2>🧘‍♀️ ${esc(SQUAT_RESET.title)}</h2><p class="hint">${esc(SQUAT_RESET.sub)}.</p>
      ${routineRows(SQUAT_RESET.items)}
    </div>
    <div class="card"><h2>🧘 ${esc(POSTURE_RESET.title)}</h2><p class="hint">${esc(POSTURE_RESET.sub)}.</p>
      ${routineRows(POSTURE_RESET.items)}
    </div>
    <div class="card"><h2>🌙 ${esc(WIND_DOWN.title)}</h2><p class="hint">${esc(WIND_DOWN.sub)}.</p>
      ${routineRows(WIND_DOWN.items)}
      <p class="hint" style="margin-top:10px">${esc(WIND_DOWN.safety)}</p>
    </div>
    <div class="card"><h2>${esc(SLEEP_TIPS.title)}</h2><ul class="nut-list">${SLEEP_TIPS.lines.map(l => `<li>${l}</li>`).join('')}</ul></div>`);

  // coach notes + his note
  parts.push(`<div class="card note-card"><h2>Coach's notes</h2><p>${esc(COACH_NOTES).replace(/\n\n/g, '</p><p>')}</p></div>`);
  parts.push(`<div class="card love-card"><div class="mark">💌</div><p>${esc(LOVE_NOTE)}</p><span class="sig">— Jaan(War) 🐯</span></div>`);

  $('#tab-program').innerHTML = parts.join('');
}

/* ===================== SETTINGS ===================== */
function periodTabSettingsHTML() {
  const p = state.periodTab || { len: 10, perDay: 1, start: null };
  const pt = periodTabInfo();
  const chip = (action, v, label, on) => `<button class="chip-toggle ${on ? 'on' : ''}" data-action="${action}" data-v="${v}">${label}</button>`;
  return `<div class="section-label" style="margin-top:18px">🌸 Period course</div>
      <p class="hint">The course your doctor gave to bring your period on. Set how long and how often — it shows in Daily care on the right days, then switches itself off.</p>
      <div class="chips">${[5, 7, 10, 12, 14, 0].map(n => chip('ptab-len', n, n ? `${n} days` : 'Every day', p.len === n)).join('')}</div>
      <div class="chips" style="margin-top:8px">${[1, 2].map(n => chip('ptab-per', n, n === 1 ? 'Once a day' : 'Twice a day', (p.perDay || 1) === n)).join('')}</div>
      ${pt && pt.active
        ? `<p class="hint" style="margin-top:10px">On now — ${pt.len ? `day ${pt.day} of ${pt.len}` : 'every day'} 🌸 <button class="link-btn" data-action="ptab-stop">stop</button></p>`
        : `<label class="field" style="margin-top:10px"><span>First tablet taken on</span>
            <input type="date" class="select" id="ptab-date" value="${todayISO()}" max="${todayISO()}"></label>
          <button class="ghost-btn" data-action="ptab-go">Start the course 🌸</button>`}`;
}
function renderSettings() {
  $('#tab-settings').innerHTML = `
    <h1 class="tab-title">Settings</h1>
    <div class="card">
      <h2>My gym 🏋️<span class="sub">Got this machine at your gym? Tap No and the app swaps in an at-home / free-weight move everywhere. You can also swap any exercise on the day itself with the ⇄ button.</span></h2>
      ${swappableExercises().map(e => `
        <div class="gym-row">
          <div class="gym-name"><b>${esc(e.name)}</b>${state.unavailable[e.name] ? `<span>swapped in everywhere ✓</span>` : ''}</div>
          <button class="switch ${state.unavailable[e.name] ? 'off' : 'on'}" data-action="toggle-equip" data-name="${esc(e.name)}">${state.unavailable[e.name] ? 'No' : 'Yes'}</button>
        </div>`).join('')}
    </div>
    <div class="card">
      <h2>Daily care 💊<span class="sub">Turn off anything your doctor has stopped — iron usually stops after a recheck.</span></h2>
      ${SUPPLEMENTS.map(s => `
        <div class="gym-row">
          <div class="gym-name"><b>${s.emoji} ${esc(s.name)}</b><span>${esc(s.why)}</span></div>
          <button class="switch ${suppOn(s) ? 'on' : 'off'}" data-action="toggle-supp" data-k="${esc(s.key)}">${suppOn(s) ? 'On' : 'Off'}</button>
        </div>`).join('')}
      ${periodTabSettingsHTML()}
      <p class="hint" style="margin-top:14px">🤍 <b>Halal note:</b> a lot of capsules use gelatin — look for “halal”, “vegetarian capsule”, or “HMC-certified” on the bottle. Solgar, Nature's Own vegetarian range, and Nutrivein have halal-friendly options in Singapore.</p>
    </div>
    <div class="card">
      <h2>Life updates</h2>
      ${state.pregnant
        ? `<p class="hint">Training is paused 🤍 Everything you've built is saved and waiting.</p>
           <button class="primary green" data-action="pregnant-off">We're back — resume training 💛</button>`
        : `<p class="hint">Expecting? The app steps back and hands training over to your doctor — everything here waits patiently for you.</p>
           <button class="ghost-btn" data-action="pregnant-on">I'm pregnant 🤍</button>`}
      ${!state.pregnant ? (state.onBreak
        ? `<p class="hint" style="margin-top:14px">You're on a break 🤍 No pressure, no clock — come back whenever.</p>
           <button class="primary green" data-action="break-off">I'm back 💪</button>`
        : `<p class="hint" style="margin-top:14px">Travelling, sick, or just need a minute? Step away without any guilt — nothing here keeps score.</p>
           <button class="ghost-btn" data-action="break-on">Take a break 🤍</button>`) : ''}
      ${!state.pregnant && !easingBack() ? `
      <p class="hint" style="margin-top:14px">Been away a while and diving back in? Ease the effort down for the next few weeks while your strength catches back up.</p>
      <button class="ghost-btn" data-action="ease-back">Ease back in 🌸</button>` : ''}
      ${!state.pregnant && easingBack() ? `<p class="hint" style="margin-top:14px">Easing back in until ${esc(shortDate(state.easeBackUntil))} 🌸 — lighter effort, no PR pressure.</p>` : ''}
    </div>
    <div class="card">
      <h2>Backup</h2>
      <p class="hint">Everything lives only on this device — no accounts, no cloud. Export a backup now and then.</p>
      <button class="primary" data-action="export">⬇ Export backup</button>
      <label class="ghost-btn">⬆ Import backup<input type="file" accept="application/json" hidden data-action="import"></label>
      <button class="danger" data-action="reset">Reset everything</button>
    </div>
    <div class="footer-note">
      <b>SwoleSammy</b> 💪💕<br>
      <span class="love">Made with love by your Jaan(War) 🐯</span><br>
      Works offline · add it to your home screen
    </div>`;
}

/* ---------- rest timer ---------- */
let restInterval = null;
function startRest(sec) {
  clearInterval(restInterval);
  let left = sec;
  let pill = $('#rest-pill');
  if (!pill) {
    pill = document.createElement('button');
    pill.id = 'rest-pill';
    pill.addEventListener('click', () => { clearInterval(restInterval); pill.remove(); });
    document.body.appendChild(pill);
  }
  const tick = () => {
    if (left <= 0) { clearInterval(restInterval); pill.textContent = 'Go 💪'; pill.setAttribute('aria-label', 'Rest over, go when ready'); setTimeout(() => pill.remove(), 2500); return; }
    const t = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    pill.innerHTML = `⏱ ${t} <span class="x" aria-hidden="true">✕</span>`;
    pill.setAttribute('aria-label', `Rest ${t}, tap to skip`);
    left--;
  };
  tick();
  restInterval = setInterval(tick, 1000);
}

/* ---------- poems ----------
   One poem a day, matched to the check-in: headache, a rough day, period week, or the everyday rotation. */
function todaysPoem() {
  const sy = current.symptoms || [], rough = (current.mood === 0 || current.mood === 1) || sy.some(s => ROUGH_SYMPTOMS.includes(s));
  const want = sy.includes('Headache') ? 'head' : rough ? 'soft' : inPeriod(viewDate) ? 'moon' : 'any';
  const pool = POEMS.filter(p => p.when.includes(want));
  return { poem: pool[hashStr('poem-' + viewDate) % pool.length], open: want === 'head' || rough };
}
const poemHTML = p => `<p class="poem-body">${esc(p.lines.join('\n'))}</p><span class="poem-sig">— Jaan(War) 🐯</span>`;
function poemCardHTML() {
  const { poem, open } = todaysPoem();
  return `<details class="card poem-card" ${open ? 'open' : ''}><summary>💌 A poem for you · ${esc(poem.title)}</summary>${poemHTML(poem)}</details>`;
}

/* ---------- reveal check-in consequences ----------
   Mood/symptom taps can spawn an offer card higher up the page —
   scroll to it so the options are never missed. */
function revealOffer() {
  const rough = (current.mood !== null && current.mood <= 1) || current.symptoms.some(s => ROUGH_SYMPTOMS.includes(s));
  let el = document.querySelector('#adaptive-offer') || document.querySelector('#power-nudge');
  if (!el && rough) el = document.querySelector('.tier-grid'); // period week: the options ARE the menu
  if (!el) return;
  const card = el.closest('.card') || el;
  card.classList.add('attn');
  // smooth needs animation frames — fall back to instant when hidden or reduced-motion
  const smoothOK = !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  card.scrollIntoView({ behavior: smoothOK ? 'smooth' : 'auto', block: 'center' });
  setTimeout(() => card.classList.remove('attn'), 1700);
}

/* ---------- hearts ---------- */
function burstHearts(el) {
  const r = el.getBoundingClientRect();
  const emojis = ['💖', '💪', '✨', '💕', '🌸'];
  for (let i = 0; i < 9; i++) {
    const h = document.createElement('span');
    h.className = 'heart-burst';
    h.textContent = emojis[i % emojis.length];
    h.style.left = (r.left + 14 + Math.random() * (r.width - 28)) + 'px';
    h.style.top = (r.top - 4) + 'px';
    h.style.setProperty('--rot', (Math.random() * 50 - 25) + 'deg');
    h.style.animationDelay = (Math.random() * .22) + 's';
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 1500);
  }
}

/* ---------- theme ---------- */
// Dark only (Black Plum & Peony) — the palette lives in styles.css :root.
function applyTheme() {
  document.documentElement.dataset.theme = 'dark';
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-action]');
  if (!t) return;
  const a = t.dataset.action;

  if (a === 'toggle-set') {
    const i = +t.dataset.i, si = +t.dataset.s;
    const s = current.ex[i].sets[si];
    s.done = !s.done;
    syncEx(current.ex[i]);
    commit();
    if (current.ex[i].done) { // all sets ticked: fold it to one line after a beat
      const key = viewDate + '|' + current.ex[i].name;
      openDone.delete(key); justDone = key;
      setTimeout(() => {
        if (justDone !== key) return;
        justDone = null;
        if (!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) renderToday(); // never yank the keyboard
      }, 700);
    }
    if (s.done) {
      const meta = exMeta(current.day, current.ex[i].name);
      const rest = meta && meta.rest ? parseInt(meta.rest, 10) : 60;
      if (rest) startRest(rest);
    }
    renderToday();
  }
  else if (a === 'copy-sets') {
    const i = +t.dataset.i, sets = current.ex[i].sets;
    if (sets.length) { const f = sets[0]; sets.forEach((s, k) => { if (k) { s.w = f.w; s.r = f.r; } }); syncEx(current.ex[i]); commit(); renderToday(); }
  }
  else if (a === 'toggle-ramp') {
    const n = t.dataset.name, i = +t.dataset.i;
    current.ramp[n] = current.ramp[n] || [false, false];
    current.ramp[n][i] = !current.ramp[n][i];
    commit(); renderToday();
  }
  else if (a === 'toggle-cardio') { current.cardioDone = !current.cardioDone; if (current.cardioDone) current.cardioSkipped = false; commit(); renderToday(); }
  else if (a === 'ny-wish') { burstHearts(t); state.nyWish = '2027'; save(); setTimeout(renderToday, 900); }
  else if (a === 'open-done') { openDone.add(t.dataset.key); renderToday(); }
  else if (a === 'close-done') { openDone.delete(t.dataset.key); renderToday(); }
  else if (a === 'toggle-cues') { t.closest('.ex-row').classList.toggle('show-cues'); }
  else if (a === 'toggle-swaps') { t.closest('.ex-row').classList.toggle('show-swaps'); }
  else if (a === 'pain-swap') {
    // FIX 3: persist the swap to its safe alternative everywhere; never re-suggest it
    const orig = t.dataset.orig;
    if (current.swaps && current.swaps[orig]) delete current.swaps[orig];
    state.unavailable[orig] = true;
    save();
    current = buildLog(viewDate, current.day); commit();
    renderToday();
    setTimeout(() => alert('Swapped for good 💛 — you won\'t be shown that one again. You can undo this anytime in Settings → My gym. And if pain keeps showing up, a quick physio visit is always worth it.'), 30);
  }
  else if (a === 'set-express') {
    const v = t.dataset.v === '1';
    if (current.express !== v) { current.express = v; current.chosen = true; commit(); current = buildLog(viewDate, current.day); commit(); renderToday(); }
  }
  else if (a === 'swap-pick') {
    const orig = t.dataset.orig, alt = t.dataset.alt;
    if (alt) current.swaps[orig] = alt; else delete current.swaps[orig];
    const rebuilt = blankLog(viewDate, current.day, current.express); // keep today's lunch/full shape
    rebuilt.lighter = current.lighter;
    if (rebuilt.lighter) applyLighter(rebuilt, viewDate, current.day);
    applySwaps(rebuilt, current.swaps, current.day);
    // keep ticked values for unchanged rows
    const byName = {}; current.ex.forEach(x => { byName[x.name] = x; });
    rebuilt.ex = rebuilt.ex.map(x => byName[x.name] ? { ...x, ...byName[x.name] } : x);
    ['notes', 'completed', 'mood', 'lighter', 'chosen', 'cardioDone', 'cardioSkipped', 'cardioBonus', 'cardioLog', 'morningLight', 'suppTimes', 'offerDismissed', 'headache'].forEach(k => rebuilt[k] = current[k]);
    ['symptoms', 'habits', 'supps', 'posture', 'hips', 'stretch', 'squat', 'wind'].forEach(k => rebuilt[k] = current[k]);
    rebuilt.ramp = current.ramp;
    current = rebuilt; commit(); renderToday();
  }
  else if (a === 'toggle-posture') { const i = +t.dataset.i; current.posture[i] = !current.posture[i]; commit(); renderToday(); }
  else if (a === 'toggle-hips') { const i = +t.dataset.i; current.hips[i] = !current.hips[i]; commit(); renderToday(); }
  else if (a === 'toggle-squat') { const i = +t.dataset.i; current.squat[i] = !current.squat[i]; commit(); renderToday(); }
  else if (a === 'toggle-stretch') { const i = +t.dataset.i; current.stretch[i] = !current.stretch[i]; commit(); renderToday(); }
  else if (a === 'toggle-wind') { const i = +t.dataset.i; current.wind[i] = !current.wind[i]; commit(); renderToday(); }
  else if (a === 'mood') { const i = +t.dataset.i; current.mood = current.mood === i ? null : i; commit(); renderToday(); revealOffer(); }
  else if (a === 'symptom') {
    const s = t.dataset.s; const ix = current.symptoms.indexOf(s);
    ix === -1 ? current.symptoms.push(s) : current.symptoms.splice(ix, 1);
    commit(); renderToday();
    // ticking Headache opens its details panel right here — don't scroll away from it
    if (!(s === 'Headache' && ix === -1)) revealOffer();
  }
  else if (a === 'ha') {
    const f = t.dataset.f, v = t.dataset.v, spec = HEADACHE_FORM[f];
    const h = current.headache = current.headache || {};
    if (spec.multi) {
      let arr = Array.isArray(h[f]) ? h[f] : [];
      if (arr.includes(v)) arr = arr.filter(x => x !== v);
      else if (f === 'meds') arr = v === 'Nothing' ? ['Nothing'] : arr.filter(x => x !== 'Nothing').concat(v);
      else arr = arr.concat(v);
      h[f] = arr;
      if (f === 'meds' && !arr.some(m => m !== 'Nothing')) delete h.helped;
    } else {
      h[f] = h[f] === v ? '' : v;
    }
    commit(); renderToday();
  }
  else if (a === 'share-headaches') {
    const text = buildHeadacheText();
    if (navigator.share) { navigator.share({ title: 'Headache diary', text }).catch(() => {}); }
    else if (navigator.clipboard) { navigator.clipboard.writeText(text).then(() => alert('Headache diary copied — paste it into a message or show it at your appointment 🤍')); }
    else { prompt('Copy your headache diary:', text); }
  }
  else if (a === 'habit') { const s = t.dataset.s; const ix = current.habits.indexOf(s); ix === -1 ? current.habits.push(s) : current.habits.splice(ix, 1); commit(); renderToday(); }
  else if (a === 'supp') {
    const k = t.dataset.k;
    if (!Array.isArray(current.supps)) current.supps = [];
    if (!current.suppTimes) current.suppTimes = {};
    const ix = current.supps.indexOf(k);
    if (ix === -1) { current.supps.push(k); if (viewDate === todayISO()) current.suppTimes[k] = nowTimeLabel(); }
    else { current.supps.splice(ix, 1); delete current.suppTimes[k]; }
    commit(); renderToday();
  }
  else if (a === 'cardio-bonus') { current.cardioBonus = !current.cardioBonus; commit(); renderToday(); }
  else if (a === 'morning-light') { current.morningLight = !current.morningLight; commit(); renderToday(); }
  else if (a === 'ptab-len' || a === 'ptab-per') {
    state.periodTab = Object.assign({ len: 10, perDay: 1, start: null }, state.periodTab);
    state.periodTab[a === 'ptab-len' ? 'len' : 'perDay'] = +t.dataset.v;
    save(); renderSettings();
  }
  else if (a === 'ptab-go') {
    const el = document.getElementById('ptab-date');
    state.periodTab = Object.assign({ len: 10, perDay: 1 }, state.periodTab, { start: (el && el.value) || todayISO() });
    save(); render();
  }
  else if (a === 'ptab-stop') { state.periodTab.start = null; save(); render(); }
  else if (a === 'toggle-supp') {
    const k = t.dataset.k;
    if (state.suppsOff[k]) delete state.suppsOff[k]; else state.suppsOff[k] = true;
    save(); renderSettings();
  }
  // saved sets survive: renderToday rebuilds the lighter plan and merges them back in
  else if (a === 'lighter') { current.lighter = true; commit(); renderToday(); }
  else if (a === 'offer-gentle') {
    if (loggedSetsToday() && !confirm('Switch to a gentle session? The sets you\'ve logged so far today won\'t carry over.')) return;
    const g = 'gentle-' + (state.gentleLast === 'A' ? 'B' : 'A'); state.gentleLast = g.slice(-1); current = buildLog(viewDate, g); current.day = g; current.chosen = true; commit(); save(); renderToday(); }
  else if (a === 'offer-no') { current.offerDismissed = true; commit(); renderToday(); }
  else if (a === 'menu-pick') {
    let v = t.dataset.day;
    if (/^\d$/.test(v)) v = +v;
    if (v !== current.day && loggedSetsToday() && !confirm('Switch to a different session? The sets you\'ve logged so far today won\'t carry over.')) return;
    if (String(v).startsWith('gentle')) state.gentleLast = String(v).slice(-1);
    current = buildLog(viewDate, v); current.day = v; current.chosen = true; commit(); save(); renderToday();
  }
  else if (a === 'cycle-rest') { current = buildLog(viewDate, 'cycle-rest'); current.day = 'cycle-rest'; current.completed = true; current.chosen = true; commit(); renderToday(); }
  else if (a === 'prompt-accept') {
    const id = t.dataset.id;
    state.prompts[id] = { done: true };
    if (id === 'volumeBump') state.phase1 = true;
    if (id === 'deload') { state.deloadUntil = addDays(todayISO(), 7); state.lastDeload = todayISO(); }
    if (id.startsWith('plateau-')) state.prompts[id] = { snooze: addDays(todayISO(), 42) };
    save(); render();
  }
  else if (a === 'prompt-later') { state.prompts[t.dataset.id] = { snooze: addDays(todayISO(), 14) }; save(); render(); }
  else if (a === 'fame-flip') { t.classList.toggle('flipped'); }
  else if (a === 'finish') {
    current.completed = !current.completed;
    if (current.completed && !current.cardioDone) current.cardioSkipped = true;
    commit();
    if (current.completed) burstHearts(t);
    renderToday();
  }
  else if (a === 'prev-day') { viewDate = addDays(viewDate, -1); render(); }
  else if (a === 'next-day') { viewDate = addDays(viewDate, 1); render(); }
  else if (a === 'goto-today') { viewDate = todayISO(); render(); }
  else if (a === 'open-date') { viewDate = t.dataset.date; activeTab = 'today'; render(); window.scrollTo(0, 0); }
  else if (a === 'goto-cycle') { activeTab = 'cycle'; render(); window.scrollTo(0, 0); }
  else if (a === 'quote-new') { currentQuote = randomContent(); const card = $('#quote-card'); if (card) card.outerHTML = quoteCardHTML(currentQuote); }
  else if (a === 'pregnant-on') {
    if (confirm('Pause training programming? All your history stays safe, and you can resume anytime.')) { state.pregnant = true; save(); render(); }
  }
  else if (a === 'pregnant-off') { state.pregnant = false; save(); render(); }
  else if (a === 'break-on') {
    if (confirm('Step away for a bit? Everything stays saved, and nothing here keeps score while you\'re gone.')) { state.onBreak = true; save(); render(); }
  }
  else if (a === 'break-off') { state.onBreak = false; startEaseBack(); save(); render(); }
  else if (a === 'ease-back') { startEaseBack(); save(); render(); }
  // Return Mode actions (council v2): tapping any of these logs the day as completed
  // and starts a 5-week ease-back the first time anything is tapped. The "rest" path is
  // affirmative — the kindness reviewer flagged that a rest tap needs its own
  // "today's rest counts" state, not silent absence.
  else if (a === 'return-walk') {
    current = buildLog(viewDate, 'walk'); current.day = 'walk'; current.completed = true; current.chosen = true;
    if (!easingBack()) startEaseBack();
    commit(); save(); renderToday();
  }
  else if (a === 'return-stretch') {
    // open the day so the stretches themselves are right there to follow
    current = buildLog(viewDate, 'stretch'); current.day = 'stretch'; current.chosen = true;
    state.returnModeExpandedOn = todayISO();
    if (!easingBack()) startEaseBack();
    commit(); save(); renderToday(); window.scrollTo(0, 0);
  }
  else if (a === 'return-rest') {
    current = buildLog(viewDate, 'cycle-rest'); current.day = 'cycle-rest'; current.completed = true; current.chosen = true;
    if (!easingBack()) startEaseBack();
    commit(); save(); renderToday();
  }
  else if (a === 'return-expand') {
    state.returnModeExpandedOn = todayISO(); save();
    if (!easingBack()) startEaseBack();
    renderToday(); window.scrollTo(0, 0);
  }
  else if (a === 'return-headache') {
    // logging a headache isn't "coming back to training" — no ease-back trigger
    state.returnModeExpandedOn = todayISO(); save();
    if (!current.symptoms.includes('Headache')) current.symptoms.push('Headache');
    commit(); renderToday();
    const p = document.querySelector('.ha-panel'); if (p) p.scrollIntoView({ block: 'center' });
  }
  else if (a === 'onboard-done') { state.onboarded = true; save(); renderToday(); }
  else if (a === 'toggle-equip') { const n = t.dataset.name; if (state.unavailable[n]) delete state.unavailable[n]; else state.unavailable[n] = true; save(); renderSettings(); }
  else if (a === 'period-start') {
    const lp = lastPeriod();
    if (lp && daysBetween(lp.start, todayISO()) < 10 && !confirm('Your last period started less than 10 days ago. Log a new one anyway?')) return;
    state.periods.push({ start: todayISO(), end: null });
    save(); render();
  }
  else if (a === 'period-end') {
    const lp = lastPeriod();
    if (lp && !lp.end) { lp.end = todayISO(); save(); render(); }
  }
  else if (a === 'undo-period') {
    if (confirm('Remove the most recent period entry?')) { state.periods.pop(); save(); render(); }
  }
  else if (a === 'cal-prev' || a === 'cal-next') {
    const [y, m] = calCursor.split('-').map(Number);
    const d = new Date(y, m - 1 + (a === 'cal-next' ? 1 : -1), 1);
    calCursor = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    renderCycle();
  }
  else if (a === 'share') {
    const text = buildShareText();
    if (navigator.share) { navigator.share({ title: 'SwoleSammy update', text }).catch(() => {}); }
    else if (navigator.clipboard) { navigator.clipboard.writeText(text).then(() => alert('Update copied — paste it anywhere 💌')); }
    else { prompt('Copy your update:', text); }
  }
  else if (a === 'export') {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `swolesammy-backup-${todayISO()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    state.lastExport = todayISO(); save();
    if (activeTab === 'today') renderToday();
  }
  else if (a === 'reset') {
    if (confirm('Erase ALL data on this device? This cannot be undone.')) {
      state = defaultState(); save(); viewDate = todayISO(); applyTheme(); render();
    }
  }
});

document.addEventListener('input', e => {
  const t = e.target.closest('[data-action]');
  if (!t) return;
  const a = t.dataset.action;
  if (a === 'set-field') {
    const i = +t.dataset.i, si = +t.dataset.s;
    current.ex[i].sets[si][t.dataset.field] = t.value;
    syncEx(current.ex[i]);
    commit();
    // keep the warm-up set suggestions in sync with the working weight (set 1)
    if (t.dataset.field === 'w' && si === 0) {
      const row = t.closest('.ex-row');
      const labels = row ? row.querySelectorAll('.ramp-label') : [];
      if (labels.length) {
        const e2 = current.ex[i];
        const rw = rampWeights(e2, lastPerf(e2.name, viewDate));
        labels.forEach(el => { el.textContent = rampLabelText(+el.dataset.r, rw); });
      }
    }
  }
  else if (a === 'notes') { current.notes = t.value; commit(); }
  else if (a === 'ha-notes') { current.headache = current.headache || {}; current.headache.notes = t.value; commit(); }
  else if (a === 'cardio-field') { if (!current.cardioLog) current.cardioLog = {}; current.cardioLog[t.dataset.field] = t.value; commit(); }
});

document.addEventListener('change', e => {
  const t = e.target.closest('[data-action]');
  if (!t) return;
  const a = t.dataset.action;
  if (a === 'set-day') {
    let v = t.value;
    if (/^\d$/.test(v)) v = +v;
    if (v !== current.day && loggedSetsToday() && !confirm('Switch to a different session? The sets you\'ve logged so far today won\'t carry over.')) { renderToday(); return; }
    if (String(v).startsWith('gentle')) state.gentleLast = String(v).slice(-1);
    current = buildLog(viewDate, v);
    current.day = v;
    current.chosen = true;
    commit(); save(); renderToday();
  }
  else if (a === 'set-start') {
    if (!t.value) return;
    const lp = lastPeriod();
    if (lp) lp.start = t.value; else state.periods.push({ start: t.value, end: null });
    state.periods.sort((x, y) => x.start < y.start ? -1 : 1);
    save(); render();
  }
  else if (a === 'set-end') {
    const lp = lastPeriod();
    if (lp && t.value && t.value >= lp.start) { lp.end = t.value; save(); render(); }
  }
  else if (a === 'set-week') {
    if (!t.value) return;
    const w = +t.value;
    const start = addDays(todayISO(), -(w - 1) * 7);
    const lp = lastPeriod();
    if (lp && !lp.end) lp.start = start;
    else state.periods.push({ start, end: null });
    state.periods.sort((x, y) => x.start < y.start ? -1 : 1);
    save(); render();
  }
  else if (a === 'chart-ex') { chartExercise = t.value; renderProgress(); }
  else if (a === 'import') {
    const file = t.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
        if (obj(data) && (obj(data.logs) || Array.isArray(data.periods)) && (data.logs === undefined || obj(data.logs)) && (data.periods === undefined || Array.isArray(data.periods))) {
          if (!confirm('Restore this backup? It replaces everything on this phone with what is in the file.')) return;
          const fresh = defaultState();
          state = Object.assign(defaultState(), data);
          // a field that should hold a list or a set of entries never comes back as text or null
          for (const k in fresh) if (fresh[k] && typeof fresh[k] === 'object' && (!state[k] || typeof state[k] !== 'object' || Array.isArray(state[k]) !== Array.isArray(fresh[k]))) state[k] = fresh[k];
          state.periods = (state.periods || []).filter(x => x && x.start).sort((x, y) => x.start < y.start ? -1 : 1);
          save(); applyTheme(); render();
          alert('Backup restored 🎉');
        } else alert("That file doesn't look like a SwoleSammy backup.");
      } catch (err) { alert('Could not read that file.'); }
    };
    reader.readAsText(file);
  }
});

document.querySelectorAll('.nav-btn').forEach(b => {
  b.addEventListener('click', () => { activeTab = b.dataset.tab; render(); window.scrollTo(0, 0); });
});

/* ---------- boot ---------- */
applyTheme();
// silent app-open log (kindness rule: presence counts, not just performance)
if (!Array.isArray(state.appOpenDates)) state.appOpenDates = [];
if (!state.appOpenDates.includes(todayISO())) {
  state.appOpenDates.push(todayISO());
  // keep it bounded — 400 days is plenty of runway for any narrative use
  if (state.appOpenDates.length > 400) state.appOpenDates = state.appOpenDates.slice(-400);
  save();
}
currentQuote = dailyContent();
render();
// reopened mid-session (phones often reload the app after a lock): land on the next exercise, not the top
if (activeTab === 'today' && viewDate === todayISO() && (current.ex || []).some(e => (e.sets || []).some(s => s.done))) {
  const next = [...document.querySelectorAll('.ex-row:not(.done)')].find(r => r.querySelector('[data-action="toggle-set"]'));
  if (next) { history.scrollRestoration = 'manual'; next.scrollIntoView({ block: 'start', behavior: 'instant' }); scrollBy({ top: -12, behavior: 'instant' }); }
}
// phones keep the app alive overnight: when it comes back on a new day, move from yesterday to today
let shownToday = todayISO();
function catchUpDay() {
  const t = todayISO();
  if (t === shownToday) return;
  if (viewDate === shownToday) viewDate = t;
  shownToday = t; currentQuote = dailyContent(); render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) catchUpDay(); });
addEventListener('pageshow', catchUpDay);
// open on New Year's Eve: the wish lands at 00:00:01 without a reload
const nyIn = new Date(2027, 0, 1, 0, 0, 1) - Date.now();
if (nyIn > 0 && nyIn < 864e5) setTimeout(() => { catchUpDay(); const c = $('.ny-card'); if (c) burstHearts(c); }, nyIn);
const splash = $('#splash');
if (splash) { splash.classList.add('bye'); setTimeout(() => splash.remove(), 600); }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
