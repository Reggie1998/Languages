'use strict';
/* languageLearn — daily lessons, 3-a-day frequency words, spaced review and small quizzes. */

const COURSES = window.COURSES || {};
const LS_KEY = 'languageLearn.progress';
const BOX_DAYS = [0, 1, 2, 4, 8, 16, 32]; // Leitner box -> days until the next review
const MAX_BOX = BOX_DAYS.length - 1;
const PASS = 0.7;

// ---------------------------------------------------------------- state

let state = null;
let saveTimer = null;
let savePending = false;
// 'pc': saved by the local server to data/progress.json (npm start / npm run lan)
// 'device': no server (installed from GitHub Pages, or server off): saved in this browser only
let storage = 'device';

function defaults() {
  return {
    version: 1,
    settings: { lang: 'lt', wordsPerDay: 3, ptVoice: 'pt-BR', rate: 0.85, autoSpeak: true, speechCheck: true, appearance: 'auto' },
    courses: {},
  };
}

// ---- progress comes from localStorage, the server (anyone on the Wi-Fi in LAN mode) or a backup file:
// rebuild it from known fields only, so nothing unexpected can reach the page.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TASK_IDS = ['lesson', 'task', 'words', 'review', 'quiz'];
const isDate = (v) => typeof v === 'string' && DATE_RE.test(v);
const int = (v, min, max, dflt) => (Number.isInteger(v) && v >= min && v <= max ? v : dflt);
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function sanitizeState(raw) {
  const d = defaults();
  const out = defaults();
  if (!isObj(raw)) return out;
  const st = isObj(raw.settings) ? raw.settings : {};
  out.settings = {
    lang: COURSES[st.lang] && Object.prototype.hasOwnProperty.call(COURSES, st.lang) ? st.lang : d.settings.lang,
    wordsPerDay: int(st.wordsPerDay, 1, 10, d.settings.wordsPerDay),
    ptVoice: ['pt-BR', 'pt-PT'].includes(st.ptVoice) ? st.ptVoice : d.settings.ptVoice,
    rate: [0.7, 0.85, 1].includes(st.rate) ? st.rate : d.settings.rate,
    autoSpeak: typeof st.autoSpeak === 'boolean' ? st.autoSpeak : d.settings.autoSpeak,
    speechCheck: typeof st.speechCheck === 'boolean' ? st.speechCheck : d.settings.speechCheck,
    appearance: ['auto', 'light', 'dark'].includes(st.appearance) ? st.appearance : d.settings.appearance,
  };
  const courses = isObj(raw.courses) ? raw.courses : {};
  for (const c of Object.values(COURSES)) {
    const src = isObj(courses[c.id]) && Object.prototype.hasOwnProperty.call(courses, c.id) ? courses[c.id] : null;
    if (!src) continue;
    const wordSet = new Set(c.words.map((x) => x.w));
    const lessonSet = new Set(c.lessons.map((l) => l.id));
    const has = (obj, k) => isObj(obj) && Object.prototype.hasOwnProperty.call(obj, k);
    const res = { words: {}, lessons: {}, days: {} };
    for (const w of wordSet) {
      if (!has(src.words, w) || !isObj(src.words[w])) continue;
      const r = src.words[w];
      if (!isDate(r.due) || !isDate(r.added)) continue;
      res.words[w] = { box: int(r.box, 1, MAX_BOX, 1), due: r.due, added: r.added, right: int(r.right, 0, 1e6, 0), wrong: int(r.wrong, 0, 1e6, 0) };
      if (isDate(r.last)) res.words[w].last = r.last;
    }
    for (const id of lessonSet) if (has(src.lessons, id) && isDate(src.lessons[id])) res.lessons[id] = src.lessons[id];
    if (isObj(src.days)) {
      for (const k of Object.keys(src.days)) {
        const day = src.days[k];
        if (!isDate(k) || !isObj(day)) continue;
        const words = (list) => (Array.isArray(list) ? list.filter((w) => typeof w === 'string' && wordSet.has(w)) : []);
        const nd = {
          newWords: words(day.newWords),
          lesson: typeof day.lesson === 'string' && lessonSet.has(day.lesson) ? day.lesson : null,
          done: {},
          reviewCount: int(day.reviewCount, 0, 1e5, 0),
        };
        for (const t of TASK_IDS) if (isObj(day.done) && day.done[t] === true) nd.done[t] = true;
        if (day.complete === true) nd.complete = true;
        const score = int(day.quizScore, 0, 100, null);
        if (score !== null) nd.quizScore = score;
        if (Array.isArray(day.extra)) nd.extra = words(day.extra);
        res.days[k] = nd;
      }
    }
    if (isObj(src.bunny)) {
      const b = src.bunny;
      res.bunny = { carrots: int(b.carrots, 0, 1e6, 0), eaten: int(b.eaten, 0, 1e6, 0), pats: int(b.pats, 0, 1e7, 0) };
      if (isDate(b.fedDay)) { res.bunny.fedDay = b.fedDay; res.bunny.fedToday = int(b.fedToday, 0, 100, 0); }
      if (isDate(b.earnDay)) { res.bunny.earnDay = b.earnDay; res.bunny.answerCarrots = int(b.answerCarrots, 0, 1000, 0); }
    }
    out.courses[c.id] = res;
  }
  return out;
}

async function loadState() {
  let fromServer = null;
  storage = 'device';
  try {
    const r = await fetch('api/progress', { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('application/json')) {
      fromServer = await r.json();
      storage = 'pc';
    }
  } catch { /* no server: keep everything on this device */ }
  let local = null;
  try { local = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch { /* ignore */ }
  const base = fromServer && fromServer.version ? fromServer : local && local.version ? local : defaults();
  state = sanitizeState(base);
}

function save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch { /* ignore */ }
  if (storage !== 'pc') return;
  clearTimeout(saveTimer);
  savePending = true;
  saveTimer = setTimeout(() => {
    fetch('api/progress', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) })
      .catch(() => { /* the copy in localStorage is kept either way */ })
      .finally(() => { savePending = false; });
  }, 250);
}

const course = () => COURSES[state.settings.lang];
function cs() {
  const id = state.settings.lang;
  state.courses[id] = state.courses[id] || { words: {}, lessons: {}, days: {} };
  return state.courses[id];
}

// ---------------------------------------------------------------- dates

function dayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}
const today = () => dayKey();
function prettyDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

// ---------------------------------------------------------------- helpers

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, n) => shuffle(a).slice(0, n);
const view = () => $('#view');

function wordByKey(w) { return course().words.find((x) => x.w === w); }
function rankOf(w) { return course().words.findIndex((x) => x.w === w) + 1; }

