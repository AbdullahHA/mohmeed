// The trip page for someone without the app (trip.html). Everything it shows
// comes from web_trip and web_me in 0095_release_104.sql, and is written as
// text, never as markup.
import { $, call, countOf, dayOf, el, formatDay, INVITE_CODE, isAndroid, isolated, tripDates } from './shared.js';

const code = (new URLSearchParams(location.hash.slice(1)).get('j') || '').toUpperCase();

const OFFLINE = 'ما فيه اتصال. تأكد من النت وحاول مرة ثانية.';
const TOO_MANY = 'محاولات كثيرة. جرّب بعد ساعة.';
const CLOSED = 'هذي الرحلة ما تنفتح في المتصفح. اطلب من منظّم الرحلة يفتحها لك، أو يرسل لك رابط جديد.';
/** Someone who joined from here before: taken out, or the invite code was changed. */
const LINK_CHANGED = 'هذا الرابط ما عاد يشتغل. لو تبي ترجع للرحلة، اطلب رابط جديد من منظّمها.';
const NOT_IN_TRIP = 'ما عاد اسمك في الرحلة. تقدر تضيفه من جديد.';
const ERRORS = {
  offline: OFFLINE,
  too_many_tries: TOO_MANY,
  invalid_name: 'اكتب اسمك الأول بس، بدون روابط أو أرقام.',
  reserved_name: 'هذا الاسم محجوز، اكتب اسم ثاني.',
  trip_full: 'اكتمل عدد اللي انضموا من المتصفح. كلّم منظّم الرحلة.',
  voting_closed: 'تحدد موعد الرحلة وانقفل التصويت. حدّث الصفحة وتشوفه.',
  invalid_date: 'هذا اليوم ما ينفع. اختر يوم ثاني.',
  too_many_dates: 'وصلت لأكثر عدد أيام تقدر تختاره.',
};

let trip;
/** Who joined from this browser: { name, dates, share, currency }. Null for a visitor. */
let me = null;
/** Votes of everyone, this person included, by day. */
let votes = new Map();
let month;

// ── What this browser remembers: the person and the secret that proves it ──
const storageKey = 'trip:' + code;
/** Set once nobody saved here turned out to be on this code's trip. */
const strangerKey = 'stranger:' + code;
let kept = null;
try {
  kept = JSON.parse(localStorage.getItem(storageKey));
} catch {
  // Storage is off in this browser: the person lasts until the page is closed.
}
function keep(person) {
  kept = person;
  try {
    if (person) localStorage.setItem(storageKey, JSON.stringify(person));
    else localStorage.removeItem(storageKey);
  } catch {
    // Same as above.
  }
}
const proof = (person = kept) => ({ _code: code, _person_id: person.id, _secret: person.secret });

/** Who joined from this browser with other codes: [storage key, person] pairs. */
function keptElsewhere() {
  try {
    if (localStorage.getItem(strangerKey)) return [];
    return Object.keys(localStorage)
      .filter((key) => key.startsWith('trip:') && key !== storageKey)
      .map((key) => [key, JSON.parse(localStorage.getItem(key))])
      .filter(([, person]) => person?.id && person.secret);
  } catch {
    return [];
  }
}

/** The trip got a new code: finds who joined it from here with the old one.
 * The database answers only for someone who is on this code's trip, and counts
 * the misses, so it is asked about a few and only once for each code. */
async function findMe() {
  const saved = keptElsewhere();
  let sure = true;
  for (const [key, person] of saved.slice(0, 2)) {
    const { data, error } = await call('web_me', proof(person));
    if (error === 'offline') return { data: null, error };
    if (error === 'too_many_tries') return { data: null, error: null };
    if (error) sure = false;
    if (!data) continue;
    keep(person);
    try {
      localStorage.removeItem(key);
    } catch {
      // It stays under the old code too, which opens nothing any more.
    }
    return { data, error: null };
  }
  try {
    if (saved.length && sure) localStorage.setItem(strangerKey, '1');
  } catch {
    // Asked again next time.
  }
  return { data: null, error: null };
}

