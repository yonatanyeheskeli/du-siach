// Co-Parents: אפליקציה לתקשורת רגועה בין הורים גרושים.
// כל הנתונים נשמרים במכשיר (localStorage). ניסוח מחדש עובר דרך השרת (Claude) או ניסוח מקומי כגיבוי.

import { localRephrase as localRephraseCore, toneOf } from './rephrase-local.js';
const STORE_KEY = 'dusiach.v1';
// true כשהאפליקציה רצה בתוך עמוד אחר (למשל כעמוד ב-claude.ai): שם אין הדפסה והורדות
const EMBEDDED = (() => { try { return window.self !== window.top; } catch { return true; } })();
const DAY = 86400000;

/* ---------- עזרי תאריך ---------- */
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const WD_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const shortDate = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
const longDate = (d) => `יום ${WEEKDAYS[d.getDay()]}, ${d.getDate()} ב${MONTHS[d.getMonth()]}`;
const dayLabel = (d) => `יום ${WEEKDAYS[d.getDay()]} ${shortDate(d)}`;
const timeOf = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const shekel = (n) => `₪${Math.round(n).toLocaleString('he-IL')}`;
const uid = () => Math.random().toString(36).slice(2, 10);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- מצב ---------- */
function seed() {
  const t = today();
  // עוגן: יום חמישי האחרון שבו הילד עבר להורה א׳
  let anchor = addDays(t, -((t.getDay() - 4 + 7) % 7));
  const now = Date.now();
  const s = {
    settings: { A: 'הורה א׳', B: 'הורה ב׳', child: 'נועם', splitA: 50, anchor: iso(anchor), handoff: '08:00', handoffPlace: 'בית הספר' },
    me: 'A',
    overrides: {},
    messages: [
      { id: uid(), from: 'A', text: 'אתה מחזיר אותו ב-18:00 אחרי החוג, נכון?', ts: now - DAY - 3600e3 * 2, assisted: false },
      { id: uid(), from: 'B', text: 'כן, אני בדרך. יש פקק.', ts: now - DAY - 3600e3 * 1.5, assisted: false },
      { id: uid(), from: 'B', text: 'הגעתי ב-18:15, סליחה על האיחור.', ts: now - DAY - 3600e3 * 1.2, assisted: false },
    ],
    swaps: [],
    expenses: [
      { id: uid(), title: 'משקפיים', amount: 640, date: iso(addDays(t, -10)), payer: 'A', status: 'approved', ts: now - 10 * DAY },
      { id: uid(), title: 'ציוד לבית ספר', amount: 210, date: iso(addDays(t, -2)), payer: 'A', status: 'approved', ts: now - 2 * DAY },
      { id: uid(), title: 'חוג שחייה', amount: 380, date: iso(addDays(t, -4)), payer: 'B', status: 'pending', ts: now - 4 * DAY },
    ],
    log: [],
  };
  const swapDate = addDays(anchor, 6); // יום רביעי שלפני ההחלפה הבאה
  s.swaps.push({ id: uid(), date: iso(swapDate), to: 'B', by: 'B', note: 'יש לי יום חופש, אשמח לקחת אותו כבר ביום רביעי.', status: 'pending', ts: now - 3600e3 * 5 });
  s.log.push(
    { id: uid(), type: 'swap', title: `החלפה אושרה: ${dayLabel(addDays(t, -40))} עבר להורה ב׳`, detail: 'שני ההורים אישרו', ts: now - 40 * DAY },
    { id: uid(), type: 'expense', title: 'הוצאה אושרה: משקפיים', detail: '₪640 · שילם/ה הורה א׳', ts: now - 9 * DAY },
    { id: uid(), type: 'decision', title: 'הוסכם: האיסוף ממסיבת הכיתה אצל הורה א׳', detail: 'סומן מתוך השיחה בצ׳אט', ts: now - 15 * DAY },
    { id: uid(), type: 'decision', title: 'הוסכם: חוג שחייה ביום שלישי ב-17:30', detail: 'סומן מתוך השיחה בצ׳אט', ts: now - 4 * DAY, forKids: true },
    { id: uid(), type: 'expense', title: 'הוצאה אושרה: ציוד לבית ספר', detail: '₪210 · שילם/ה הורה א׳', ts: now - 1 * DAY },
  );
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return seed();
}
let state = load();
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

const me = () => state.me;
const other = (p = state.me) => (p === 'A' ? 'B' : 'A');
const nameOf = (p) => state.settings[p];
const letterOf = (p) => (p === 'A' ? 'א׳' : 'ב׳');

function log(type, title, detail = '') {
  state.log.push({ id: uid(), type, title, detail, ts: Date.now() });
}

/* ---------- משמורת ---------- */
function baseCustody(date) {
  const anchor = parseIso(state.settings.anchor);
  const weeks = Math.floor(Math.round((date - anchor) / DAY) / 7);
  return ((weeks % 2) + 2) % 2 === 0 ? 'A' : 'B';
}
function custody(date) {
  return state.overrides[iso(date)] || baseCustody(date);
}
function nextHandoff(from = today()) {
  const cur = custody(from);
  for (let i = 1; i <= 60; i++) {
    const d = addDays(from, i);
    if (custody(d) !== cur) return { date: d, to: custody(d) };
  }
  return null;
}

/* ---------- ניסוח מקומי (גיבוי בלי AI): rephrase-local.js ---------- */
const localRephrase = (draft) => localRephraseCore(draft, { child: state.settings.child });

let aiStatus = null;
async function checkAi() {
  try {
    const r = await fetch('/api/status');
    aiStatus = r.ok ? await r.json() : { ai: false, offline: true }; // בלי השרת שלנו (למשל בעמוד ב-claude.ai)
  } catch { aiStatus = { ai: false, offline: true }; }
  return aiStatus;
}