function strip(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[.,!?¿¡;:"'„“”«»()]/g, '').replace(/\s+/g, ' ').trim();
}
function norm(s) {
  return String(s).toLowerCase().normalize('NFC').replace(/[.,!?¿¡;:"'„“”«»()]/g, '').replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------- audio: files, device voices, Forvo

// Pre-generated audio (scripts/make-audio.js) is preferred: same voice on every device, works offline.
// public/audio/manifest.json lists which texts have a file for which voice.
// Human recordings (made in the Recording studio) are listed under "recorded" and play before the generated voice.
let audioManifest = { ext: 'mp3', voices: {} };
const audioSets = {};      // generated voice: locale -> Set of keys
const recordedSets = {};   // human recordings: locale -> Set of keys
const validKey = (f) => typeof f === 'string' && /^[0-9a-z]+$/.test(f);
const validLocale = (l) => /^[a-z]{2}-[A-Z]{2}$/.test(l);
async function loadAudioManifest() {
  try {
    const r = await fetch('audio/manifest.json', { cache: 'no-cache' });
    if (!r.ok) return;
    const m = await r.json();
    if (!m || typeof m !== 'object') return;
    audioManifest = { ext: m.ext === 'wav' ? 'wav' : 'mp3', voices: {} };
    for (const [voice, info] of Object.entries(m.voices || {})) {
      if (!validLocale(voice) || !info || !Array.isArray(info.files)) continue;
      audioManifest.voices[voice] = { name: String(info.name || ''), count: info.files.length };
      audioSets[voice] = new Set(info.files.filter(validKey));
    }
    for (const [locale, info] of Object.entries(m.recorded || {})) {
      if (!validLocale(locale) || !info || !Array.isArray(info.files)) continue;
      recordedSets[locale] = new Set(info.files.filter(validKey));
    }
  } catch { /* no audio files: device voices / Forvo are used */ }
}
function recordedUrl(locale, key) { return `audio/recorded/${locale}/${key}.wav`; }

let voices = [];
function loadVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = () => { loadVoices(); }; }

function speechLang() {
  return state.settings.lang === 'pt' ? state.settings.ptVoice : course().speech;
}
function audioUrl(text) {
  const voice = speechLang();
  const key = LLShared.audioKey(text);
  if (recordedSets[voice] && recordedSets[voice].has(key)) return recordedUrl(voice, key);
  return audioSets[voice] && audioSets[voice].has(key) ? `audio/${voice}/${key}.${audioManifest.ext}` : null;
}
const recordedCount = (locale = speechLang()) => (recordedSets[locale] ? recordedSets[locale].size : 0);
function hasAudioFiles() { const v = audioManifest.voices[speechLang()]; return !!(v && v.count) || recordedCount() > 0; }
function findVoice() {
  const want = speechLang().toLowerCase();
  const prefix = want.split('-')[0];
  const exact = voices.filter((v) => v.lang.toLowerCase().replace('_', '-') === want);
  const loose = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  const list = exact.length ? exact : loose;
  return list.find((v) => /natural|online/i.test(v.name)) || list[0] || null;
}
function canSpeak() { return !!(window.speechSynthesis && findVoice()); }
/** Can this exact text be played (file or device voice)? */
function canSay(text) { return !!audioUrl(text) || canSpeak(); }

const player = new Audio();
function stopAudio() {
  player.pause();
  if (window.speechSynthesis) speechSynthesis.cancel();
}
/** Play a text. Resolves when playback ends (or right away if nothing could play). */
function speak(text) {
  stopAudio();
  const url = audioUrl(text);
  if (url) {
    return new Promise((resolve) => {
      player.src = url;
      player.playbackRate = state.settings.rate;
      player.onended = player.onerror = () => resolve(true);
      player.play().catch(() => (speakWithVoice(text) ? resolve(true) : resolve(false)));
    });
  }
  return new Promise((resolve) => { if (!speakWithVoice(text, resolve)) resolve(false); });
}
function speakWithVoice(text, done) {
  const v = findVoice();
  if (!v) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = v; u.lang = v.lang; u.rate = state.settings.rate;
  if (done) u.onend = u.onerror = () => done(true);
  speechSynthesis.speak(u);
  return true;
}
function speakBtn(text) {
  if (canSay(text)) return `<button class="speak" title="Listen" data-say="${esc(text)}">🔊</button>`;
  const url = `https://forvo.com/search/${encodeURIComponent(text)}/${course().forvo}/`;
  return `<a class="speak" title="No ${esc(course().name)} audio on this device: hear it on Forvo" href="${url}" target="_blank" rel="noopener">🔊</a>`;
}

// ---------------------------------------------------------------- your voice: record & compare, speech check

const canRecord = () => !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const canCheckSpeech = () => !!Recognition && state.settings.speechCheck;

let recorder = null;      // active MediaRecorder
let myClip = null;        // { text, url } of the latest recording, kept in memory only

async function toggleRecording(text, btn, onDone) {
  if (recorder) { recorder.stop(); return; }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    alert('Microphone access was blocked. Allow the microphone for this site to record yourself.');
    return;
  }
  stopAudio();
  const chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    recorder = null;
    if (myClip) URL.revokeObjectURL(myClip.url);
    myClip = { text, url: URL.createObjectURL(new Blob(chunks, { type: chunks[0] ? chunks[0].type : 'audio/webm' })) };
    onDone();
  };
  recorder.start();
  btn.textContent = '⏹ Stop';
  btn.classList.add('recording');
  setTimeout(() => { if (recorder) recorder.stop(); }, 6000);
}
function playMine() {
  if (!myClip) return Promise.resolve();
  stopAudio();
  return new Promise((resolve) => {
    player.src = myClip.url;
    player.playbackRate = 1;
    player.onended = player.onerror = () => resolve();
    player.play().catch(() => resolve());
  });
}

/** Listen once and return what the browser's speech recognition heard (up to 5 guesses). */
function listenOnce() {
  return new Promise((resolve, reject) => {
    const r = new Recognition();
    r.lang = speechLang();
    r.interimResults = false;
    r.maxAlternatives = 5;
    r.continuous = false;
    let got = [];
    r.onresult = (e) => { got = Array.from(e.results[0] || []).map((a) => a.transcript); };
    r.onerror = (e) => reject(new Error(e.error || 'error'));
    r.onend = () => resolve(got);
    stopAudio();
    r.start();
  });
}
/** Does any of the heard transcripts contain the target as whole words? (accents and case ignored) */
function heardIt(heard, targets) {
  const words = (s) => strip(s).split(' ').filter(Boolean);
  return heard.some((h) => {
    const hw = words(h);
    return targets.some((t) => {
      const tw = words(t);
      for (let i = 0; i + tw.length <= hw.length; i++) if (tw.every((x, k) => hw[i + k] === x)) return true;
      return false;
    });
  });
}
const SPEECH_ERRORS = {
  'not-allowed': 'Microphone access was blocked for this site.',
  'service-not-allowed': 'Speech recognition isn’t allowed here (on iPhone it doesn’t work in Home-Screen apps; try Safari itself).',
  'language-not-supported': 'This browser can’t recognise this language. Use “Record yourself” instead.',
  'network': 'Speech recognition needs an internet connection.',
  'no-speech': 'I didn’t hear anything. Tap and try again.',
  'audio-capture': 'No microphone was found.',
};
async function checkSpeech(targets) {
  try {
    const heard = await listenOnce();
    if (!heard.length) return { ok: false, heard, msg: SPEECH_ERRORS['no-speech'] };
    return { ok: heardIt(heard, targets), heard };
  } catch (e) {
    return { ok: false, heard: [], msg: SPEECH_ERRORS[e.message] || `Speech recognition stopped (${esc(e.message)}).`, failed: true };
  }
}

/** “Record yourself” and “Check my pronunciation” buttons for one word or phrase. */
function voiceTools(text, accept) {
  const parts = [];
  if (canRecord()) parts.push(`<button class="btn ghost small" data-rec="${esc(text)}">🎙 Record yourself</button>`);
  if (canCheckSpeech()) parts.push(`<button class="btn ghost small" data-check="${esc(text)}" data-accept="${esc(JSON.stringify(accept || [text]))}">🗣 Check my pronunciation</button>`);
  if (!parts.length) return '';
  return `<div class="voice-tools"><div class="btn-row" style="justify-content:center">${parts.join('')}</div><div class="voice-out small"></div></div>`;
}
function renderVoiceOut(box, html) { const out = box.querySelector('.voice-out'); if (out) out.innerHTML = html; }

document.addEventListener('click', async (e) => {
  if (e.target.closest('a[aria-disabled="true"]')) { e.preventDefault(); e.stopPropagation(); return; }
  const b = e.target.closest('[data-say]');
  if (b) { e.preventDefault(); speak(b.dataset.say); return; }

  const rec = e.target.closest('[data-rec]');
  if (rec) {
    const box = rec.closest('.voice-tools');
    const text = rec.dataset.rec;
    toggleRecording(text, rec, () => {
      rec.textContent = '🎙 Record again';
      rec.classList.remove('recording');
      renderVoiceOut(box, `<div class="btn-row" style="justify-content:center">
        <button class="btn small" data-compare="${esc(text)}">↔ Native, then me</button>
        <button class="btn ghost small" data-mine>▶ Just me</button></div>`);
    });
    return;
  }
  if (e.target.closest('[data-mine]')) { playMine(); return; }
  const cmp = e.target.closest('[data-compare]');
  if (cmp) { await speak(cmp.dataset.compare); await new Promise((r) => setTimeout(r, 350)); playMine(); return; }

  const chk = e.target.closest('[data-check]');
  if (chk && !chk.disabled) {
    const box = chk.closest('.voice-tools');
    let accept = [chk.dataset.check];
    try { accept = JSON.parse(chk.dataset.accept); } catch { /* keep default */ }
    chk.disabled = true;
    chk.textContent = '👂 Listening…';
    renderVoiceOut(box, '<span class="muted">Say it now.</span>');
    const res = await checkSpeech(accept);
    chk.disabled = false;
    chk.textContent = '🗣 Check again';
    renderVoiceOut(box, speechVerdict(res));
  }
});
function speechVerdict(res) {
  if (res.msg && !res.heard.length) return `<span class="muted">${res.msg}</span>`;
  const heard = res.heard[0] ? `Heard “${esc(res.heard[0])}”.` : '';
  return res.ok
    ? `<span class="good-text">✓ ${heard} Sounds right!</span>`
    : `<span class="bad-text">✗ ${heard} Not quite: listen again and retry.</span>`;
}

// ---------------------------------------------------------------- spaced repetition

function introduce(w) {
  const s = cs();
  if (s.words[w]) return;
  s.words[w] = { box: 1, due: addDays(today(), BOX_DAYS[1]), added: today(), right: 0, wrong: 0 };
}
/** Record an answer. schedule=true moves the word between Leitner boxes. */
function grade(w, ok, schedule) {
  const rec = cs().words[w];
  if (!rec) return;
  if (ok) rec.right++; else rec.wrong++;
  rec.last = today();
  if (!schedule) {
    if (!ok) { rec.box = 1; rec.due = addDays(today(), 1); }
    return;
  }
  rec.box = ok ? Math.min(MAX_BOX, rec.box + 1) : 1;
  rec.due = addDays(today(), BOX_DAYS[rec.box]);
}
function dueWords() {
  const s = cs(); const t = today();
  return course().words.filter((x) => s.words[x.w] && s.words[x.w].due <= t && s.words[x.w].added !== t).map((x) => x.w);
}
function learnedWords() { const s = cs(); return course().words.filter((x) => s.words[x.w]).map((x) => x.w); }

// ---------------------------------------------------------------- daily plan

function nextNewWords(n, exclude = []) {
  const s = cs();
  return course().words.filter((x) => !s.words[x.w] && !exclude.includes(x.w)).slice(0, n).map((x) => x.w);
}
function nextLesson() { const s = cs(); return course().lessons.find((l) => !s.lessons[l.id]) || null; }

function ensureDay() {
  const s = cs(); const t = today();
  if (!s.days[t]) {
    const lesson = nextLesson();
    s.days[t] = {
      newWords: nextNewWords(state.settings.wordsPerDay),
      lesson: lesson ? lesson.id : null,
      done: {},
      reviewCount: dueWords().length,
    };
    save();
  }
  return s.days[t];
}

function dayTasks(day) {
  const lesson = day.lesson ? course().lessons.find((l) => l.id === day.lesson) : null;
  const tasks = [];
  if (lesson) {
    tasks.push({ id: 'lesson', required: true });
    if (lesson.task) tasks.push({ id: 'task', required: true });
  }
  if (day.newWords.length) tasks.push({ id: 'words', required: true });
  if (day.reviewCount > 0) tasks.push({ id: 'review', required: true });
  tasks.push({ id: 'quiz', required: true });
  return tasks;
}
function dayComplete(day) { return dayTasks(day).every((t) => day.done[t.id]); }
function markDone(id) {
  const day = ensureDay();
  const fresh = !day.done[id];
  day.done[id] = true;
  const completedNow = !day.complete && dayComplete(day);
  if (completedNow) day.complete = true;
  save();
  if (fresh) rewardTask(id, completedNow);
}

function streak() {
  const s = cs();
  let k = today();
  if (!(s.days[k] && s.days[k].complete)) k = addDays(k, -1);
  let n = 0;
  while (s.days[k] && s.days[k].complete) { n++; k = addDays(k, -1); }
  return n;
}

// ---------------------------------------------------------------- look & rewards: carrots for Morkutė the bunny
// Lithuanian gets a creamy pink look and a bunny. Carrots are earned by learning
// (1 per right answer, up to 30 a day; 3 per daily task; a bonus for finishing the day
// and for streaks) and can be fed to the bunny, up to 5 a day. Tapping her gives her a pat.

const COURSE_LOOK = { lt: { theme: 'pink', themeColor: '#fcefea', themeColorDark: '#1d1418', bunny: true } };
const look = () => COURSE_LOOK[state.settings.lang] || {};

// Light or dark: Settings → Appearance, where "auto" follows the device.
const darkQuery = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
function isDark() {
  const a = state && state.settings ? state.settings.appearance : 'auto';
  return a === 'dark' || (a !== 'light' && !!(darkQuery && darkQuery.matches));
}
function applyLook() {
  const root = document.documentElement;
  const dark = isDark();
  const lk = state ? look() : {};
  root.dataset.mode = dark ? 'dark' : 'light';
  root.dataset.theme = lk.theme || '';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? lk.themeColorDark || '#16181b' : lk.themeColor || '#2f6f5e';
  const btn = document.getElementById('modeBtn');
  if (btn) {
    const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = dark ? SUN_ICON : MOON_ICON;
  }
}
const MOON_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor"/></svg>';
const SUN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5" fill="currentColor"/>'
  + [0, 45, 90, 135, 180, 225, 270, 315].map((r) => `<path d="M12 2.5v2.2" transform="rotate(${r} 12 12)"/>`).join('') + '</svg>';

/** The header button flips between light and dark (Settings → Appearance can go back to Auto). */
function toggleMode() {
  state.settings.appearance = isDark() ? 'light' : 'dark';
  save();
  applyLook();
  const sel = document.getElementById('appearance');
  if (sel) sel.value = state.settings.appearance;
}
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', () => { if (state) applyLook(); });
const ANSWER_CARROTS_PER_DAY = 30;
const FEEDS_PER_DAY = 5;
const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365];
const ACCESSORIES = [
  { at: 10, key: 'bow', name: 'a pink bow' },
  { at: 25, key: 'flower', name: 'a flower' },
  { at: 50, key: 'scarf', name: 'a Lithuanian scarf' },
];
const PRAISE = [['Puiku!', 'Great!'], ['Šaunu!', 'Awesome!'], ['Valio!', 'Hooray!'], ['Nuostabu!', 'Wonderful!'], ['Labai gerai!', 'Very good!']];
const BUNNY_SAYS = {
  pat: [['Ačiū!', 'Thank you!'], ['Dar!', 'More!'], ['Myliu tave!', 'I love you!'], ['Kaip gera!', 'That’s nice!'], ['Hi hi!', '(happy bunny noises)']],
  feed: [['Skanu!', 'Yummy!'], ['Ačiū už morką!', 'Thanks for the carrot!'], ['Mmm, morka!', 'Mmm, a carrot!'], ['Dar vieną?', 'One more?']],
  full: [['Pilnas pilvukas!', 'Tummy’s full!'], ['Užteks šiandien.', 'Enough for today.']],
  hungry: [['Labas!', 'Hi!'], ['Aš alkana…', 'I’m hungry…'], ['Gal morką?', 'A carrot, maybe?']],
};
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

function bunny() {
  const s = cs();
  s.bunny = s.bunny || { carrots: 0, eaten: 0, pats: 0 };
  return s.bunny;
}
function fedToday() { const b = bunny(); return b.fedDay === today() ? b.fedToday || 0 : 0; }

function renderCarrots(bump) {
  const el = $('#carrots');
  if (!el) return;
  el.textContent = look().bunny ? `🥕 ${bunny().carrots}` : '';
  if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
}

/** One carrot for a right answer, up to a daily limit. Returns whether one was given. */
function earnForAnswer() {
  if (!look().bunny) return false;
  const b = bunny(); const t = today();
  if (b.earnDay !== t) { b.earnDay = t; b.answerCarrots = 0; }
  if (b.answerCarrots >= ANSWER_CARROTS_PER_DAY) return false;
  b.answerCarrots++;
  b.carrots++;
  save();
  renderCarrots(true);
  return true;
}

function earn(n, title, big) {
  if (!look().bunny) return;
  bunny().carrots += n;
  save();
  renderCarrots(true);
  const [lt, en] = pickOne(PRAISE);
  celebrate(title, `${big ? `${lt} <span class="muted">(${en})</span> ` : ''}Pat pat! <b>+${n} 🥕</b>`, big);
}