function showError(id, text) {
  $(id).textContent = text ?? '';
  $(id).hidden = !text;
}
const messageFor = (error) => ERRORS[error] ?? 'ما ضبطت. حاول مرة ثانية.';

function showState(text, canRetry) {
  $('state-text').textContent = text;
  $('retry').hidden = !canRetry;
  $('state').hidden = false;
}

// ── The schedule, in the app's order (src/lib/itineraryTime.ts) ────────────
const SLOTS = {
  breakfast: ['فطور', 8 * 60],
  morning: ['الصباح', 9 * 60],
  lunch: ['غداء', 13 * 60],
  afternoon: ['الظهر', 14 * 60],
  dinner: ['عشاء', 20 * 60],
  evening: ['المساء', 20 * 60 + 1],
};

function minutesOf(time) {
  const match = (time || '').match(/^(\d{1,2}):(\d{2})\s*(ص|م)?/);
  if (!match) return null;
  return ((Number(match[1]) % (match[3] ? 12 : 24)) + (match[3] === 'م' ? 12 : 0)) * 60 + Number(match[2]);
}

function showSchedule() {
  const days = new Map();
  for (const item of trip.schedule) {
    // An item left on a day the trip no longer has counts as without a day.
    const outside = dayOf(trip.start_date) && dayOf(trip.end_date) && (item.date < trip.start_date || item.date > trip.end_date);
    // A trip without dates counts its days instead: «اليوم 1»، «اليوم 2».
    const numbered = !item.date && /\d/.test(item.day ?? '') ? item.day : '';
    const day = item.date && !outside ? item.date : numbered;
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  const rank = (day) => (!day ? 2 : dayOf(day) ? 0 : 1);
  const at = (item) => minutesOf(item.time) ?? SLOTS[item.slot]?.[1] ?? Infinity;
  const blocks = [...days]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true }))
    .flatMap(([day, items]) => [
      el('h3', '', dayOf(day) ? formatDay(dayOf(day), { weekday: 'long', month: 'long' }) : day || 'بدون يوم محدد'),
      ...items
        .sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)))
        .map((item) => {
          const title = el('div', '', isolated(item.title));
          if (item.place && item.place !== item.title) title.append(el('small', '', isolated(item.place)));
          return el('div', 'item', el('time', '', minutesOf(item.time) === null ? SLOTS[item.slot]?.[0] ?? '' : item.time), title);
        }),
    ]);
  $('items').replaceChildren(...(blocks.length ? blocks : [el('p', '', 'الجدول فاضي للحين.')]));
}

// ── The vote on dates: a month at a time, as in the app ────────────────────
const isoOf = (date) => date.toISOString().slice(0, 10);
/** Today where this person is, as midnight UTC like every other day here. */
const today = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};
const monthStart = (date, move = 0) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + move, 1));

function showVote() {
  const votedCount = (iso) => votes.get(iso) ?? 0;
  $('vote-hint').textContent = me
    ? 'اضغط الأيام اللي تناسبك. الرقم تحت اليوم هو عدد اللي اختاروه.'
    : 'الرقم تحت اليوم هو عدد اللي اختاروه. تبي تصوّت؟ اكتب اسمك فوق واضغط «أنا معكم».';
  $('month').textContent = month.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  $('before').disabled = month <= monthStart(today());
  // The database takes days up to two years ahead.
  $('after').disabled = month >= monthStart(today(), 23);

  const cells = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'].map((name) => el('span', '', name));
  for (let blank = 0; blank < month.getUTCDay(); blank++) cells.push(el('i', ''));
  for (let date = month; date.getUTCMonth() === month.getUTCMonth(); date = new Date(+date + 86400000)) {
    const iso = isoOf(date);
    const count = votedCount(iso);
    const isPast = date < today();
    const button = el('button', `day${isPast ? ' past' : count ? ' voted' : ''}`, String(date.getUTCDate()));
    button.type = 'button';
    button.dataset.date = iso;
    button.disabled = isPast || !me;
    button.setAttribute('aria-pressed', String(!isPast && Boolean(me?.dates.includes(iso))));
    button.setAttribute(
      'aria-label',
      formatDay(date, { weekday: 'long', month: 'long' }) + (count && !isPast ? `، ${countOf(count, 'صوت واحد', 'صوتين', 'أصوات', 'صوت')}` : '')
    );
    if (count && !isPast) button.append(el('small', '', String(count)));
    cells.push(button);
  }
  $('days').replaceChildren(...cells);
}