async function rephrase(draft) {
  if (aiStatus && !aiStatus.ai) return localRephrase(draft); // אין מפתח: לא פונים לשרת בכלל
  const context = state.messages.slice(-8).map((m) => ({ from: nameOf(m.from), text: m.text }));
  try {
    const r = await fetch('/api/rephrase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draft, context, childName: state.settings.child, otherName: nameOf(other()) }),
    });
    if (r.ok) return await r.json();
    const err = await r.json().catch(() => ({}));
    if (err.error === 'refusal') return { ...localRephrase(draft), note: 'ה-AI לא הציע ניסוח להודעה הזו, אז מוצג ניסוח בסיסי.' };
  } catch { /* fall through */ }
  return localRephrase(draft);
}

/* ---------- UI כללי ---------- */
const view = document.getElementById('view');
const dialog = document.getElementById('dialog');
const toastEl = document.getElementById('toast');
let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
}
const ICON = {
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  card: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><circle cx="16" cy="15" r="1.2"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.5A8 8 0 1 1 21 12z"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg>',
  send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-3-6-7-2z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  print: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg>',
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6L3.3 9.2l6.1-.6z"/></svg>',
};

function openSheet(html, onMount) {
  dialog.returnValue = '';
  dialog.innerHTML = `<form method="dialog" class="sheet-in">${html}</form>`;
  dialog.showModal();
  onMount?.(dialog.querySelector('form'));
}
function closeSheet() { dialog.close(); }
dialog.addEventListener('click', (e) => { if (e.target === dialog) closeSheet(); });

function pendingForMe() {
  const swaps = state.swaps.filter((s) => s.status === 'pending' && s.by !== me());
  const expenses = state.expenses.filter((x) => x.status === 'pending' && x.payer !== me());
  return { swaps, expenses };
}

function renderChrome(tab) {
  document.getElementById('app').classList.toggle('kids', tab === 'kids');
  const p = pendingForMe();
  document.querySelectorAll('.tabbar a').forEach((a) => {
    const on = a.dataset.tab === tab;
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    a.querySelector('.dot')?.remove();
    const n = a.dataset.tab === 'calendar' ? p.swaps.length : a.dataset.tab === 'expenses' ? p.expenses.length : 0;
    if (n) a.insertAdjacentHTML('beforeend', `<span class="dot" aria-label="${n} ממתינים">${n}</span>`);
  });
}


/* ---------- מסך בית ---------- */
function renderHome() {
  const t = today();
  const who = custody(t);
  const nh = nextHandoff(t);
  const p = pendingForMe();
  const s = state.settings;
  const recent = [...state.log].filter((e) => e.type !== 'note').sort((a, b) => b.ts - a.ts).slice(0, 2);
  const mineTonight = who === me();
  const handoffText = nh
    ? `ב${dayLabel(nh.date)} ב-${s.handoff} ${s.child} עובר/ת ל${nh.to === me() ? 'ך' : nameOf(nh.to)}, בהחלפה ב${s.handoffPlace}.`
    : '';

  view.innerHTML = `
    <div class="page-head">
      <div class="head-row">
        <span>
          <p>${longDate(t)}</p>
          <h1>שלום, ${esc(nameOf(me()))}</h1>
        </span>
        <a class="icon-btn" href="#settings" aria-label="הגדרות">${ICON.gear}</a>
      </div>
    </div>
    <div class="hero">
      <p class="eyebrow">הערב</p>
      <p class="big">${esc(s.child)} ${mineTonight ? 'אצלך' : 'אצל ' + esc(nameOf(who))}</p>
      <p class="sub">${esc(handoffText)}</p>
    </div>
    <h2 class="section">ממתין לך</h2>
    ${p.swaps.map((sw) => `
      <a class="row-card" href="#calendar">
        <span class="ic teal">${ICON.cal}</span>
        <span class="txt"><span class="t">החלפה ב${dayLabel(parseIso(sw.date))}</span><span class="s">בקשה מ${esc(nameOf(sw.by))} · ממתינה לתשובה שלך</span></span>
        ${ICON.chev}
      </a>`).join('')}
    ${p.expenses.map((x) => `
      <a class="row-card" href="#expenses">
        <span class="ic rose">${ICON.card}</span>
        <span class="txt"><span class="t">${esc(x.title)} · ${shekel(x.amount)}</span><span class="s">הוצאה חדשה · ממתינה לאישור שלך</span></span>
        ${ICON.chev}
      </a>`).join('')}
    ${!p.swaps.length && !p.expenses.length ? '<p class="empty">אין כרגע שום דבר שמחכה לך.</p>' : ''}
    <h2 class="section">נרשם לאחרונה</h2>
    ${recent.map((e) => `
      <a class="row-card" href="#timeline">
        <span class="ic green">${ICON.check}</span>
        <span class="txt"><span class="t">${esc(e.title)}</span><span class="s">${shortDate(new Date(e.ts))} · נרשם בציר הזמן</span></span>
        ${ICON.chev}
      </a>`).join('') || '<p class="empty">עוד לא נרשם כלום.</p>'}
    <a class="btn primary block" href="#chat">${ICON.chat}<span>כתיבת הודעה ל${esc(nameOf(other()))}</span></a>
    <a class="link-btn" style="align-self:center;display:flex;align-items:center;min-height:40px" href="#kids">מעבר למסך של ${esc(s.child)}</a>
  `;
}

/* ---------- צ׳אט ---------- */
let chatStage = { mode: 'draft', draft: '', suggestion: null, busy: false };