function rewardTask(id, completedNow) {
  if (!look().bunny) return;
  if (completedNow) {
    const n = streak();
    const milestone = STREAK_MILESTONES.includes(n);
    earn(3 + 5 + (milestone ? 10 : 0), milestone ? `${n} days in a row!` : 'Every task done today!', true);
    return;
  }
  const names = { lesson: 'Lesson read', task: 'Mini task done', words: 'New words learned', review: 'Review done', quiz: 'Daily quiz passed' };
  earn(3, names[id] || 'Task done', false);
}

/** A little bunny pops up at the bottom with a pat. Tap to close. */
function celebrate(title, html, big) {
  const box = $('#toasts');
  if (!box) return;
  const t = document.createElement('div');
  t.className = `toast ${big ? 'big' : ''}`;
  t.innerHTML = `${bunnySvg({ cls: 'patting happy', eaten: bunny().eaten })}<div><b>${esc(title)}</b><div class="small">${html}</div></div>`;
  const close = () => { t.classList.add('leaving'); setTimeout(() => t.remove(), 300); };
  t.onclick = close;
  box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(close, big ? 5000 : 3000);
}

/** The bunny, as inline SVG. Accessories appear as she eats more carrots. */
function bunnySvg({ cls = '', eaten = 0 } = {}) {
  const has = (key) => eaten >= ACCESSORIES.find((a) => a.key === key).at;
  const ink = '#4a2a36'; const line = '#e8c3cb';
  return `<svg class="bunny ${cls}" viewBox="0 0 120 132" aria-hidden="true">
    <g class="ears">
      <g class="ear l"><ellipse cx="42" cy="36" rx="12" ry="30" fill="#fff" stroke="${line}" stroke-width="2"/><ellipse cx="42" cy="39" rx="6" ry="21" fill="#f8c9d3"/></g>
      <g class="ear r"><ellipse cx="78" cy="36" rx="12" ry="30" fill="#fff" stroke="${line}" stroke-width="2"/><ellipse cx="78" cy="39" rx="6" ry="21" fill="#f8c9d3"/></g>
    </g>
    ${has('scarf') ? `<g><rect x="30" y="108" width="60" height="6" rx="3" fill="#fdb913"/><rect x="30" y="114" width="60" height="6" fill="#006a44"/><rect x="30" y="120" width="60" height="6" rx="3" fill="#c1272d"/><rect x="74" y="118" width="9" height="13" rx="2" fill="#c1272d"/></g>` : ''}
    <ellipse cx="60" cy="82" rx="38" ry="34" fill="#fff" stroke="${line}" stroke-width="2"/>
    <g class="eyes-open"><circle cx="46" cy="78" r="4.5" fill="${ink}"/><circle cx="74" cy="78" r="4.5" fill="${ink}"/><circle cx="47.5" cy="76.5" r="1.5" fill="#fff"/><circle cx="75.5" cy="76.5" r="1.5" fill="#fff"/></g>
    <g class="eyes-happy" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"><path d="M40 80 q6 -7 12 0"/><path d="M68 80 q6 -7 12 0"/></g>
    <ellipse cx="37" cy="90" rx="7" ry="4" fill="#f9b9c8"/><ellipse cx="83" cy="90" rx="7" ry="4" fill="#f9b9c8"/>
    <path d="M55.5 85 h9 l-4.5 4.5 z" fill="#ee8aa4" stroke="#ee8aa4" stroke-width="1.5" stroke-linejoin="round"/>
    <path class="mouth" d="M60 90 q-3.5 5 -8 2.5 M60 90 q3.5 5 8 2.5" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>
    ${has('bow') ? '<g transform="translate(30 50) rotate(-15)"><path d="M0 0 l-11 -7 v14 z M0 0 l11 -7 v14 z" fill="#f17ca0" stroke="#d8577f" stroke-width="1.5" stroke-linejoin="round"/><circle r="3.5" fill="#d8577f"/></g>' : ''}
    ${has('flower') ? '<g transform="translate(88 52)">' + [0, 72, 144, 216, 288].map((r) => `<ellipse rx="4" ry="6.5" transform="rotate(${r}) translate(0 -6)" fill="#fff4b8" stroke="#f2c94c" stroke-width="1"/>`).join('') + '<circle r="3.5" fill="#f2994a"/></g>' : ''}
    <g class="munch-carrot"><path d="M60 94 l-6 20 q6 4 12 0 z" fill="#f28c28" stroke="#d9731b" stroke-width="1.5" stroke-linejoin="round"/><path d="M57 94 q3 -8 3 0 q3 -9 4 0" fill="#5aa84f" stroke="#3f8a37" stroke-width="1.5"/></g>
    <g class="paw"><ellipse cx="60" cy="30" rx="17" ry="11" fill="#fde3d6" stroke="${line}" stroke-width="2"/><circle cx="50" cy="24" r="3" fill="#f6b6c5"/><circle cx="60" cy="21" r="3" fill="#f6b6c5"/><circle cx="70" cy="24" r="3" fill="#f6b6c5"/></g>
    <g class="fx" font-size="14" fill="#e0587f"><text x="12" y="62">♥</text><text x="98" y="56">♥</text><text x="104" y="84">♥</text></g>
  </svg>`;
}

function bunnyCard(say) {
  const b = bunny();
  const fed = fedToday();
  const next = ACCESSORIES.find((a) => b.eaten < a.at);
  const [lt, en] = say || (b.carrots && fed < FEEDS_PER_DAY ? pickOne(BUNNY_SAYS.hungry) : fed >= FEEDS_PER_DAY ? pickOne(BUNNY_SAYS.full) : ['Labas!', 'Hi! Learn something to earn me carrots.']);
  return `<div class="card bunny-card" id="bunnyCard">
    <button class="bunny-btn" data-bunny="pat" title="Give Morkutė a pat">${bunnySvg({ eaten: b.eaten })}</button>
    <div class="bunny-side">
      <h3>Morkutė <span class="muted small">(“little carrot”)</span></h3>
      <div class="bubble">${esc(lt)} <span class="muted small">${esc(en)}</span></div>
      <div class="bunny-hearts" title="Carrots eaten today">${'♥'.repeat(fed)}${'♡'.repeat(FEEDS_PER_DAY - fed)}</div>
      <div class="small muted">🥕 ${b.carrots} to give · ${b.eaten} eaten · ${b.pats} pat${b.pats === 1 ? '' : 's'}</div>
      <div class="btn-row">
        <button class="btn small" data-bunny="feed" ${b.carrots > 0 && fed < FEEDS_PER_DAY ? '' : 'disabled'}>Feed a carrot 🥕</button>
        <button class="btn ghost small" data-bunny="pat">Pat 🤍</button>
      </div>
      ${next ? `<div class="small muted" style="margin-top:6px">${next.at - b.eaten} more carrot${next.at - b.eaten === 1 ? '' : 's'} until ${next.name}</div>` : ''}
    </div>
  </div>`;
}

function bunnyAction(act) {
  const b = bunny();
  let say; let cls;
  if (act === 'feed') {
    if (b.carrots <= 0 || fedToday() >= FEEDS_PER_DAY) return;
    const before = b.eaten;
    if (b.fedDay !== today()) { b.fedDay = today(); b.fedToday = 0; }
    b.carrots--; b.eaten++; b.fedToday++;
    say = fedToday() >= FEEDS_PER_DAY ? pickOne(BUNNY_SAYS.full) : pickOne(BUNNY_SAYS.feed);
    cls = 'munching happy';
    const unlocked = ACCESSORIES.find((a) => before < a.at && b.eaten >= a.at);
    if (unlocked) setTimeout(() => celebrate(`Morkutė got ${unlocked.name}!`, `She’s eaten ${b.eaten} carrots. Pat pat!`, true), 900);
  } else {
    b.pats++;
    say = pickOne(BUNNY_SAYS.pat);
    cls = 'patting happy';
  }
  save();
  renderCarrots();
  const card = $('#bunnyCard');
  if (!card) return;
  card.outerHTML = bunnyCard(say);
  const svg = $('#bunnyCard .bunny');
  svg.classList.add(...cls.split(' '));
  setTimeout(() => svg.classList.remove(...cls.split(' ')), 1400);
}

// ---------------------------------------------------------------- questions

function distractorPool(word) {
  const s = cs();
  const all = course().words.filter((x) => x.w !== word.w);
  const known = all.filter((x) => s.words[x.w]);
  const pool = known.length >= 12 ? known : all.slice(0, Math.max(40, known.length));
  // same part of speech first (harder, fairer distractors), then anything else
  const same = pool.filter((x) => x.pos === word.pos);
  return shuffle(same).concat(shuffle(pool.filter((x) => x.pos !== word.pos)));
}
function options(word, field) {
  const seen = new Set([strip(word[field])]);
  const out = [];
  for (const x of distractorPool(word)) {
    const k = strip(x[field]);
    if (!seen.has(k)) { seen.add(k); out.push(x[field]); }
    if (out.length === 3) break;
  }
  return shuffle([word[field], ...out]);
}

/** Build one question about a word. type: toEn | fromEn | type | listen | dictation | sentence | speak */
// ---------------------------------------------------------------- fill in the blank

/**
 * Where a word appears in its own example sentence: the exact form ("ir" in "Tu ir aš.") or an
 * inflected form sharing its stem ("laišką" for "laiškas"). Forms that look too different
 * ("esu" for "būti") aren't found, and those words get no fill-in-the-blank question.
 * Returns { before, answer, after, exact } or null.
 */
const clozeCache = new Map();
function clozeOf(word) {
  if (!word || !word.ex) return null;
  const cacheKey = `${course().id}|${word.w}`;
  if (clozeCache.has(cacheKey)) return clozeCache.get(cacheKey);
  const ex = word.ex.normalize('NFC');
  const base = word.w.normalize('NFC').toLowerCase();
  let hit = null;
  if (base.includes(' ')) {
    const i = ex.toLowerCase().indexOf(base);
    if (i >= 0) hit = { start: i, end: i + base.length, exact: true };
  } else {
    const tokens = [...ex.matchAll(/\p{L}+/gu)];
    let t = tokens.find((m) => m[0].toLowerCase() === base);
    const exact = !!t;
    if (!t && base.length > 3) {
      const stem = strip(base).slice(0, Math.max(3, base.length - 3));
      t = tokens.find((m) => strip(m[0]).startsWith(stem));
    }
    if (t) hit = { start: t.index, end: t.index + t[0].length, exact };
  }
  const res = hit ? { before: ex.slice(0, hit.start), answer: ex.slice(hit.start, hit.end), after: ex.slice(hit.end), exact: hit.exact } : null;
  clozeCache.set(cacheKey, res);
  return res;
}
const hasCloze = (w) => !!clozeOf(wordByKey(w));

// ---------------------------------------------------------------- letter-by-letter feedback

const TYPE_PUNCT = /[.,!?¿¡;:"'„“”«»()]/g;
const foldChar = (c) => c.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Line up what was typed with the answer (case and punctuation ignored, accents told apart). */
function letterDiff(given, target) {
  const clean = (s) => Array.from(String(s).normalize('NFC').replace(TYPE_PUNCT, '').replace(/\s+/g, ' ').trim());
  const a = clean(given); const b = clean(target);
  const n = a.length; const m = b.length;
  const d = Array.from({ length: n + 1 }, (_, i) => { const row = new Array(m + 1).fill(0); row[0] = i; return row; });
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = foldChar(a[i - 1]) === foldChar(b[j - 1]) ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    }
  }
  const ops = [];
  let i = n; let j = m;
  while (i > 0 || j > 0) {
    const cost = i > 0 && j > 0 && foldChar(a[i - 1]) === foldChar(b[j - 1]) ? 0 : 1;
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + cost) {
      ops.push({ g: a[i - 1], t: b[j - 1], type: cost ? 'sub' : a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 'ok' : 'accent' });
      i--; j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      ops.push({ g: a[i - 1], type: 'extra' }); i--;
    } else {
      ops.push({ t: b[j - 1], type: 'missing' }); j--;
    }
  }
  return { ops: ops.reverse(), distance: d[n][m], length: m };
}