/** Puts this person's vote for a day on or off, on this page only. */
function setMyVote(iso, on) {
  if (me.dates.includes(iso) === on) return;
  me.dates = on ? [...me.dates, iso] : me.dates.filter((date) => date !== iso);
  votes.set(iso, Math.max(0, (votes.get(iso) ?? 0) + (on ? 1 : -1)));
}

/** Days being saved, so a double tap doesn't send two answers. */
const saving = new Set();

async function vote(iso) {
  if (!me || saving.has(iso)) return;
  const on = !me.dates.includes(iso);
  saving.add(iso);
  showError('vote-error');
  setMyVote(iso, on);
  redrawVote(iso);
  const { data, error } = await call('web_vote', { ...proof(), _date: iso, _on: on });
  saving.delete(iso);
  if (!me) return;
  if (!error && data) return;
  setMyVote(iso, !on);
  if (error) showError('vote-error', messageFor(error));
  else forgetMe(NOT_IN_TRIP);
  redrawVote(iso);
}

/** Redrawing replaces the buttons, so the keyboard goes back to the same day. */
function redrawVote(iso) {
  showVote();
  $('days').querySelector(`[data-date="${iso}"]`)?.focus({ preventScroll: true });
}

function moveMonth(move) {
  month = monthStart(month, move);
  showVote();
}

// ── The person ─────────────────────────────────────────────────────────────
function amountText(amount, currency) {
  const digits = { minimumFractionDigits: 0, maximumFractionDigits: 2 };
  try {
    return new Intl.NumberFormat('ar-SA-u-nu-latn', { style: 'currency', currency, currencyDisplay: 'name', ...digits }).format(amount);
  } catch {
    // No currency on the trip, or one the browser doesn't know.
    return new Intl.NumberFormat('ar-SA-u-nu-latn', digits).format(amount);
  }
}

function showMe() {
  $('join').hidden = Boolean(me);
  $('me').hidden = !me;
  $('leave').hidden = false;
  $('leave-sure').hidden = true;
  showError('me-error');
  if (me) $('my-name').textContent = me.name;
  $('share').hidden = me?.share == null;
  if (me?.share != null) $('share-amount').textContent = amountText(me.share, me.currency);
  const canVote = trip.dates_mode !== 'exact';
  $('vote').hidden = !canVote;
  if (canVote) showVote();

  const tabs = [['schedule', 'الجدول'], ['vote', 'التصويت'], ['share', 'حصتي']].filter(([id]) => !$(id).hidden);
  $('tabs').hidden = tabs.length < 2;
  $('tabs').replaceChildren(
    ...tabs.map(([id, label]) => {
      const button = el('button', '', label);
      button.type = 'button';
      button.onclick = () => $(id).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return button;
    })
  );
}

/** They left, or an organizer took them out: their votes go with them. */
function forgetMe(message) {
  for (const iso of [...me.dates]) setMyVote(iso, false);
  me = null;
  keep(null);
  showMe();
  showError('join-error', message);
}

$('join').querySelector('form').onsubmit = async (event) => {
  event.preventDefault();
  const name = $('name').value.trim();
  showError('join-error');
  if (!name) {
    showError('join-error', 'اكتب اسمك الأول.');
    $('name').focus();
    return;
  }
  const button = $('join').querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  const { data, error } = await call('web_join', { _code: code, _name: name });
  button.disabled = false;
  if (error) return showError('join-error', messageFor(error));
  // No row: the page was closed, or the code changed, since it was opened.
  if (!data?.[0]) return showError('join-error', CLOSED);
  keep({ id: data[0].person_id, secret: data[0].secret });
  me = { name, dates: [], share: null, currency: trip.currency };
  showMe();
  $('me').scrollIntoView({ block: 'nearest' });
};