function renderChat() {
  view.classList.add('chat-view');
  const o = other();
  let lastDay = '';
  const msgs = state.messages.map((m) => {
    const d = new Date(m.ts);
    const dk = iso(d);
    let chip = '';
    if (dk !== lastDay) {
      lastDay = dk;
      const diff = Math.round((today() - parseIso(dk)) / DAY);
      chip = `<p class="day-chip">${diff === 0 ? 'היום' : diff === 1 ? 'אתמול' : dayLabel(d)}</p>`;
    }
    const mine = m.from === me();
    return `${chip}<div class="bubble ${mine ? 'mine' : 'theirs'}">${esc(m.text)}<span class="meta"><span>${timeOf(m.ts)}${m.assisted ? ' · נוסח בעזרת Co-Parents' : ''}</span><button type="button" class="mark" data-mark="${m.id}">סימון כהסכמה</button></span></div>`;
  }).join('');

  const st = chatStage;
  let composer;
  if (st.mode === 'suggest' && st.suggestion) {
    const sg = st.suggestion;
    composer = `
      <div class="suggest">
        <span class="h">${ICON.spark}הצעה לניסוח${sg.source === 'local' ? ' (ניסוח בסיסי, בלי AI)' : ''}</span>
        ${sg.tone === 'hostile' ? '<p class="tone-warn">הטיוטה המקורית נשמעת טעונה מאוד. כדאי לשלוח את הגרסה הרגועה.</p>' : ''}
        ${sg.tone === 'calm' ? '<p class="note">הטיוטה שלך כבר רגועה ועניינית. כמעט לא נדרש שינוי.</p>' : ''}
        <label class="note" for="sugText">אפשר לערוך את ההצעה לפני השליחה</label>
        <textarea id="sugText" rows="3">${esc(sg.rephrased)}</textarea>
        <div class="tags">${(sg.tags || []).map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        ${sg.note ? `<p class="note">${esc(sg.note)}</p>` : ''}
      </div>
      <div class="btn-row">
        <button type="button" class="btn primary" id="sendSug">${ICON.send}<span>שליחת הניסוח</span></button>
        <button type="button" class="btn ghost" id="backEdit">חזרה לעריכה</button>
      </div>`;
  } else {
    composer = `
      <label for="draft">ההודעה שלך ל${esc(nameOf(o))}</label>
      <textarea id="draft" rows="2" placeholder="מה רצית לכתוב?">${esc(st.draft)}</textarea>
      <div class="btn-row">
        <button type="button" class="btn primary" id="toSuggest" ${st.busy ? 'disabled' : ''}>${st.busy ? '<span class="spin"></span><span>מנסח…</span>' : ICON.spark + '<span>ניסוח רגוע</span>'}</button>
        <button type="button" class="btn ghost" id="sendRaw" style="flex:0 0 auto">לשלוח כך</button>
      </div>`;
  }

  view.innerHTML = `
    <div class="chat-head">
      <span class="n">${esc(nameOf(o))}</span>
      <span class="d">שיחה על ${esc(state.settings.child)} · נשמרת בציר הזמן</span>
    </div>
    <div class="messages" id="msgs"><div class="spacer"></div>${msgs || '<p class="empty" style="text-align:center">עוד אין הודעות. כתבו את ההודעה הראשונה.</p>'}</div>
    <div class="composer">${composer}</div>
  `;
  const box = document.getElementById('msgs');
  box.scrollTop = box.scrollHeight;

  const draftEl = document.getElementById('draft');
  draftEl?.addEventListener('input', (e) => { chatStage.draft = e.target.value; });

  document.getElementById('toSuggest')?.addEventListener('click', async () => {
    const draft = chatStage.draft.trim();
    if (!draft) { toast('כתבו קודם טיוטה'); draftEl.focus(); return; }
    chatStage.busy = true; renderChat();
    const sg = await rephrase(draft);
    chatStage = { ...chatStage, busy: false, mode: 'suggest', suggestion: sg };
    if (location.hash.startsWith('#chat')) renderChat();
  });
  document.getElementById('sendRaw')?.addEventListener('click', () => {
    const draft = chatStage.draft.trim();
    if (!draft) { toast('אין מה לשלוח'); return; }
    const tone = toneOf(draft);
    if (tone !== 'calm') {
      openSheet(`
        <h2>רגע לפני ששולחים</h2>
        <p>ההודעה נשמעת טעונה. הודעות כאלה נשמרות בתיעוד ועלולות להסלים. לשלוח בכל זאת?</p>
        <div class="btn-row"><button class="btn primary" value="rephrase">${ICON.spark}<span>בואו ננסח</span></button><button class="btn ghost" value="send">לשלוח כמו שזה</button></div>`);
      dialog.addEventListener('close', function h() {
        dialog.removeEventListener('close', h);
        if (dialog.returnValue === 'send') sendMessage(draft, false);
        else if (dialog.returnValue === 'rephrase') document.getElementById('toSuggest')?.click();
      });
      return;
    }
    sendMessage(draft, false);
  });
  document.getElementById('sendSug')?.addEventListener('click', () => {
    const text = document.getElementById('sugText').value.trim();
    if (text) sendMessage(text, true);
  });
  document.getElementById('backEdit')?.addEventListener('click', () => { chatStage.mode = 'draft'; renderChat(); });

  view.querySelectorAll('[data-mark]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const m = state.messages.find((x) => x.id === b.dataset.mark);
    markAgreement(m);
  }));
  view.querySelectorAll('.bubble').forEach((bub) => bub.addEventListener('click', () => {
    const wasOpen = bub.classList.contains('open');
    view.querySelectorAll('.bubble.open').forEach((x) => x.classList.remove('open'));
    if (!wasOpen) bub.classList.add('open');
  }));
}

function sendMessage(text, assisted) {
  state.messages.push({ id: uid(), from: me(), text, ts: Date.now(), assisted });
  save();
  chatStage = { mode: 'draft', draft: '', suggestion: null, busy: false };
  renderChat();
  toast(assisted ? 'נשלח. הניסוח נשמר בתיעוד.' : 'נשלח.');
}