/** "You wrote / Correct" with the wrong, missing and extra letters marked. Empty if the answers are too different to compare usefully. */
function diffHtml(diff) {
  if (diff.distance > Math.max(3, Math.ceil(diff.length / 2))) return '';
  const yours = diff.ops.map((o) => (o.type === 'missing' ? '<span class="d-missing">_</span>' : `<span class="d-${o.type}">${esc(o.g)}</span>`)).join('');
  const right = diff.ops.filter((o) => o.type !== 'extra').map((o) => `<span class="d-${o.type}">${esc(o.t)}</span>`).join('');
  return `<div class="diff"><div class="diff-row"><span class="muted small">You wrote</span><span class="diff-letters yours">${yours}</span></div>
    <div class="diff-row"><span class="muted small">Correct</span><span class="diff-letters right">${right}</span></div></div>`;
}

function wordQuestion(w, type) {
  const word = wordByKey(w);
  const L = course().name;
  switch (type) {
    case 'cloze': {
      const z = clozeOf(word);
      if (!z) return wordQuestion(w, 'type');
      return { kind: 'type', cloze: z, word: w, prompt: 'Fill in the missing word', sub: word.exEn, hint: z.exact ? '' : `a form of “${word.w}”`, answer: z.answer, accept: [z.answer, ...(z.exact ? word.alt || [] : [])] };
    }
    case 'toEn':
      return { kind: 'mc', word: w, prompt: `What does this mean?`, big: word.w, say: word.w, options: options(word, 'en'), answer: word.en };
    case 'fromEn':
      return { kind: 'mc', word: w, prompt: `Pick the ${L} word for`, big: word.en, options: options(word, 'w'), answer: word.w, sayAnswer: true };
    case 'listen':
      return { kind: 'mc', word: w, prompt: `Listen and pick the word you hear`, big: '🔊', say: word.w, autoSay: true, options: options(word, 'w'), answer: word.w };
    case 'dictation':
      return { kind: 'type', word: w, prompt: `Listen and type what you hear`, big: '🔊', say: word.w, autoSay: true, answer: word.w, accept: [word.w, ...(word.alt || [])] };
    case 'speak':
      return { kind: 'speak', word: w, prompt: `Say this out loud`, big: word.w, say: word.w, sub: word.en, answer: word.w, accept: [word.w, ...(word.alt || [])] };
    case 'sentence': {
      const others = shuffle(course().words.filter((x) => x.w !== w && x.exEn !== word.exEn)).slice(0, 3).map((x) => x.exEn);
      return { kind: 'mc', word: w, prompt: `What does this sentence mean?`, big: word.ex, say: word.ex, small: true, options: shuffle([word.exEn, ...others]), answer: word.exEn };
    }
    case 'type':
    default:
      return { kind: 'type', word: w, prompt: `Type the ${L} for`, big: word.en, answer: word.w, accept: [word.w, ...(word.alt || [])] };
  }
}
function lessonQuestions(lesson) {
  return (lesson.quiz || []).map((q) => ({ kind: 'mc', prompt: lesson.title, big: q.q, small: true, options: shuffle(q.a), answer: q.a[q.c], why: q.why }));
}
function reviewType(w) {
  const rec = cs().words[w];
  const box = rec ? rec.box : 1;
  if (box <= 1) return pick(['toEn', 'fromEn'], 1)[0];
  const audio = canSay(w);
  if (box === 2) return pick(['fromEn', 'sentence', audio ? 'listen' : 'toEn'], 1)[0];
  return pick(['type', hasCloze(w) ? 'cloze' : 'type', 'fromEn', 'sentence', audio ? 'dictation' : 'type'], 1)[0];
}

// ---------------------------------------------------------------- rendering: shell

function renderLangs() {
  $('#langs').innerHTML = Object.values(COURSES).map((c) =>
    `<button class="lang-btn ${c.id === state.settings.lang ? 'active' : ''}" data-lang="${c.id}" title="${esc(c.native)}">${esc(c.name)}</button>`).join('');
  $('#langs').onclick = (e) => {
    const b = e.target.closest('[data-lang]');
    if (!b) return;
    state.settings.lang = b.dataset.lang;
    save();
    route();
  };
}
function renderHeader(r) {
  renderLangs();
  applyLook();
  renderCarrots();
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === r));
  const n = streak();
  $('#streak').textContent = n ? `🔥 ${n} day${n === 1 ? '' : 's'}` : '';
  document.title = `${course().name} · languageLearn`;
}

let session = null; // active flashcard/quiz run, discarded on navigation

function route() {
  const hash = location.hash.replace(/^#\/?/, '') || 'today';
  const [r, arg] = hash.split('/');
  session = null;
  closeStudio();
  stopAudio();
  if (recorder) recorder.stop();
  renderHeader(r);
  window.scrollTo(0, 0);
  const views = { today: renderToday, lessons: renderLessons, lesson: () => renderLesson(arg), words: renderWords, practice: renderPractice, sources: renderSources, settings: renderSettings, studio: renderStudio, learn: renderLearnStart, quiz: () => startQuizRoute(arg) };
  (views[r] || renderToday)();
}

// ---------------------------------------------------------------- Today

function renderToday() {
  const c = course(); const s = cs(); const day = ensureDay(); const t = today();
  const lesson = day.lesson ? c.lessons.find((l) => l.id === day.lesson) : null;
  const dayNo = Object.keys(s.days).filter((k) => k <= t).length;
  const due = dueWords();
  const tip = c.tips[(dayNo - 1) % c.tips.length];
  const tasks = dayTasks(day);
  const doneCount = tasks.filter((x) => day.done[x.id]).length;
  const learned = learnedWords().length;

  const row = (id, icon, title, sub, action) => `
    <li class="task ${day.done[id] ? 'done' : ''}">
      <span class="check">✓</span>
      <div><div class="task-title">${icon} ${title}</div>${sub ? `<div class="task-sub">${sub}</div>` : ''}</div>
      <div>${action}</div>
    </li>`;

  const items = [];
  if (lesson) {
    items.push(row('lesson', '📖', `Lesson ${c.lessons.indexOf(lesson) + 1}: ${esc(lesson.title)}`, `About ${lesson.minutes || 5} minutes`,
      `<a class="btn ${day.done.lesson ? 'ghost' : ''} small" href="#/lesson/${lesson.id}">${day.done.lesson ? 'Re-read' : 'Open'}</a>`));
    if (lesson.task) {
      items.push(row('task', '✍️', 'Mini task', esc(lesson.task),
        day.done.task ? '' : `<button class="btn small" data-act="task">I did it</button>`));
    }
  } else {
    items.push(`<li class="task done"><span class="check">✓</span><div><div class="task-title">📖 All lessons finished</div><div class="task-sub">Keep going with words and review; re-read any lesson from the Lessons tab.</div></div><div></div></li>`);
  }
  if (day.newWords.length) {
    items.push(row('words', '🆕', `Learn ${day.newWords.length} new word${day.newWords.length === 1 ? '' : 's'}`,
      `<div class="chips">${day.newWords.map((w) => `<span class="chip">${esc(w)}</span>`).join('')}</div>`,
      `<a class="btn ${day.done.words ? 'ghost' : ''} small" href="#/learn">${day.done.words ? 'See again' : 'Start'}</a>`));
  }
  if (day.reviewCount > 0) {
    items.push(row('review', '🔁', 'Review earlier words', day.done.review ? 'Reviewed' : `${due.length} word${due.length === 1 ? '' : 's'} due`,
      day.done.review ? '' : `<a class="btn small" href="#/quiz/review">Start</a>`));
  }
  const quizReady = !day.newWords.length || day.done.words;
  items.push(row('quiz', '✅', 'Daily quiz', day.done.quiz ? `Passed with ${esc(day.quizScore)}%` : quizReady ? `Pass with ${PASS * 100}% or more` : 'Unlocks after you learn today’s words',
    `<a class="btn ${day.done.quiz ? 'ghost' : ''} small" href="#/quiz/daily" ${quizReady ? '' : 'aria-disabled="true"'}>${day.done.quiz ? 'Retake' : 'Start'}</a>`));

  const allDone = dayComplete(day);
  view().innerHTML = `
    <h1>${esc(c.name)} · Day ${dayNo}</h1>
    <div class="muted">${prettyDate(t)} · ${doneCount}/${tasks.length} tasks done</div>
    <div class="card tip"><div class="label">Tip of the day</div><div>${tip}</div></div>
    <div class="card"><ul class="tasks">${items.join('')}</ul></div>
    ${look().bunny ? bunnyCard() : ''}
    ${allDone ? `
      <div class="card celebrate"><div class="big">🎉</div><h3>Today is done!</h3>
      <div class="muted">Come back tomorrow for the next lesson and ${esc(state.settings.wordsPerDay)} new words. Hungry for more?</div>
      <div class="btn-row" style="justify-content:center">
        <button class="btn ghost" data-act="more">Learn ${esc(state.settings.wordsPerDay)} more words</button>
        <a class="btn ghost" href="#/practice">Practice</a>
      </div></div>` : ''}
    <h2>Your progress</h2>
    <div class="stats">
      <div class="stat"><span class="muted small">Words learned</span><b>${learned} / ${c.words.length}</b><div class="bar"><i style="width:${(learned / c.words.length) * 100}%"></i></div></div>
      <div class="stat"><span class="muted small">Lessons done</span><b>${Object.keys(s.lessons).length} / ${c.lessons.length}</b><div class="bar"><i style="width:${(Object.keys(s.lessons).length / c.lessons.length) * 100}%"></i></div></div>
      <div class="stat"><span class="muted small">Words mastered</span><b>${learnedWords().filter((w) => s.words[w].box >= 4).length}</b><span class="muted small">reached box 4+ in review</span></div>
      <div class="stat"><span class="muted small">Streak</span><b>${streak()} 🔥</b><span class="muted small">days with every task done</span></div>
    </div>`;

  view().onclick = (e) => {
    const bn = e.target.closest('[data-bunny]');
    if (bn && !bn.disabled) { bunnyAction(bn.dataset.bunny); return; }
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'task') { markDone('task'); renderToday(); renderHeader('today'); }
    if (a.dataset.act === 'more') {
      const more = nextNewWords(state.settings.wordsPerDay, day.newWords);
      if (!more.length) { alert('You have learned every word in this course!'); return; }
      day.newWords = day.newWords.concat(more);
      day.extra = (day.extra || []).concat(more);
      save();
      location.hash = '#/learn';
    }
  };
}

// ---------------------------------------------------------------- learning new words (flashcards)

function renderLearnStart() {
  const day = ensureDay();
  const s = cs();
  // show words not yet introduced first; when all are introduced, show the whole set again
  let list = day.newWords.filter((w) => !s.words[w]);
  if (!list.length) list = day.newWords.slice();
  if (!list.length) { location.hash = '#/today'; return; }
  session = { kind: 'learn', list, i: 0 };
  renderCard();
}

function renderCard() {
  const { list, i } = session;
  const word = wordByKey(list[i]);
  const c = course();
  const wikt = `https://en.wiktionary.org/wiki/${encodeURIComponent(word.w)}#${c.wiktionary}`;
  view().innerHTML = `
    <div class="muted"><a href="#/today">← Today</a> · New words</div>
    <div class="card flash">
      <div class="progress-dots">${list.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="muted small">#${rankOf(word.w)} most common</div>
      <div class="word">${esc(word.w)} ${speakBtn(word.w)}</div>
      <div class="pos">${esc(word.pos || '')}</div>
      <div class="meaning">${esc(word.en)}</div>
      ${word.ex ? `<div class="example"><div class="t">${esc(word.ex)} ${speakBtn(word.ex)}</div><div class="muted">${esc(word.exEn)}</div></div>` : ''}
      ${word.note ? `<div class="note">💡 ${esc(word.note)}</div>` : ''}
      ${voiceTools(word.w, [word.w, ...(word.alt || [])])}
      <div class="small" style="margin-top:12px"><a href="${wikt}" target="_blank" rel="noopener">Full entry on Wiktionary ↗</a></div>
      <div class="btn-row" style="justify-content:center">
        ${i > 0 ? '<button class="btn ghost" data-act="prev">Back</button>' : ''}
        <button class="btn" data-act="next">${i < list.length - 1 ? 'Next word' : 'Got them all'}</button>
      </div>
    </div>
    <p class="muted small" style="text-align:center">Say each word and sentence out loud at least twice. ${canSay(word.w) ? '' : `No ${esc(c.name)} audio is available on this device, so 🔊 opens Forvo (native speaker recordings).`}</p>`;
  if (state.settings.autoSpeak) setTimeout(() => speak(word.w), 150);
  view().onclick = (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'prev') { session.i--; renderCard(); }
    if (a.dataset.act === 'next') {
      if (session.i < list.length - 1) { session.i++; renderCard(); return; }
      list.forEach(introduce);
      markDone('words');
      view().innerHTML = `<div class="card celebrate"><div class="big">🧠</div><h3>${list.length} word${list.length === 1 ? '' : 's'} added</h3>
        <div class="muted">They’ll come back for review tomorrow, then after 2, 4, 8… days as you get them right.</div>
        <div class="btn-row" style="justify-content:center"><a class="btn" href="#/quiz/daily">Take the daily quiz</a><a class="btn ghost" href="#/today">Back to today</a></div></div>`;
      renderHeader('today');
    }
  };
}