$('leave').onclick = () => {
  $('leave').hidden = true;
  $('leave-sure').hidden = false;
  $('leave-no').focus();
};
$('leave-no').onclick = () => {
  $('leave').hidden = false;
  $('leave-sure').hidden = true;
  $('leave').focus();
};
$('leave-yes').onclick = async () => {
  $('leave-yes').disabled = true;
  showError('me-error');
  // False means the person is already gone, which is what they asked for.
  const { error } = await call('web_leave', proof());
  $('leave-yes').disabled = false;
  if (error) showError('me-error', messageFor(error));
  else forgetMe();
};
$('before').onclick = () => moveMonth(-1);
$('after').onclick = () => moveMonth(1);
$('days').onclick = (event) => {
  const day = event.target.closest('button');
  if (day) vote(day.dataset.date);
};

// ── Opening ────────────────────────────────────────────────────────────────
function showTrip() {
  $('title').replaceChildren(isolated(trip.title || trip.destination || 'رحلة'));
  document.title = `${trip.title || trip.destination || 'رحلة'} | يلا نسافر`;
  const dates = tripDates(trip.start_date, trip.end_date);
  const length = trip.days ? `مدة الرحلة ${countOf(trip.days, 'يوم واحد', 'يومين', 'أيام', 'يوم')}` : '';
  const when = trip.dates_mode === 'exact' ? dates : ['ما تحدد الموعد للحين', length].filter(Boolean).join(' · ');
  const place = trip.destination && trip.destination !== trip.title ? isolated(trip.destination) : null;
  $('when').replaceChildren(...[place, place && when ? ' · ' : null, when].filter(Boolean));
  $('when').hidden = !place && !when;
  const members = trip.members ?? [];
  $('members').replaceChildren(...members.map((name) => el('li', '', isolated(name))));
  $('members').hidden = members.length === 0;
  if (/^https:\/\//.test(trip.cover_image_url || '')) {
    $('photo').onload = () => ($('photo').hidden = false);
    $('photo').src = trip.cover_image_url;
  }
  votes = new Map(trip.date_votes.map((day) => [day.date, day.votes]));
  const first = trip.date_votes.map((day) => day.date).sort()[0];
  month = monthStart(first && dayOf(first) > today() ? dayOf(first) : today());
  showSchedule();
  $('schedule').hidden = false;
}

async function open() {
  $('retry').hidden = true;
  if (!INVITE_CODE.test(code)) return showState('الرابط ناقص. اطلب من منظّم الرحلة يرسله لك مرة ثانية.');
  if (!isAndroid) {
    $('app').href = './#j=' + code;
    $('app').hidden = false;
  }
  showState('لحظة، نجيب لك الرحلة...');
  const [{ data, error }, known] = await Promise.all([
    call('web_trip', { _code: code }),
    kept ? call('web_me', proof()) : { data: null, error: null },
  ]);
  if (error === 'too_many_tries') return showState(TOO_MANY);
  if (error === 'offline' || known.error === 'offline') return showState(OFFLINE, true);
  if (error || !data) return showState(kept ? LINK_CHANGED : CLOSED);
  const mine = kept ? known : await findMe();
  if (mine.error === 'offline') return showState(OFFLINE, true);
  // Not showing the join form: it would add the same person a second time.
  if (mine.error) return showState('ما قدرنا نفتح الرحلة. حاول مرة ثانية.', true);
  trip = data;
  me = mine.data;
  $('state').hidden = true;
  showTrip();
  const wasTakenOut = kept && !me;
  if (wasTakenOut) keep(null);
  showMe();
  if (wasTakenOut) showError('join-error', NOT_IN_TRIP);
}

$('retry').onclick = open;
// A second link tapped while this page is open only changes the hash.
addEventListener('hashchange', () => location.reload());
open();