function markAgreement(m) {
  openSheet(`
    <h2>מה הוסכם?</h2>
    <p>ההסכמה תירשם בציר הזמן, עם תאריך, כדי ששניכם תוכלו לחזור אליה.</p>
    <label class="field"><span>ניסוח ההסכמה</span><textarea name="t" rows="3" required>${esc(m.text)}</textarea></label>
    <label class="check-row"><input type="checkbox" name="kids" id="forKids"><span>להציג גם במסך של ${esc(state.settings.child)}<small>מתאים לחוגים, אירועים ותוכניות. לא לענייני כסף או מחלוקות.</small></span></label>
    <div class="btn-row"><button class="btn primary" value="ok">${ICON.check}<span>רישום ההסכמה</span></button><button class="btn ghost" value="cancel" formnovalidate>ביטול</button></div>`);
  dialog.addEventListener('close', function h() {
    dialog.removeEventListener('close', h);
    if (dialog.returnValue !== 'ok') return;
    const t = dialog.querySelector('textarea').value.trim();
    const forKids = dialog.querySelector('#forKids').checked;
    if (!t) return;
    log('decision', `הוסכם: ${t}`, `סומן מתוך השיחה בצ׳אט על ידי ${nameOf(me())}`);
    if (forKids) state.log[state.log.length - 1].forKids = true;
    save();
    toast('ההסכמה נרשמה בציר הזמן');
  });
}

/* ---------- יומן ---------- */
let calMonth = (() => { const t = today(); return new Date(t.getFullYear(), t.getMonth(), 1); })();

function renderCalendar() {
  const t = today();
  const y = calMonth.getFullYear(), mth = calMonth.getMonth();
  const first = new Date(y, mth, 1);
  const daysIn = new Date(y, mth + 1, 0).getDate();
  const pendingDates = new Set(state.swaps.filter((s) => s.status === 'pending').map((s) => s.date));
  let cells = '';
  for (let i = 0; i < first.getDay(); i++) cells += '<span></span>';
  for (let d = 1; d <= daysIn; d++) {
    const date = new Date(y, mth, d);
    const who = custody(date);
    const cls = ['day', who, date.getTime() === t.getTime() ? 'today' : '', pendingDates.has(iso(date)) ? 'pending' : '', date < t ? 'past' : ''].join(' ');
    cells += `<button type="button" class="${cls}" data-date="${iso(date)}" aria-label="${dayLabel(date)}: אצל ${esc(nameOf(who))}">${d}<small>${letterOf(who)}</small></button>`;
  }

  const pending = state.swaps.filter((s) => s.status === 'pending').sort((a, b) => a.date.localeCompare(b.date));
  const recentDone = state.swaps.filter((s) => s.status !== 'pending').sort((a, b) => b.resolvedTs - a.resolvedTs).slice(0, 2);

  const swapCard = (s) => {
    const d = parseIso(s.date);
    const mineReq = s.by === me();
    return `
      <div class="stack-card">
        <span class="pill ${mineReq ? 'grey' : 'rose'}" style="align-self:flex-start">${mineReq ? 'הבקשה שלך · ממתינה ל' + esc(nameOf(other())) : 'בקשת החלפה · ' + esc(nameOf(s.by))}</span>
        <p style="margin:0;font-size:16px;line-height:1.5">${dayLabel(d)}: ${esc(state.settings.child)} אצל ${esc(nameOf(s.to))}${baseCustody(d) !== s.to ? `, במקום אצל ${esc(nameOf(baseCustody(d)))}` : ''}.</p>
        ${s.note ? `<p style="margin:0;font-size:14px;color:var(--muted)">״${esc(s.note)}״</p>` : ''}
        ${mineReq
          ? `<button type="button" class="btn ghost sm" data-cancel="${s.id}" style="align-self:flex-start">ביטול הבקשה</button>`
          : `<div class="btn-row"><button type="button" class="btn primary sm" data-approve="${s.id}">אישור</button><button type="button" class="btn ghost sm" data-decline="${s.id}">דחייה</button></div>`}
      </div>`;
  };

  view.innerHTML = `
    <div class="page-head"><h1>יומן</h1><p>לחיצה על יום לבקשת החלפה</p></div>
    <div class="cal">
      <div class="cal-nav">
        <button type="button" id="calPrev" aria-label="החודש הקודם">${ICON.prev}</button>
        <strong>${MONTHS[mth]} ${y}</strong>
        <button type="button" id="calNext" aria-label="החודש הבא">${ICON.next}</button>
      </div>
      <div class="grid7">${WD_SHORT.map((w) => `<span class="wd">${w}</span>`).join('')}</div>
      <div class="grid7">${cells}</div>
    </div>
    <div class="legend">
      <span><i style="background:var(--teal-soft)"></i>אצל ${esc(nameOf('A'))} (א׳)</span>
      <span><i style="background:var(--rose-soft)"></i>אצל ${esc(nameOf('B'))} (ב׳)</span>
      <span><i style="border:2px dashed #B9492F"></i>בקשה פתוחה</span>
    </div>
    ${pending.length ? '<h2 class="section" style="margin-top:12px">בקשות פתוחות</h2>' + pending.map(swapCard).join('') : ''}
    ${recentDone.map((s) => `<div class="status-box ${s.status === 'approved' ? 'ok' : 'off'}"><b>${s.status === 'approved' ? 'אושר.' : 'נדחה.'}</b> ${dayLabel(parseIso(s.date))}: ${s.status === 'approved' ? 'היומן עודכן.' : 'נשארת החלוקה הרגילה.'} ההחלטה נרשמה בציר הזמן.</div>`).join('')}
  `;

  document.getElementById('calPrev').onclick = () => { calMonth = new Date(y, mth - 1, 1); renderCalendar(); };
  document.getElementById('calNext').onclick = () => { calMonth = new Date(y, mth + 1, 1); renderCalendar(); };

  view.querySelectorAll('[data-date]').forEach((b) => b.addEventListener('click', () => swapSheet(b.dataset.date)));
  view.querySelectorAll('[data-approve]').forEach((b) => b.addEventListener('click', () => resolveSwap(b.dataset.approve, true)));
  view.querySelectorAll('[data-decline]').forEach((b) => b.addEventListener('click', () => resolveSwap(b.dataset.decline, false)));
  view.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => {
    state.swaps = state.swaps.filter((s) => s.id !== b.dataset.cancel); save(); renderCalendar(); toast('הבקשה בוטלה');
  }));
}