// ---------------------------------------------------------------- quizzes

function startQuizRoute(kind) {
  const day = ensureDay();
  const s = cs();
  let qs = [];
  let title = '';
  if (kind === 'daily') {
    title = 'Daily quiz';
    const fresh = day.newWords.filter((w) => s.words[w]);
    fresh.forEach((w) => {
      const [a, b] = pick(['toEn', 'fromEn', 'type', 'sentence', ...(hasCloze(w) ? ['cloze'] : []), ...(canSay(w) ? ['listen', 'dictation'] : [])], 2);
      qs.push(wordQuestion(w, a), wordQuestion(w, b));
    });
    const lesson = day.lesson && course().lessons.find((l) => l.id === day.lesson);
    if (lesson) qs.push(...lessonQuestions(lesson));
    const older = learnedWords().filter((w) => !fresh.includes(w));
    pick(older, Math.min(3, older.length)).forEach((w) => qs.push(wordQuestion(w, reviewType(w))));
    if (!qs.length) { view().innerHTML = `<div class="card">Nothing to quiz yet. <a href="#/today">Back</a></div>`; return; }
  } else if (kind === 'review') {
    title = 'Review';
    const due = dueWords().slice(0, 25);
    if (!due.length) { markDone('review'); location.hash = '#/today'; return; }
    qs = due.map((w) => wordQuestion(w, reviewType(w)));
  } else if (kind && kind.startsWith('lesson-')) {
    const lesson = course().lessons.find((l) => l.id === kind.slice(7));
    if (!lesson) { location.hash = '#/lessons'; return; }
    title = `Lesson quiz: ${lesson.title}`;
    qs = lessonQuestions(lesson);
  } else {
    // practice-mixed | practice-type | practice-listen | practice-sentence | practice-lessons
    const learned = learnedWords();
    const mode = (kind || '').replace('practice-', '');
    if (mode === 'lessons') {
      title = 'Lesson recap';
      const done = course().lessons.filter((l) => s.lessons[l.id]);
      qs = pick(done.flatMap(lessonQuestions), 10);
    } else {
      title = { mixed: 'Mixed practice', type: 'Typing drill', cloze: 'Fill in the blank', listen: 'Listening drill', dictation: 'Dictation', speak: 'Speaking', sentence: 'Sentence practice' }[mode] || 'Practice';
      const types = { mixed: ['toEn', 'fromEn', 'type', 'sentence', 'cloze'], type: ['type'], cloze: ['cloze'], listen: ['listen'], dictation: ['dictation'], speak: ['speak'], sentence: ['sentence'] }[mode] || ['toEn'];
      const pool = ['listen', 'dictation'].includes(mode) ? learned.filter((w) => canSay(w))
        : mode === 'cloze' ? learned.filter(hasCloze) : learned;
      qs = pick(pool, 10).map((w) => wordQuestion(w, pick(types, 1)[0]));
    }
    if (!qs.length) { view().innerHTML = `<div class="card">Learn some words (or finish a lesson) first, then come back. <a href="#/today">Back to today</a></div>`; return; }
  }
  session = { kind: 'quiz', quizKind: kind, title, qs: kind === 'review' ? qs : shuffle(qs), i: 0, right: 0, skipped: 0, answered: false, mistakes: [] };
  renderQuestion();
}

function renderQuestion() {
  const q = session.qs[session.i];
  session.answered = false;
  const c = course();
  const head = `<div class="muted"><a href="#/today">← Today</a> · ${esc(session.title)} · ${session.i + 1} / ${session.qs.length}</div>
    <div class="bar" style="margin:8px 0 0"><i style="width:${(session.i / session.qs.length) * 100}%"></i></div>`;
  const big = q.cloze
    ? `<div class="q-big cloze">${esc(q.cloze.before)}<span class="blank">${' '.repeat(6)}</span>${esc(q.cloze.after)}</div>`
      + `<div class="muted" style="margin:-8px 0 6px">${esc(q.sub)}</div>${q.hint ? `<div class="small muted" style="margin-bottom:12px">Hint: ${esc(q.hint)}</div>` : ''}`
    : `<div class="q-big" style="${q.small ? 'font-size:22px' : ''}">${q.big === '🔊' ? `<button class="btn" data-say="${esc(q.say)}">🔊 Play again</button>` : esc(q.big)} ${q.say && q.big !== '🔊' ? speakBtn(q.say) : ''}</div>`;
  let body;
  if (q.kind === 'mc') {
    body = `<div class="options">${q.options.map((o, k) => `<button class="option" data-opt="${k}">${k + 1}. ${esc(o)}</button>`).join('')}</div>`;
  } else if (q.kind === 'speak') {
    body = `<div class="muted" style="margin:-8px 0 14px">${esc(q.sub)}</div>
      <div class="btn-row"><button class="btn" data-act="listen">🎙 Tap and say it</button><button class="btn ghost" data-act="skip">Skip</button></div>
      <div class="voice-out small" id="speakOut"></div>`;
  } else {
    body = `<form class="type-row" id="typeForm" autocomplete="off"><input id="typeIn" placeholder="${q.cloze ? 'Type the missing word…' : `Type in ${esc(c.name)}…`}" spellcheck="false" autocapitalize="off"><button class="btn">Check</button></form>
      <div class="keys">${c.letters.map((l) => `<button type="button" data-key="${l}">${l}</button>`).join('')}</div>`;
  }
  view().innerHTML = `${head}<div class="card"><div class="q-prompt">${esc(q.prompt)}</div>${big}${body}<div id="fb"></div></div>`;
  if (q.autoSay) setTimeout(() => speak(q.say), 200);
  const input = $('#typeIn');
  if (input) input.focus();

  view().onclick = (e) => {
    const opt = e.target.closest('[data-opt]');
    if (opt && !session.answered) { answer(q.options[Number(opt.dataset.opt)], opt); return; }
    const key = e.target.closest('[data-key]');
    if (key && input) { input.setRangeText(key.dataset.key, input.selectionStart, input.selectionEnd, 'end'); input.focus(); return; }
    if (e.target.closest('[data-act="next"]')) nextQuestion();
    if (e.target.closest('[data-act="skip"]') && !session.answered) { session.skipped++; nextQuestion(); }
    const lis = e.target.closest('[data-act="listen"]');
    if (lis && !lis.disabled && !session.answered) {
      lis.disabled = true;
      lis.textContent = '👂 Listening…';
      checkSpeech(q.accept).then((res) => {
        if (session.qs[session.i] !== q) return;
        lis.disabled = false;
        lis.textContent = '🎙 Try again';
        if (res.failed || (!res.heard.length)) { $('#speakOut').innerHTML = speechVerdict(res); return; }
        answer(res);
      });
    }
  };
  const form = $('#typeForm');
  if (form) form.onsubmit = (e) => { e.preventDefault(); if (!session.answered && input.value.trim()) answer(input.value); else if (session.answered) nextQuestion(); };
}

function onQuizKey(e) {
  if (!session || session.kind !== 'quiz') return;
  if (e.target.tagName === 'INPUT' && !session.answered) return;
  const q = session.qs[session.i];
  if (session.answered && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); nextQuestion(); return; }
  if (!session.answered && q.kind === 'mc' && /^[1-4]$/.test(e.key)) {
    const k = Number(e.key) - 1;
    if (q.options[k] !== undefined) answer(q.options[k], document.querySelector(`[data-opt="${k}"]`));
  }
}
document.addEventListener('keydown', onQuizKey);

function answer(given, btn) {
  const q = session.qs[session.i];
  session.answered = true;
  let ok; let accentNote = ''; let typedDiff = '';
  if (q.kind === 'mc') {
    ok = given === q.answer;
    document.querySelectorAll('[data-opt]').forEach((b) => {
      const v = q.options[Number(b.dataset.opt)];
      b.disabled = true;
      if (v === q.answer) b.classList.add('correct');
    });
    if (!ok && btn) btn.classList.add('wrong');
  } else if (q.kind === 'speak') {
    ok = given.ok;
    document.querySelectorAll('[data-act="listen"], [data-act="skip"]').forEach((b) => b.remove());
  } else {
    const g = norm(given);
    ok = q.accept.some((a) => norm(a) === g);
    if (!ok && q.accept.some((a) => strip(a) === strip(given))) { ok = true; accentNote = `Almost perfect: mind the accents, it’s <b>${esc(q.answer)}</b>.`; }
    if (!ok || accentNote) {
      // compare with the accepted form closest to what was typed
      const diff = q.accept.map((a) => letterDiff(given, a)).sort((x, y) => x.distance - y.distance)[0];
      typedDiff = diffHtml(diff);
      if (!ok && diff.distance === 1 && diff.length >= 4) {
        accentNote = q.cloze && !q.cloze.exact ? 'So close: check the ending, the word changes its form in this sentence.' : 'So close: just one letter off.';
      }
    }
    $('#typeIn').disabled = true;
  }
  if (ok) session.right++; else session.mistakes.push(q);
  const carrot = ok && earnForAnswer() ? '<span class="carrot-pop">+1 🥕</span>' : '';
  // speech recognition can mishear, so speaking never moves a word back in review
  if (q.word && q.kind !== 'speak') {
    const schedule = session.quizKind === 'review';
    grade(q.word, ok, schedule);
    save();
  }
  const word = q.word ? wordByKey(q.word) : null;
  const detail = word && q.cloze
    ? `<div class="cloze-done">${esc(q.cloze.before)}<b>${esc(q.cloze.answer)}</b>${esc(q.cloze.after)} ${speakBtn(word.ex)}</div>
       <div class="small muted">${esc(word.exEn)}</div>
       <div class="small" style="margin-top:6px"><b>${esc(word.w)}</b> = ${esc(word.en)}${q.cloze.exact ? '' : ` · here: <b>${esc(q.cloze.answer)}</b>`}</div>`
    : word
    ? `<div><b>${esc(word.w)}</b> ${speakBtn(word.w)} = ${esc(word.en)}</div>${word.ex ? `<div class="small" style="margin-top:4px">${esc(word.ex)} — <span class="muted">${esc(word.exEn)}</span></div>` : ''}`
    : q.why ? `<div class="small">${q.why}</div>` : '';
  $('#fb').innerHTML = `<div class="feedback ${ok ? 'good' : 'bad'}">
      <div><b>${ok ? 'Correct!' : 'Not quite.'}</b>${carrot} ${!ok && q.kind === 'type' && !typedDiff ? `You wrote “${esc(given)}”.` : ''} ${q.kind === 'speak' && given.heard[0] ? `Heard “${esc(given.heard[0])}”.` : ''} ${accentNote}</div>
      ${typedDiff}
      ${!ok && !word ? `<div>Answer: <b>${esc(q.answer)}</b></div>` : ''}
      ${detail}
    </div>
    ${q.kind === 'speak' && word ? voiceTools(word.w, q.accept).replace('🗣 Check my pronunciation', '🗣 Check again') : ''}
    <div class="btn-row"><button class="btn" data-act="next">${session.i < session.qs.length - 1 ? 'Next' : 'See result'} ⏎</button></div>`;
  if (word && (q.sayAnswer || q.kind === 'type' || (q.kind === 'speak' && !ok))) speak(q.cloze ? word.ex : word.w);
}

function nextQuestion() {
  if (session.i < session.qs.length - 1) { session.i++; renderQuestion(); return; }
  finishQuiz();
}

function finishQuiz() {
  const { right, qs, quizKind, mistakes, skipped } = session;
  const counted = qs.length - (skipped || 0);
  const pct = counted ? Math.round((right / counted) * 100) : 0;
  const passed = pct >= PASS * 100;
  let msg = '';
  if (quizKind === 'daily') {
    const day = ensureDay();
    if (passed) { day.quizScore = Math.max(day.quizScore || 0, pct); markDone('quiz'); msg = 'Daily quiz passed.'; }
    else msg = `You need ${PASS * 100}% to pass. Look over the words again and retake it: the questions change each time.`;
  } else if (quizKind === 'review') {
    markDone('review');
    msg = 'Review done. Words you missed come back tomorrow; the rest move to a longer gap.';
  } else if (quizKind && quizKind.startsWith('lesson-')) {
    msg = passed ? 'Nice, the lesson stuck.' : 'Have another look at the lesson and try again.';
  }
  session.kind = 'done';
  if (counted >= 3 && right === counted) earn(2, 'Perfect score!', false);
  view().innerHTML = `
    <div class="card celebrate">
      ${counted ? `<div class="score" style="color:${passed ? 'var(--good)' : 'var(--bad)'}">${pct}%</div>
      <div>${right} of ${counted} correct${skipped ? ` · ${skipped} skipped` : ''}</div>`
        : `<div class="score muted">–</div><div>All ${skipped} skipped</div>`}
      <p class="muted">${msg}</p>
      <div class="btn-row" style="justify-content:center">
        ${quizKind === 'daily' && !passed ? `<a class="btn" href="#/learn">Look at the words</a><button class="btn ghost" data-act="retry">Retake</button>` : ''}
        ${quizKind && quizKind.startsWith('practice') ? `<button class="btn" data-act="retry">Another round</button>` : ''}
        <a class="btn ${quizKind === 'daily' && !passed ? 'ghost' : ''}" href="#/today">Back to today</a>
      </div>
    </div>
    ${mistakes.length ? `<h2>To look at again</h2><div class="card"><table><tbody>${mistakes.map((q) => {
      const w = q.word && wordByKey(q.word);
      return w ? `<tr><td class="w"><b>${esc(w.w)}</b> ${speakBtn(w.w)}</td><td>${esc(w.en)}</td><td class="small muted">${esc(w.ex || '')}</td></tr>`
        : `<tr><td colspan="3">${esc(q.big)} → <b>${esc(q.answer)}</b></td></tr>`;
    }).join('')}</tbody></table></div>` : ''}`;
  renderHeader(location.hash.replace(/^#\/?/, '').split('/')[0]);
  view().onclick = (e) => { if (e.target.closest('[data-act="retry"]')) startQuizRoute(quizKind); };
}

// ---------------------------------------------------------------- lessons

function renderLessons() {
  const c = course(); const s = cs(); const next = nextLesson();
  view().innerHTML = `
    <h1>${esc(c.name)} lessons</h1>
    <p class="muted">One lesson a day appears on the Today page. You can open any lesson here at any time.</p>
    <div class="card"><ul class="lesson-list">${c.lessons.map((l, i) => `
      <li><span class="num">${i + 1}</span><div><a href="#/lesson/${l.id}">${esc(l.title)}</a><div class="small muted">${esc(l.summary || '')}</div></div>
      ${s.lessons[l.id] ? '<span class="tick">✓</span>' : next && next.id === l.id ? '<span class="next">NEXT</span>' : ''}</li>`).join('')}
    </ul></div>`;
}

function renderLesson(id) {
  const c = course(); const s = cs();
  const lesson = c.lessons.find((l) => l.id === id);
  if (!lesson) { location.hash = '#/lessons'; return; }
  const idx = c.lessons.indexOf(lesson);
  const day = ensureDay();
  const isToday = day.lesson === lesson.id;
  const table = lesson.table ? `<table><thead><tr>${lesson.table.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    lesson.table.rows.map((r) => `<tr>${r.map((cell, k) => `<td>${k === 0 ? `<b>${esc(cell)}</b> ${lesson.table.say !== false ? speakBtn(cell) : ''}` : esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
  view().innerHTML = `
    <div class="muted"><a href="#/lessons">← Lessons</a> · Lesson ${idx + 1} of ${c.lessons.length}</div>
    <h1>${esc(lesson.title)}</h1>
    <div class="muted">${esc(lesson.summary || '')}</div>
    <div class="card lesson-body">
      ${lesson.body.map((p) => `<p>${p}</p>`).join('')}
      ${table}
    </div>
    ${lesson.tips && lesson.tips.length ? `<div class="card tip"><div class="label">Tips</div><ul>${lesson.tips.map((t) => `<li>${t}</li>`).join('')}</ul></div>` : ''}
    ${lesson.task ? `<div class="card"><h3>✍️ Mini task</h3><div>${esc(lesson.task)}</div></div>` : ''}
    ${lesson.links && lesson.links.length ? `<div class="card"><h3>Go deeper</h3><ul>${lesson.links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title)}</a>${l.note ? ` <span class="muted small">— ${esc(l.note)}</span>` : ''}</li>`).join('')}</ul></div>` : ''}
    <div class="btn-row">
      ${s.lessons[lesson.id] ? '<span class="muted">✓ Read</span>' : `<button class="btn" data-act="read">Mark as read</button>`}
      ${lesson.quiz && lesson.quiz.length ? `<a class="btn ghost" href="#/quiz/lesson-${lesson.id}">Try the lesson quiz</a>` : ''}
      ${c.lessons[idx + 1] ? `<a class="btn ghost" href="#/lesson/${c.lessons[idx + 1].id}">Next lesson →</a>` : ''}
    </div>`;
  view().onclick = (e) => {
    if (!e.target.closest('[data-act="read"]')) return;
    s.lessons[lesson.id] = today();
    if (isToday) markDone('lesson'); else save();
    location.hash = isToday ? '#/today' : '#/lessons';
  };
}

// ---------------------------------------------------------------- words

function renderWords() {
  const c = course(); const s = cs();
  const filter = sessionStorage.getItem('wordFilter') || 'learned';
  const q = sessionStorage.getItem('wordSearch') || '';
  const t = today();
  const rows = c.words.map((w, i) => ({ w, i, rec: s.words[w.w] }))
    .filter(({ rec }) => filter === 'all' || (filter === 'learned' ? rec : filter === 'due' ? rec && rec.due <= t : !rec))
    .filter(({ w }) => !q || strip(w.w).includes(strip(q)) || w.en.toLowerCase().includes(q.toLowerCase()));
  const status = (rec) => !rec ? '<span class="box new">new</span>'
    : `<span class="box" title="Next review ${esc(rec.due)}">box ${esc(rec.box)}</span>`;
  view().innerHTML = `
    <h1>${esc(c.name)} words</h1>
    <p class="muted">Ranked by how often they’re used. Learned words climb through review boxes 1→6; each box doubles the gap before the next review.</p>
    <div class="filters">
      <select id="wf">
        ${[['learned', 'Learned'], ['due', 'Due for review'], ['upcoming', 'Not learned yet'], ['all', 'All words']].map(([v, l]) => `<option value="${v}" ${v === filter ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <input id="ws" placeholder="Search…" value="${esc(q)}">
      <span class="muted small">${rows.length} shown · ${learnedWords().length} learned of ${c.words.length}</span>
    </div>
    <div class="card" style="padding:6px 12px">
      ${rows.length ? `<table class="word-table"><thead><tr><th>#</th><th>Word</th><th>English</th><th>Example</th><th>Status</th></tr></thead><tbody>
        ${rows.map(({ w, i, rec }) => `<tr class="${rec ? '' : 'locked'}"><td class="muted">${i + 1}</td><td class="w">${esc(w.w)} ${speakBtn(w.w)}</td><td>${esc(w.en)}</td><td class="small">${esc(w.ex || '')}<div class="muted">${esc(w.exEn || '')}</div></td><td>${status(rec)}</td></tr>`).join('')}
      </tbody></table>` : `<p class="muted">Nothing here yet.</p>`}
    </div>`;
  $('#wf').onchange = (e) => { sessionStorage.setItem('wordFilter', e.target.value); renderWords(); };
  $('#ws').oninput = (e) => {
    sessionStorage.setItem('wordSearch', e.target.value);
    const pos = e.target.selectionStart;
    renderWords();
    const el = $('#ws'); el.focus(); el.setSelectionRange(pos, pos);
  };
}

// ---------------------------------------------------------------- practice

function renderPractice() {
  const n = learnedWords().length;
  const listenOk = hasAudioFiles() || canSpeak();
  const lessonsDone = Object.keys(cs().lessons).length;
  const tile = (kind, title, sub, ok = true) => `<div class="card"><h3>${title}</h3><div class="muted small">${sub}</div>
    <div class="btn-row"><a class="btn small" href="#/quiz/practice-${kind}" ${ok ? '' : 'aria-disabled="true"'}>Start</a></div></div>`;
  view().innerHTML = `
    <h1>Practice</h1>
    <p class="muted">Extra rounds on words you’ve already learned (${n}). Practice doesn’t change your review schedule, except that a missed word comes back tomorrow.</p>
    ${tile('mixed', '🎲 Mixed round', '10 questions in both directions, plus sentences.', n > 0)}
    ${tile('type', '⌨️ Typing drill', 'See the English, type the word. The hardest and the best for memory.', n > 0)}
    ${tile('cloze', '🧩 Fill in the blank', 'Complete an example sentence with the missing word, often in a different form.', learnedWords().some(hasCloze))}
    ${tile('sentence', '💬 Sentences', 'Read a full example sentence and pick its meaning.', n > 0)}
    ${tile('listen', '🎧 Listening', listenOk ? 'Hear a word, pick it from four.' : `Needs ${esc(course().name)} audio (see Settings).`, n > 0 && listenOk)}
    ${tile('dictation', '✍️ Dictation', listenOk ? 'Hear a word and type how it’s spelled.' : `Needs ${esc(course().name)} audio (see Settings).`, n > 0 && listenOk)}
    ${tile('speak', '🗣 Speaking', canCheckSpeech() ? 'Read each word aloud; the browser checks whether it understood you. Doesn’t affect your review schedule.' : 'Needs speech recognition: Chrome or Edge, or Safari (not the Home-Screen app). Turn it on in Settings.', n > 0 && canCheckSpeech())}
    ${tile('lessons', '📚 Lesson recap', 'Questions from the lessons you’ve finished.', lessonsDone > 0)}`;
}

// ---------------------------------------------------------------- sources

function renderSources() {
  const c = course();
  view().innerHTML = `
    <h1>Sources &amp; resources</h1>
    <p class="muted">Where the word ranking and lesson material come from, and good places to go next.</p>
    ${c.sources.map((g) => `<div class="card"><h3>${esc(g.group)}</h3><ul class="sources">${g.items.map((it) => `
      <li><a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a><div class="small muted">${esc(it.note || '')}</div></li>`).join('')}</ul></div>`).join('')}`;
}

// ---------------------------------------------------------------- recording studio (on the PC only)
// Record every text yourself, listen back, keep or redo. Kept clips are cleaned up (silence trimmed,
// volume evened out), saved by the local server into public/audio/recorded/ and play before the generated voice.

const isLocalhost = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const STUDIO_RATE = 22050;     // plenty for speech; keeps the files small
const STUDIO_MAX_MS = 15000;   // a recording stops by itself after this
let studio = null;

/** Every text of the course in the order a learner meets it: day by day, that day's lesson phrases, then its words, each followed by its example. */
function studioItems() {
  const c = course();
  const per = state.settings.wordsPerDay || 3;
  const items = []; const seen = new Set();
  const add = (text, hint, label, day) => {
    const t = String(text).normalize('NFC').trim();
    const key = LLShared.audioKey(t);
    if (!t || seen.has(key)) return;
    seen.add(key);
    items.push({ text: t, hint: hint || '', label, day, key });
  };
  const days = Math.max(c.lessons.length, Math.ceil(c.words.length / per));
  for (let d = 0; d < days; d++) {
    const l = c.lessons[d];
    if (l && l.table && l.table.say !== false) l.table.rows.forEach((r) => add(r[0], r.slice(1).filter(Boolean).join(' · '), `Lesson ${d + 1}: ${l.title}`, d + 1));
    c.words.slice(d * per, (d + 1) * per).forEach((w, k) => {
      add(w.w, w.en, `Word #${d * per + k + 1}`, d + 1);
      if (w.ex) add(w.ex, w.exEn, `Example for “${w.w}”`, d + 1);
    });
  }
  if (c.sample) add(c.sample, '', 'Sample phrase', days);
  return items;
}

async function renderStudio() {
  if (storage !== 'pc' || !isLocalhost()) {
    view().innerHTML = `<div class="card"><h2>Recording studio</h2><p>The studio saves recordings into the project folder, so it only works on the PC: run <code>npm start</code> and open <code>http://localhost:4321/#/studio</code> there.</p><a class="btn ghost" href="#/settings">Back</a></div>`;
    return;
  }
  view().innerHTML = '<div class="card muted">Loading…</div>';
  let info;
  try {
    const r = await fetch('api/recordings', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    info = await r.json();
  } catch {
    view().innerHTML = '<div class="card">Couldn’t reach the recording service. Restart the server (<code>npm start</code>) and reload.</div>';
    return;
  }
  if (!location.hash.startsWith('#/studio')) return; // navigated away meanwhile
  const locale = speechLang();
  recordedSets[locale] = new Set(((info.locales && info.locales[locale]) || []).filter(validKey));
  const items = studioItems();
  const first = items.findIndex((it) => !recordedSets[locale].has(it.key));
  studio = { locale, items, i: first < 0 ? 0 : first, phase: 'idle', take: null, msg: '', unpublished: info.unpublished };
  view().innerHTML = `
    <h1>Recording studio</h1>
    <div id="studioMain"></div>
    <details class="card studio-all"><summary>All ${items.length} texts, in learning order</summary><div id="studioList">${items.map((it, i) =>
      `${i === 0 || items[i - 1].day !== it.day ? `<div class="studio-day small muted">Day ${it.day}</div>` : ''}<button class="studio-row" data-jump="${i}" data-key="${it.key}"><span class="tick">✓</span>${esc(it.text)} <span class="muted small">${esc(it.hint)}</span></button>`).join('')}</div></details>`;
  view().onclick = onStudioClick;
  document.addEventListener('keydown', onStudioKey);
  markRows();
  drawStudio();
}

function closeStudio() {
  const st = studio;
  if (!st) return;
  studio = null;
  document.removeEventListener('keydown', onStudioKey);
  view().onclick = null;
  clearTimeout(st.timer);
  cancelAnimationFrame(st.raf);
  if (st.mr && st.mr.state !== 'inactive') { st.mr.onstop = null; st.mr.stop(); }
  if (st.stream) st.stream.getTracks().forEach((t) => t.stop());
  if (st.ctx) st.ctx.close().catch(() => {});
  if (st.take) URL.revokeObjectURL(st.take.url);
}

function markRows() {
  const set = recordedSets[studio.locale];
  document.querySelectorAll('.studio-row').forEach((row) => {
    row.classList.toggle('done', set.has(row.dataset.key));
    row.classList.toggle('current', Number(row.dataset.jump) === studio.i);
  });
}

function drawStudio() {
  const st = studio;
  const main = $('#studioMain');
  if (!st || !main) return;
  const it = st.items[st.i];
  const set = recordedSets[st.locale];
  const done = st.items.filter((x) => set.has(x.key)).length;
  const saved = set.has(it.key);
  const busy = st.phase === 'processing' || st.phase === 'saving';
  const btn = (act, label, cls = 'ghost') => `<button class="btn ${cls}" data-studio="${act}" ${busy ? 'disabled' : ''}>${label}</button>`;
  let buttons;
  if (st.phase === 'recording') buttons = btn('stop', '⏹ Stop', 'recording');
  else if (st.phase === 'review' || (busy && st.take)) buttons = btn('keep', '✓ Keep', '') + btn('play', '▶ Play again') + btn('record', '🎙 Record again') + btn('discard', '✕ Discard');
  else buttons = btn('record', saved ? '🎙 Record again' : '🎙 Record', '') + (saved ? btn('saved', '▶ Saved clip') + btn('delete', 'Delete') : '');
  main.innerHTML = `
    <p class="muted">${esc(course().name)} (${esc(st.locale)}) · <b>${done}</b> of ${st.items.length} recorded</p>
    <div class="bar" style="margin:0 0 16px"><i style="width:${(done / st.items.length) * 100}%"></i></div>
    <div class="card studio">
      <div class="small muted">${st.i + 1} / ${st.items.length} · Day ${it.day} · ${esc(it.label)}${saved ? ' · <span class="good-text">recorded ✓</span>' : ''}</div>
      <div class="studio-text">${esc(it.text)} <button class="speak" title="Hear the current audio (L)" data-studio="hear">🔊</button></div>
      <div class="muted">${esc(it.hint)}</div>
      <div class="bar studio-meter"><i id="level" style="width:0"></i></div>
      <div class="btn-row">${buttons}</div>
      <div class="small studio-msg">${esc(st.phase === 'saving' ? 'Saving…' : st.phase === 'processing' ? 'Processing…' : st.msg)}</div>
      <div class="btn-row studio-nav">${btn('prev', '← Previous')}${btn('next', 'Skip →')}</div>
    </div>
    <p class="small muted">Keys: <kbd>Space</kbd> record / stop · <kbd>Enter</kbd> keep · <kbd>P</kbd> play your take · <kbd>L</kbd> hear the current audio · <kbd>←</kbd> <kbd>→</kbd> previous / skip</p>
    ${st.unpublished ? `<div class="card small"><b>${st.unpublished} recording${st.unpublished === 1 ? '' : 's'} not on GitHub yet.</b> When you’re done for now, run <code>npm run publish-audio</code> in the project folder. It commits and pushes them, and the phone app has them a minute or two later.</div>` : ''}`;
}

async function studioRecord() {
  const st = studio;
  if (!st || st.phase === 'recording' || st.phase === 'processing' || st.phase === 'saving') return;
  if (!canRecord()) { st.msg = 'This browser can’t record here. Use Chrome or Edge on http://localhost.'; drawStudio(); return; }
  if (!st.stream) {
    try {
      // no automatic gain or echo cancellation: the clip is levelled afterwards and should sound natural
      st.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, autoGainControl: false, noiseSuppression: true } });
    } catch {
      st.msg = 'Microphone access was blocked. Allow the microphone for this site (icon in the address bar) and try again.';
      drawStudio();
      return;
    }
    if (studio !== st) { st.stream.getTracks().forEach((t) => t.stop()); return; }
    st.ctx = new AudioContext();
    st.analyser = st.ctx.createAnalyser();
    st.analyser.fftSize = 1024;
    st.ctx.createMediaStreamSource(st.stream).connect(st.analyser);
  }
  st.ctx.resume().catch(() => {});
  stopAudio();
  dropTake();
  const chunks = [];
  const mr = new MediaRecorder(st.stream);
  st.mr = mr;
  mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  mr.onstop = () => studioProcess(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }));
  mr.start();
  st.phase = 'recording';
  st.msg = 'Recording… press Space or Stop when you’ve said it.';
  drawStudio();
  meterLoop();
  st.timer = setTimeout(studioStop, STUDIO_MAX_MS);
}