function swapSheet(dateStr) {
  const d = parseIso(dateStr);
  if (d < today()) { toast('אי אפשר לבקש החלפה ליום שעבר'); return; }
  const cur = custody(d);
  openSheet(`
    <h2>בקשת החלפה</h2>
    <p>כרגע ב${dayLabel(d)} ${esc(state.settings.child)} אצל ${esc(nameOf(cur))}. הבקשה תישלח ל${esc(nameOf(other()))} לאישור.</p>
    <label class="field"><span>תאריך</span><input type="date" name="date" value="${dateStr}" min="${iso(today())}" required></label>
    <div class="field"><span>אצל מי ${esc(state.settings.child)} יהיה/תהיה באותו יום?</span>
      <div class="seg">
        <label><input type="radio" name="to" value="A" ${cur === 'B' ? 'checked' : ''}><span>${esc(nameOf('A'))}</span></label>
        <label><input type="radio" name="to" value="B" ${cur === 'A' ? 'checked' : ''}><span>${esc(nameOf('B'))}</span></label>
      </div>
    </div>
    <label class="field"><span>הסבר קצר (לא חובה)</span><textarea name="note" rows="2" placeholder="למשל: יש לי אירוע משפחתי באותו ערב"></textarea><small>טיפ: בקשה עם סיבה ברורה מתקבלת בקלות רבה יותר.</small></label>
    <div class="btn-row"><button class="btn primary" value="ok">${ICON.send}<span>שליחת הבקשה</span></button><button class="btn ghost" value="cancel" formnovalidate>ביטול</button></div>`);
  dialog.addEventListener('close', function h() {
    dialog.removeEventListener('close', h);
    if (dialog.returnValue !== 'ok') return;
    const f = new FormData(dialog.querySelector('form'));
    const date = f.get('date');
    const to = f.get('to');
    if (!date || !to) return;
    if (custody(parseIso(date)) === to) { toast(`באותו יום ${state.settings.child} כבר אצל ${nameOf(to)}`); return; }
    state.swaps.push({ id: uid(), date, to, by: me(), note: String(f.get('note') || '').trim(), status: 'pending', ts: Date.now() });
    save();
    renderCalendar();
    renderChrome('calendar');
    toast(`הבקשה נשלחה ל${nameOf(other())}`);
  });
}

function resolveSwap(id, approve) {
  const s = state.swaps.find((x) => x.id === id);
  if (!s) return;
  s.status = approve ? 'approved' : 'declined';
  s.resolvedTs = Date.now();
  const d = parseIso(s.date);
  if (approve) {
    if (baseCustody(d) === s.to) delete state.overrides[s.date]; else state.overrides[s.date] = s.to;
    log('swap', `החלפה אושרה: ${dayLabel(d)} אצל ${nameOf(s.to)}`, `ביקש/ה ${nameOf(s.by)} · אישר/ה ${nameOf(me())}`);
  } else {
    log('swap', `החלפה נדחתה: ${dayLabel(d)}`, `ביקש/ה ${nameOf(s.by)} · נדחה על ידי ${nameOf(me())}`);
  }
  save();
  renderCalendar();
  renderChrome('calendar');
  toast(approve ? 'אושר. היומן עודכן.' : `נדחה. ${nameOf(s.by)} יקבל/תקבל הודעה ניטרלית.`);
}

/* ---------- הוצאות ---------- */
function balance() {
  // כמה B חייב ל-A (שלילי = A חייב ל-B)
  const shareA = state.settings.splitA / 100;
  let owedToA = 0;
  for (const x of state.expenses) {
    if (x.status !== 'approved') continue;
    if (x.payer === 'A') owedToA += x.amount * (1 - shareA);
    else owedToA -= x.amount * shareA;
  }
  for (const p of state.payments || []) owedToA += p.from === 'B' ? -p.amount : p.amount;
  return owedToA;
}