function studioStop() {
  const st = studio;
  if (!st || !st.mr || st.mr.state !== 'recording') return;
  clearTimeout(st.timer);
  st.phase = 'processing';
  st.mr.stop();
  drawStudio();
}

function meterLoop() {
  const st = studio;
  if (!st || st.phase !== 'recording') return;
  const buf = new Float32Array(st.analyser.fftSize);
  st.analyser.getFloatTimeDomainData(buf);
  let peak = 0;
  for (const x of buf) peak = Math.max(peak, Math.abs(x));
  const el = $('#level');
  if (el) {
    el.style.width = `${Math.min(100, Math.round(peak * 110))}%`;
    el.style.background = peak > 0.98 ? 'var(--bad)' : '';
  }
  st.raf = requestAnimationFrame(meterLoop);
}

async function studioProcess(blob) {
  const st = studio;
  if (!st) return;
  let clip = null;
  try {
    clip = await cleanUpRecording(await st.ctx.decodeAudioData(await blob.arrayBuffer()));
  } catch { /* handled below */ }
  if (studio !== st) { if (clip) URL.revokeObjectURL(clip.url); return; }
  if (!clip) {
    st.phase = 'idle';
    st.msg = 'Didn’t hear anything. Check that the right microphone is selected, then try again.';
    drawStudio();
    return;
  }
  st.take = clip;
  st.phase = 'review';
  st.msg = clip.warning || `${clip.duration.toFixed(1)} s. Keep it (Enter) or record again (Space).`;
  drawStudio();
  studioPlayTake();
}

/** Mono, without the key clicks at either end, silence trimmed, evened-out volume, short fades, as 16-bit WAV. */
async function cleanUpRecording(buf) {
  const sr = buf.sampleRate;
  const n = buf.length;
  const mono = new Float32Array(n);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) mono[i] += d[i] / buf.numberOfChannels;
  }
  const data = mono.subarray(Math.min(n, Math.round(sr * 0.1)), Math.max(0, n - Math.round(sr * 0.15)));
  if (data.length < sr * 0.1) return null;
  let mean = 0;
  for (const x of data) mean += x;
  mean /= data.length;
  // loudness per 10 ms
  const frame = Math.round(sr * 0.01);
  const rms = [];
  for (let i = 0; i < data.length; i += frame) {
    const end = Math.min(data.length, i + frame);
    let s = 0;
    for (let j = i; j < end; j++) { const x = data[j] - mean; s += x * x; }
    rms.push(Math.sqrt(s / (end - i)));
  }
  const loudest = rms.reduce((a, b) => Math.max(a, b), 0);
  if (loudest < 0.004) return null;
  const threshold = Math.max(0.003, loudest * 0.05); // about 26 dB below the loudest part
  const first = rms.findIndex((r) => r > threshold);
  let last = rms.length - 1;
  while (last > first && rms[last] <= threshold) last--;
  const start = Math.max(0, first * frame - Math.round(sr * 0.12));
  const end = Math.min(data.length, (last + 1) * frame + Math.round(sr * 0.2));
  const seg = new Float32Array(end - start);
  let peak = 0;
  for (let i = 0; i < seg.length; i++) { seg[i] = data[start + i] - mean; peak = Math.max(peak, Math.abs(seg[i])); }
  const gain = Math.min(0.89 / peak, 8);
  const fade = Math.min(Math.round(sr * 0.01), seg.length >> 1);
  for (let i = 0; i < seg.length; i++) {
    let g = gain;
    if (i < fade) g *= i / fade;
    else if (i >= seg.length - fade) g *= (seg.length - 1 - i) / fade;
    seg[i] *= g;
  }
  const outLen = Math.max(1, Math.round((seg.length * STUDIO_RATE) / sr));
  const off = new OfflineAudioContext(1, outLen, STUDIO_RATE);
  const ab = off.createBuffer(1, seg.length, sr);
  ab.copyToChannel(seg, 0);
  const src = off.createBufferSource();
  src.buffer = ab;
  src.connect(off.destination);
  src.start();
  const out = (await off.startRendering()).getChannelData(0);
  const wav = encodeWav(out, STUDIO_RATE);
  const duration = out.length / STUDIO_RATE;
  const warning = peak > 0.98 ? 'That was too loud and may sound distorted: lean back a little and record again.'
    : peak < 0.03 ? 'Very quiet, so the background noise got louder too: move closer to the microphone and record again.'
    : duration > 9 ? 'That’s long: maybe it caught other sounds. Listen before keeping it.' : '';
  return { blob: wav, url: URL.createObjectURL(wav), duration, warning };
}

function encodeWav(samples, rate) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([v.buffer], { type: 'audio/wav' });
}

function playUrl(url) {
  stopAudio();
  return new Promise((resolve) => {
    player.src = url;
    player.playbackRate = 1;
    player.onended = player.onerror = () => resolve();
    player.play().catch(() => resolve());
  });
}
function studioPlayTake() { if (studio && studio.take) playUrl(studio.take.url); }
function dropTake() {
  if (studio && studio.take) { URL.revokeObjectURL(studio.take.url); studio.take = null; }
}

async function studioKeep() {
  const st = studio;
  if (!st || st.phase !== 'review' || !st.take) return;
  const it = st.items[st.i];
  st.phase = 'saving';
  drawStudio();
  try {
    const r = await fetch(`api/recordings/${st.locale}/${it.key}`, { method: 'PUT', headers: { 'Content-Type': 'audio/wav' }, body: st.take.blob });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `error ${r.status}`);
    if (studio !== st) return;
    recordedSets[st.locale].add(it.key);
    if (j.unpublished !== undefined) st.unpublished = j.unpublished;
    dropTake();
    st.msg = `Saved: ${it.text}`;
    st.phase = 'idle';
    studioGo(nextUnrecorded(st.i), true);
  } catch (e) {
    if (studio !== st) return;
    st.phase = 'review';
    st.msg = `Couldn’t save: ${e.message}`;
    drawStudio();
  }
}

async function studioDelete() {
  const st = studio;
  const it = st.items[st.i];
  if (!confirm(`Delete your recording of “${it.text}”?`)) return;
  const r = await fetch(`api/recordings/${st.locale}/${it.key}`, { method: 'DELETE' }).catch(() => null);
  if (studio !== st) return;
  if (!r || !r.ok) { st.msg = 'Couldn’t delete it.'; drawStudio(); return; }
  const j = await r.json().catch(() => ({}));
  if (j.unpublished !== undefined) st.unpublished = j.unpublished;
  recordedSets[st.locale].delete(it.key);
  st.msg = 'Deleted.';
  markRows();
  drawStudio();
}

function nextUnrecorded(from) {
  const { items, locale } = studio;
  for (let k = 1; k <= items.length; k++) {
    const j = (from + k) % items.length;
    if (!recordedSets[locale].has(items[j].key)) return j;
  }
  return Math.min(from + 1, items.length - 1);
}

function studioGo(i, keepMsg) {
  const st = studio;
  if (!st || st.phase === 'recording' || st.phase === 'processing' || st.phase === 'saving') return;
  st.i = Math.max(0, Math.min(st.items.length - 1, i));
  dropTake();
  st.phase = 'idle';
  if (!keepMsg) st.msg = '';
  stopAudio();
  markRows();
  drawStudio();
}

function studioAction(act) {
  const st = studio;
  if (!st) return;
  const it = st.items[st.i];
  if (act === 'record') studioRecord();
  else if (act === 'stop') studioStop();
  else if (act === 'keep') studioKeep();
  else if (act === 'play') studioPlayTake();
  else if (act === 'discard') { dropTake(); st.phase = 'idle'; st.msg = ''; drawStudio(); }
  else if (act === 'saved') playUrl(`${recordedUrl(st.locale, it.key)}?v=${Date.now()}`);
  else if (act === 'delete') studioDelete();
  else if (act === 'hear') speak(it.text);
  else if (act === 'next') studioGo(st.i + 1);
  else if (act === 'prev') studioGo(st.i - 1);
}

function onStudioClick(e) {
  const b = e.target.closest('[data-studio], [data-jump]');
  if (!b || b.disabled) return;
  b.blur(); // so Space/Enter go to the studio shortcuts, not to the last clicked button
  if (b.dataset.jump !== undefined) { studioGo(Number(b.dataset.jump)); window.scrollTo(0, 0); return; }
  studioAction(b.dataset.studio);
}

function onStudioKey(e) {
  const t = e.target;
  if (!studio || e.ctrlKey || e.metaKey || e.altKey || (t && t.closest && t.closest('input, textarea, select, summary'))) return;
  const k = e.key;
  const map = { ' ': studio.phase === 'recording' ? 'stop' : 'record', Enter: 'keep', p: 'play', P: 'play', l: 'hear', L: 'hear', ArrowRight: 'next', ArrowLeft: 'prev' };
  if (!map[k]) return;
  e.preventDefault();
  studioAction(map[k]);
}

// ---------------------------------------------------------------- settings

function renderSettings() {
  const st = state.settings;
  const c = course();
  const v = findVoice();
  const audioInfo = hasAudioFiles() ? (audioManifest.voices[speechLang()] || { name: '', count: 0 }) : null;
  const rec = recordedCount();
  const total = LLShared.audioTexts(c).length;
  const audioText = !audioInfo
    ? (v ? `No audio files yet; using this device’s voice “${esc(v.name)}”.` : `No audio files yet and no ${esc(c.name)} voice on this device, so 🔊 opens Forvo.`)
    : [rec ? `${rec} of ${total} texts recorded by a person.` : '',
      audioInfo.count ? `${rec ? 'The rest use' : 'Uses'} the generated voice “${esc(audioInfo.name)}” (${audioInfo.count} clips, Azure AI Speech).` : '',
      rec && !audioInfo.count ? (v ? `The rest use this device’s voice “${esc(v.name)}”.` : 'The rest open Forvo.') : ''].filter(Boolean).join(' ');
  view().innerHTML = `
    <h1>Settings</h1>
    <div class="card">
      <div class="field"><div><b>New words per day</b><div class="muted small">3 is a good, sustainable pace. Applies from tomorrow (or use “learn more” today).</div></div>
        <select id="wpd">${[1, 2, 3, 4, 5, 6, 8, 10].map((n) => `<option ${n === st.wordsPerDay ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="field"><div><b>Portuguese accent for audio</b><div class="muted small">The words are the same; the pronunciation differs a lot.</div></div>
        <select id="ptv"><option value="pt-BR" ${st.ptVoice === 'pt-BR' ? 'selected' : ''}>Brazilian (pt-BR)</option><option value="pt-PT" ${st.ptVoice === 'pt-PT' ? 'selected' : ''}>European (pt-PT)</option></select></div>
      <div class="field"><div><b>Speech speed</b></div>
        <select id="rate">${[[0.7, 'Slow'], [0.85, 'Relaxed'], [1, 'Normal']].map(([r, l]) => `<option value="${r}" ${r === st.rate ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><div><b>Appearance</b><div class="muted small">Auto follows your device’s light or dark mode.</div></div>
        <select id="appearance">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<option value="${v}" ${st.appearance === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><div><b>Play words automatically</b><div class="muted small">On flashcards.</div></div>
        <input type="checkbox" id="auto" ${st.autoSpeak ? 'checked' : ''}></div>
      <div class="field"><div><b>Audio for ${esc(c.name)}</b><div class="muted small">${audioText}</div></div>
        <button class="speak" data-say="${esc(c.sample)}">🔊</button></div>
      ${storage === 'pc' && isLocalhost() ? `
      <div class="field"><div><b>Recording studio</b><div class="muted small">Record the ${esc(c.name)} words and sentences yourself, in the order they’re learned. Approved clips are saved into the project and play before the generated voice.</div></div>
        <a class="btn ghost small" href="#/studio">Open</a></div>` : ''}
      ${audioInfo && navigator.serviceWorker && navigator.serviceWorker.controller ? `
      <div class="field"><div><b>Offline audio</b><div class="muted small">Clips you’ve played already work offline. Download all ${esc(c.name)} clips (${esc(speechLang())}) to have every word offline.</div><div class="small" id="dlStatus"></div></div>
        <button class="btn ghost small" id="dlAudio">Download</button></div>` : ''}
      <div class="field"><div><b>Pronunciation check</b><div class="muted small">${Recognition
          ? 'Uses this browser’s speech recognition to check words you say. Your voice is sent to the browser maker (Google or Apple) to be recognised. “Record yourself” stays on this device.'
          : 'This browser has no speech recognition (Firefox, and iPhone Home-Screen apps). “Record yourself” still works.'}</div></div>
        <input type="checkbox" id="speechCheck" ${st.speechCheck ? 'checked' : ''} ${Recognition ? '' : 'disabled'}></div>
    </div>
    <div class="card">
      <div class="field"><div><b>Reset ${esc(c.name)} progress</b><div class="muted small">Forgets learned words, lessons and streak for this language only.</div></div>
        <button class="btn ghost small" id="reset">Reset</button></div>
    </div>
    <div class="card">
      <div class="field"><div><b>Backup</b><div class="muted small">${storage === 'pc'
        ? 'Progress is saved on your PC in <code>data/progress.json</code>.'
        : 'Progress is saved on this device only. Export a backup now and then, or to move your progress to another device.'}</div></div>
        <div class="btn-row" style="margin:0"><button class="btn ghost small" id="export">Export</button><button class="btn ghost small" id="import">Import</button></div></div>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
    </div>`;
  $('#wpd').onchange = (e) => { st.wordsPerDay = Number(e.target.value); save(); };
  $('#ptv').onchange = (e) => { st.ptVoice = e.target.value; save(); renderSettings(); };
  $('#rate').onchange = (e) => { st.rate = Number(e.target.value); save(); };
  $('#auto').onchange = (e) => { st.autoSpeak = e.target.checked; save(); };
  $('#appearance').onchange = (e) => { st.appearance = e.target.value; save(); applyLook(); };
  $('#speechCheck').onchange = (e) => { st.speechCheck = e.target.checked; save(); };
  if ($('#dlAudio')) $('#dlAudio').onclick = downloadAudio;
  $('#export').onclick = exportBackup;
  $('#import').onclick = () => $('#importFile').click();
  $('#importFile').onchange = (e) => importBackup(e.target.files[0]);
  $('#reset').onclick = () => {
    if (!confirm(`Reset all ${c.name} progress? This can’t be undone.`)) return;
    delete state.courses[c.id];
    save();
    location.hash = '#/today';
  };
}

// ---------------------------------------------------------------- offline audio

async function downloadAudio() {
  const btn = $('#dlAudio'); const status = $('#dlStatus');
  const voice = speechLang();
  const urls = [
    ...[...(recordedSets[voice] || [])].map((k) => recordedUrl(voice, k)),
    ...[...(audioSets[voice] || [])].filter((k) => !(recordedSets[voice] && recordedSets[voice].has(k))).map((k) => `audio/${voice}/${k}.${audioManifest.ext}`),
  ];
  btn.disabled = true;
  let done = 0; let failed = 0;
  const queue = urls.slice();
  const worker = async () => {
    while (queue.length) {
      const u = queue.shift();
      // the service worker stores every successful response for offline use
      try { const r = await fetch(u); if (!r.ok) failed++; } catch { failed++; }
      done++;
      if (status && (done % 10 === 0 || done === urls.length)) status.textContent = `${done} / ${urls.length}`;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (status) status.textContent = failed ? `Done, but ${failed} clips failed. Try again when online.` : `All ${urls.length} clips are available offline.`;
  btn.disabled = false;
}

// ---------------------------------------------------------------- backup

function exportBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `languageLearn-backup-${today()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importBackup(file) {
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { alert('That file isn’t a languageLearn backup (not valid JSON).'); return; }
  if (!data || data.version !== 1 || typeof data.courses !== 'object') { alert('That file isn’t a languageLearn backup.'); return; }
  const count = (d) => Object.values(d.courses || {}).reduce((n, c) => n + Object.keys(c.words || {}).length, 0);
  if (!confirm(`Replace the progress on this device (${count(state)} words learned) with the backup (${count(data)} words learned)?`)) return;
  state = sanitizeState(data);
  save();
  location.hash = '#/today';
}

// ---------------------------------------------------------------- boot

(async function boot() {
  // show the last used language's look right away (the server copy, if any, arrives a moment later)
  try { state = sanitizeState(JSON.parse(localStorage.getItem(LS_KEY) || 'null')); applyLook(); } catch { /* defaults */ }
  await Promise.all([loadState(), loadAudioManifest()]);
  if (storage === 'device' && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // offline support only for the installed (hosted) app; the local server always serves fresh files
  if (storage === 'device' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  $('#modeBtn').onclick = toggleMode;
  window.addEventListener('hashchange', route);
  route();
  // PC and phone share data/progress.json: pick up the other device's progress when this tab comes back
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || savePending || (session && session.kind !== 'done')) return;
    await loadState();
    route();
  });
  // voices often arrive a moment after load; redraw once so 🔊 buttons use them
  if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', () => { if (!session) route(); }, { once: true });
})();