function renderExpenses() {
  const s = state.settings;
  const bal = balance();
  const meIsA = me() === 'A';
  const owedToMe = meIsA ? bal : -bal;
  const pendingCount = state.expenses.filter((x) => x.status === 'pending').length;
  const shareOf = (x, p) => x.amount * (p === 'A' ? s.splitA : 100 - s.splitA) / 100;
  const list = [...state.expenses].sort((a, b) => b.date.localeCompare(a.date));

  const hero = Math.abs(owedToMe) < 1
    ? `<p class="eyebrow">היתרה</p><p class="huge">מאוזן</p><p class="sub">אף אחד לא חייב לאף אחד כרגע.</p>`
    : owedToMe > 0
      ? `<p class="eyebrow">${esc(nameOf(other()))} חייב/ת לך</p><p class="huge">${shekel(owedToMe)}</p>`
      : `<p class="eyebrow">את/ה חייב/ת ל${esc(nameOf(other()))}</p><p class="huge">${shekel(-owedToMe)}</p>`;

  view.innerHTML = `
    <div class="page-head"><h1>הוצאות משותפות</h1><p>חלוקה ${s.splitA}/${100 - s.splitA}, לפי ההסכם ביניכם</p></div>
    <div class="hero">${hero}${pendingCount ? `<p class="sub">לא כולל ${pendingCount === 1 ? 'הוצאה אחת שממתינה' : pendingCount + ' הוצאות שממתינות'} לאישור.</p>` : ''}
      ${Math.abs(owedToMe) >= 1 && owedToMe < 0 ? `<button type="button" class="btn ghost sm" id="settle" style="align-self:flex-start;border-color:#5B6770;color:var(--on-dark)">סימון שהעברתי ${shekel(-owedToMe)}</button>` : ''}
    </div>
    <h2 class="section">הוצאות אחרונות</h2>
    ${list.map((x) => {
      const payerMe = x.payer === me();
      const sub = `${shortDate(parseIso(x.date))} · ${payerMe ? 'שילמת' : 'שילם/ה ' + esc(nameOf(x.payer))} · ${payerMe ? 'החלק של ' + esc(nameOf(other())) : 'החלק שלך'}: ${shekel(shareOf(x, payerMe ? other() : me()))}`;
      let foot = '';
      if (x.status === 'pending' && !payerMe) foot = `<div class="btn-row" style="align-items:center"><span class="pill rose" style="flex:1">ממתינה לאישור שלך</span><button type="button" class="btn primary sm" data-ok="${x.id}" style="flex:0 0 auto">אישור</button><button type="button" class="btn ghost sm" data-no="${x.id}" style="flex:0 0 auto">דחייה</button></div>`;
      else if (x.status === 'pending') foot = `<span class="pill grey" style="align-self:flex-start">ממתינה לאישור של ${esc(nameOf(other()))}</span>`;
      else if (x.status === 'declined') foot = `<span class="pill grey" style="align-self:flex-start">נדחתה · לא נספרת ביתרה</span>`;
      return `<div class="stack-card"><div class="top"><span class="txt" style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:700">${esc(x.title)}</span><span style="font-size:14px;color:var(--muted)">${sub}</span></span><span style="font-family:var(--display);font-size:18px;font-weight:700">${shekel(x.amount)}</span></div>${foot}</div>`;
    }).join('') || '<p class="empty">עוד אין הוצאות.</p>'}
    <button type="button" class="btn outline block" id="addExp">${ICON.plus}<span>הוספת הוצאה</span></button>
  `;

  document.getElementById('addExp').onclick = expenseSheet;
  document.getElementById('settle')?.addEventListener('click', () => {
    state.payments = state.payments || [];
    const amt = Math.round(-owedToMe);
    state.payments.push({ id: uid(), from: me(), amount: amt, ts: Date.now() });
    log('expense', `העברה: ${nameOf(me())} העביר/ה ${shekel(amt)} ל${nameOf(other())}`, 'סגירת יתרה');
    save(); renderExpenses(); toast('ההעברה נרשמה');
  });
  view.querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', () => resolveExpense(b.dataset.ok, true)));
  view.querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', () => resolveExpense(b.dataset.no, false)));
}

function expenseSheet() {
  openSheet(`
    <h2>הוצאה חדשה</h2>
    <p>ההוצאה תישלח ל${esc(nameOf(other()))} לאישור, ורק אחרי האישור תיכנס ליתרה.</p>
    <label class="field"><span>על מה?</span><input type="text" name="title" required maxlength="60" placeholder="למשל: חוג כדורגל"></label>
    <div class="two">
      <label class="field"><span>סכום (₪)</span><input type="number" name="amount" required min="1" step="1" inputmode="numeric"></label>
      <label class="field"><span>תאריך</span><input type="date" name="date" value="${iso(today())}" required></label>
    </div>
    <label class="field"><span>צילום קבלה (לא חובה)</span><input type="file" name="receipt" accept="image/*" capture="environment"><small>הקבלה נשארת במכשיר שלך בלבד בגרסה הזו.</small></label>
    <div class="btn-row"><button class="btn primary" value="ok">${ICON.send}<span>שליחה לאישור</span></button><button class="btn ghost" value="cancel" formnovalidate>ביטול</button></div>`);
  dialog.addEventListener('close', function h() {
    dialog.removeEventListener('close', h);
    if (dialog.returnValue !== 'ok') return;
    const f = new FormData(dialog.querySelector('form'));
    const amount = Number(f.get('amount'));
    const title = String(f.get('title') || '').trim();
    if (!title || !(amount > 0)) return;
    state.expenses.push({ id: uid(), title, amount, date: f.get('date'), payer: me(), status: 'pending', ts: Date.now(), hasReceipt: Boolean(f.get('receipt')?.size) });
    save(); renderExpenses(); renderChrome('expenses');
    toast(`נשלח ל${nameOf(other())} לאישור`);
  });
}

function resolveExpense(id, ok) {
  const x = state.expenses.find((e) => e.id === id);
  if (!x) return;
  x.status = ok ? 'approved' : 'declined';
  log('expense', `הוצאה ${ok ? 'אושרה' : 'נדחתה'}: ${x.title}`, `${shekel(x.amount)} · שילם/ה ${nameOf(x.payer)}`);
  save(); renderExpenses(); renderChrome('expenses');
  toast(ok ? 'אושרה והתווספה ליתרה' : 'ההוצאה נדחתה');
}

/* ---------- ציר זמן ---------- */
let tlFilter = 'all';
const KINDS = {
  decision: { label: 'החלטה', letter: ICON.check, cls: 'green' },
  expense: { label: 'הוצאה', letter: '₪', cls: 'rose' },
  swap: { label: 'החלפה', letter: ICON.cal, cls: 'teal' },
  message: { label: 'הודעה', letter: ICON.chat, cls: 'teal' },
};

function renderTimeline() {
  const events = [...state.log].sort((a, b) => b.ts - a.ts).filter((e) => tlFilter === 'all' || e.type === tlFilter);
  const chips = [['all', 'הכול'], ['decision', 'החלטות'], ['expense', 'הוצאות'], ['swap', 'החלפות']];
  view.innerHTML = `
    <div class="page-head"><h1>ציר זמן ותיעוד</h1><p>כל ההחלטות וההסכמות במקום אחד</p></div>
    <div class="print-only" style="padding:0 24px 12px;font-size:14px">דוח תיעוד: ${esc(nameOf('A'))} ו${esc(nameOf('B'))}, בנוגע ל${esc(state.settings.child)} · הופק ב${longDate(today())}</div>
    <div class="chips" role="group" aria-label="סינון">${chips.map(([id, l]) => `<button type="button" data-f="${id}" aria-pressed="${tlFilter === id}">${l}</button>`).join('')}</div>
    <div class="tl">${events.map((e) => {
      const k = KINDS[e.type] || KINDS.decision;
      const d = new Date(e.ts);
      return `<div class="tl-item"><span class="tl-dot ic ${k.cls}">${k.letter}</span><div class="tl-body"><div class="k"><span>${k.label}</span><span>${shortDate(d)}.${d.getFullYear()} · ${timeOf(e.ts)}</span></div><div class="t">${esc(e.title)}</div>${e.detail ? `<div class="s">${esc(e.detail)}</div>` : ''}</div></div>`;
    }).join('') || '<p class="empty">אין רשומות בסינון הזה.</p>'}</div>
    <button type="button" class="btn ghost block no-print" id="printBtn">${ICON.print}<span>הפקת דוח (הדפסה או PDF)</span></button>
  `;
  view.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { tlFilter = b.dataset.f; renderTimeline(); }));
  const printBtn = document.getElementById('printBtn');
  if (EMBEDDED) printBtn.hidden = true; // בתוך עמוד של claude.ai אי אפשר להדפיס
  else printBtn.onclick = () => window.print();
}

/* ---------- מסך ילדים ---------- */
function renderKids() {
  const t = today();
  const s = state.settings;
  const who = custody(t);
  const nh = nextHandoff(t);
  // רק הסכמות שההורים בחרו להציג לילד (חוגים, אירועים), לא כל הסכמה מהצ׳אט
  const lastDecision = [...state.log].filter((e) => e.type === 'decision' && e.forKids).sort((a, b) => b.ts - a.ts)[0];
  let week = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(t, i);
    const w = custody(d);
    const dayName = i === 0 ? 'היום' : i === 1 ? 'מחר' : WD_SHORT[d.getDay()];
    week += `<div class="day ${w} ${i === 0 ? 'today' : ''}" aria-label="${dayLabel(d)}: אצל ${esc(nameOf(w))}"><span>${dayName}</span><b>${d.getDate()}</b><small>${esc(nameOf(w))}</small></div>`;
  }
  view.innerHTML = `
    <div class="kids-wrap">
      <div class="kids-top"><h1>היי ${esc(s.child)}!</h1><a class="link-btn" href="#home" style="color:#5B4A1A">חזרה להורים</a></div>
      <div class="kid-card"><p class="l">הלילה ישנים אצל</p><p class="kid-name ${who === "B" ? "b" : ""}">${esc(nameOf(who))}</p></div>
      ${nh ? `<div class="kid-row"><span class="ic ${nh.to === 'B' ? 'rose' : 'teal'}">${ICON.home}</span><span><span class="t" style="display:block">ב${dayLabel(nh.date)} עוברים ל${esc(nameOf(nh.to))}</span><span class="s">ב-${esc(s.handoff)}, ב${esc(s.handoffPlace)}</span></span></div>` : ''}
      ${lastDecision ? `<div class="kid-row"><span class="ic green">${ICON.star}</span><span><span class="t" style="display:block">${esc(lastDecision.title.replace(/^הוסכם:\s*/, ''))}</span><span class="s">ההורים סיכמו</span></span></div>` : ''}
      <div style="display:flex;flex-direction:column;gap:10px">
        <p style="margin:0;font-size:18px;font-weight:700">השבוע הקרוב</p>
        <div class="grid7 kid-week">${week}</div>
      </div>
    </div>`;
}

/* ---------- הגדרות ---------- */
async function renderSettings() {
  const s = state.settings;
  const st = await checkAi();
  view.innerHTML = `
    <div class="page-head"><h1>הגדרות</h1><p>הפרטים נשמרים במכשיר הזה בלבד</p></div>
    <div class="form" style="padding-bottom:8px">
      <div class="field"><span>מי משתמש עכשיו במכשיר?</span>
        <div class="seg" id="meSeg">
          <label><input type="radio" name="me" value="A" ${me() === 'A' ? 'checked' : ''}><span>${esc(s.A)}</span></label>
          <label><input type="radio" name="me" value="B" ${me() === 'B' ? 'checked' : ''}><span>${esc(s.B)}</span></label>
        </div>
        <small>בגרסת ההדגמה שני ההורים משתמשים באותו מכשיר.</small>
      </div>
    </div>
    ${st.ai
      ? `<div class="status-box ok">ניסוח מחדש עם AI פעיל (<code>${esc(st.model)}</code>).</div>`
      : st.offline
        ? `<div class="status-box off">ניסוח מחדש פועל בדפדפן, במצב בסיסי בלי AI.</div>`
        : `<div class="status-box off">ניסוח מחדש פועל כרגע במצב בסיסי, בלי AI. כדי להפעיל AI, הגדירו <code>ANTHROPIC_API_KEY</code> והפעילו מחדש את השרת.</div>`}
    <form class="form" id="setForm">
      <div class="two">
        <label class="field"><span>שם הורה א׳</span><input type="text" name="A" value="${esc(s.A)}" required maxlength="20"></label>
        <label class="field"><span>שם הורה ב׳</span><input type="text" name="B" value="${esc(s.B)}" required maxlength="20"></label>
      </div>
      <label class="field"><span>שם הילד/ה</span><input type="text" name="child" value="${esc(s.child)}" required maxlength="20"></label>
      <label class="field"><span>החלק של ${esc(s.A)} בהוצאות (%)</span><input type="number" name="splitA" value="${s.splitA}" min="0" max="100" step="5" required><small>החלק של ${esc(s.B)} מחושב אוטומטית.</small></label>
      <label class="field"><span>תחילת שבוע של ${esc(s.A)}</span><input type="date" name="anchor" value="${s.anchor}" required><small>חלוקה של שבוע-שבוע. בתאריך הזה מתחיל שבוע אצל ${esc(s.A)}, והשבוע שאחריו אצל ${esc(s.B)}.</small></label>
      <div class="two">
        <label class="field"><span>שעת החלפה</span><input type="text" name="handoff" value="${esc(s.handoff)}" maxlength="10"></label>
        <label class="field"><span>מקום ההחלפה</span><input type="text" name="handoffPlace" value="${esc(s.handoffPlace)}" maxlength="30"></label>
      </div>
      <button class="btn primary" type="submit">שמירה</button>
    </form>
    <h2 class="section">נתונים</h2>
    <button type="button" class="btn ghost block" id="exportBtn">ייצוא גיבוי (JSON)</button>
    <button type="button" class="btn ghost block" id="demoBtn">טעינת נתוני הדגמה מחדש</button>
    <button type="button" class="btn ghost block" id="clearBtn" style="color:var(--rose-ink);border-color:var(--rose-edge)">התחלה נקייה (מחיקת הכול)</button>
    <div style="height:16px"></div>
  `;
  document.querySelectorAll('#meSeg input').forEach((r) => r.addEventListener('change', () => {
    state.me = r.value; save(); renderSettings(); renderChrome('prefs');
  }));
  document.getElementById('setForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    Object.assign(state.settings, {
      A: f.get('A').trim(), B: f.get('B').trim(), child: f.get('child').trim(),
      splitA: Math.min(100, Math.max(0, Number(f.get('splitA')))), anchor: f.get('anchor'),
      handoff: f.get('handoff').trim(), handoffPlace: f.get('handoffPlace').trim(),
    });
    save(); toast('נשמר'); renderSettings(); renderChrome('prefs');
  });
  if (EMBEDDED) document.getElementById('exportBtn').hidden = true; // הורדת קבצים חסומה בעמוד מוטמע
  document.getElementById('exportBtn').onclick = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dusiach-backup-${iso(today())}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById('demoBtn').onclick = () => confirmSheet('לטעון נתוני הדגמה?', 'כל מה שנשמר עכשיו יוחלף בנתוני ההדגמה.', () => { state = seed(); save(); location.hash = '#home'; route(); toast('נתוני ההדגמה נטענו'); });
  document.getElementById('clearBtn').onclick = () => confirmSheet('למחוק הכול?', 'כל ההודעות, ההוצאות והתיעוד במכשיר הזה יימחקו, ואי אפשר לשחזר אותם. כדאי לייצא גיבוי קודם.', () => {
    const fresh = seed();
    state = { ...fresh, settings: { ...state.settings }, messages: [], swaps: [], expenses: [], log: [], overrides: {}, payments: [] };
    save(); location.hash = '#home'; route(); toast('הכול נמחק');
  });
}

function confirmSheet(title, text, onYes) {
  openSheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="btn-row"><button class="btn primary" value="yes">כן</button><button class="btn ghost" value="no">ביטול</button></div>`);
  dialog.addEventListener('close', function h() {
    dialog.removeEventListener('close', h);
    if (dialog.returnValue === 'yes') onYes();
  });
}

/* ---------- ניתוב ---------- */
const ROUTES = { home: renderHome, chat: renderChat, calendar: renderCalendar, expenses: renderExpenses, timeline: renderTimeline, kids: renderKids, prefs: renderSettings };
function route() {
  const tab = (location.hash.replace(/^#\/?/, '') || 'home').split('/')[0];
  const fn = ROUTES[tab] || renderHome;
  view.classList.remove('chat-view');
  renderChrome(ROUTES[tab] ? tab : 'home');
  fn();
  if (tab !== 'chat') view.scrollTop = 0;
}
window.addEventListener('hashchange', route);

/* ---------- התאמת גודל כתב: במקום לחתוך עם נקודות, מקטינים עד שנכנס ---------- */
const FIT_SELECTOR = '.row-card .t, .row-card .s, .chips button, .kid-week .day small';
const FIT_MIN = 11; // פיקסלים: מתחת לזה עוברים לשורה שנייה במקום להקטין עוד
function fitText() {
  document.querySelectorAll(FIT_SELECTOR).forEach((el) => {
    el.style.fontSize = '';
    el.style.whiteSpace = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth + 1 && size > FIT_MIN) {
      size -= 0.5;
      el.style.fontSize = `${size}px`;
    }
    if (el.scrollWidth > el.clientWidth + 1) el.style.whiteSpace = 'normal';
  });
}
let fitQueued = false;
function queueFit() {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => { fitQueued = false; fitText(); });
}
new MutationObserver(queueFit).observe(view, { childList: true, subtree: true });
window.addEventListener('resize', queueFit);
document.fonts?.ready.then(queueFit);

window.addEventListener('storage', (e) => { if (e.key === STORE_KEY) { state = load(); route(); } });
save();
route();
checkAi();
