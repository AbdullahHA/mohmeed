// The rules of the reminder an hour before a schedule item, against a stand-in
// for the phone's notifications: node scripts/test-schedule-reminders.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';

process.env.TZ = 'Asia/Riyadh';
const require = createRequire(import.meta.url);
const ts = require('typescript');

let waiting = [];
let nextId = 1;
let permission = 'granted';
const store = new Map();
const phone = {
  setNotificationHandler: () => {},
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getPermissionsAsync: async () => ({ status: permission }),
  requestPermissionsAsync: async () => ({ status: permission }),
  getAllScheduledNotificationsAsync: async () => [...waiting],
  // Like an iPhone: past 64, a new one is dropped without an error.
  scheduleNotificationAsync: async ({ content, trigger }) => {
    const identifier = String(nextId++);
    if (waiting.length < 64) waiting.push({ identifier, content, trigger });
    return identifier;
  },
  cancelScheduledNotificationAsync: async (id) => {
    waiting = waiting.filter((n) => n.identifier !== id);
  },
};
const storage = {
  getItem: async (key) => store.get(key) ?? null,
  setItem: async (key, value) => void store.set(key, value),
  removeItem: async (key) => void store.delete(key),
  getAllKeys: async () => [...store.keys()],
};
const standIns = {
  'expo-notifications': phone,
  '@react-native-async-storage/async-storage': { default: storage },
  'react-native': { Platform: { OS: 'ios' } },
  './notificationSounds': { ensureNotificationChannelsAsync: async () => {} },
  // Its own rules bring the photos of the cities with them.
  './personalDocuments': { nextDocumentReminders: (ready) => ready },
  '../components/SlotPicker': { SLOT_LABELS: { morning: 'الصباح' } },
};
const load = Module._load;
Module._load = (request, ...rest) => (standIns[request] ? { __esModule: true, ...standIns[request] } : load(request, ...rest));
Module._extensions['.ts'] = (module, file) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } })
      .outputText,
    file
  );

const reminders = require('../src/lib/smartReminders.ts');
const { setCurrentAccount } = require('../src/lib/accountData.ts');
const { dateAfter, toIsoDate } = require('../src/lib/tripDates.ts');

const today = toIsoDate(new Date());
const day = (n) => dateAfter(today, n);
const item = (id, itemDate, time, title = id) => ({ id, itemDate, time, title, slot: null, day: '', addedBy: 'someone-else', placeId: null, kind: 'place', done: false });
const trip = (id, itinerary, from = day(1), to = day(5)) => ({ id, startDate: from, endDate: to, destination: 'العلا', itinerary, checklist: [] });
const mine = () =>
  waiting
    .filter((n) => n.content.data.type === 'schedule')
    .sort((a, b) => a.trigger.date - b.trigger.date)
    .map((n) => [n.content.body, n.trigger.date.getTime()]);
const at = (iso, clock) => new Date(`${iso}T${clock}:00+03:00`).getTime();
const others = (count, type = 'offline') => {
  for (let i = 0; i < count; i++) waiting.push({ identifier: `other-${type}-${i}`, content: { data: { type } }, trigger: { date: new Date() } });
};

const tests = {
  'an hour before, by the clock the schedule shows': async () => {
    await reminders.refreshScheduleReminders([trip('t', [item('منطاد الشروق', day(2), '6:00 ص'), item('عشاء', day(1), '8:30 م'), item('سحور', day(3), '12:15 ص')])]);
    assert.deepEqual(mine(), [
      ['عشاء الساعة 8:30 م', at(day(1), '19:30')],
      ['منطاد الشروق الساعة 6:00 ص', at(day(2), '05:00')],
      ['سحور الساعة 12:15 ص', at(day(2), '23:15')],
    ]);
    const { data } = waiting.find((n) => n.content.body.startsWith('سحور')).content;
    assert.deepEqual([data.tripId, data.day], ['t', day(3)]);
  },
  'none without an hour, without a day, or on a day the trip does not have': async () => {
    await reminders.refreshScheduleReminders([
      trip('t', [item('a', day(2), 'الصباح'), item('b', day(2), '—'), item('c', null, '8:00 م'), item('d', day(9), '8:00 م')]),
      trip('undated', [item('e', day(2), '8:00 م')], '—', '—'),
    ]);
    assert.deepEqual(mine(), []);
  },
  'none for a time that passed, or that is less than an hour away': () => {
    const now = at('2027-01-10', '12:00');
    const on = (time) => reminders.nextScheduleReminders([trip('t', [item('x', '2027-01-10', time)], '2027-01-09', '2027-01-12')], now).length;
    assert.deepEqual(['11:00 ص', '12:30 م', '1:00 م', '1:01 م'].map(on), [0, 0, 0, 1]);
  },
  'an edit, new dates and a deletion replace only what changed': async () => {
    const stays = item('stays', day(1), '10:00 ص');
    await reminders.refreshScheduleReminders([trip('t', [stays, item('moves', day(2), '10:00 ص'), item('goes', day(3), '10:00 ص')])]);
    const kept = waiting.find((n) => n.content.body.startsWith('stays')).identifier;
    await reminders.refreshScheduleReminders([trip('t', [stays, item('moves', day(4), '11:00 ص')])]);
    assert.deepEqual(mine(), [['stays الساعة 10:00 ص', at(day(1), '09:00')], ['moves الساعة 11:00 ص', at(day(4), '10:00')]]);
    assert.ok(waiting.some((n) => n.identifier === kept));
  },
  'leaving the trip removes them': async () => {
    await reminders.refreshScheduleReminders([trip('t', [item('a', day(1), '10:00 ص')]), trip('u', [item('b', day(1), '11:00 ص')])]);
    await reminders.refreshScheduleReminders([trip('u', [item('b', day(1), '11:00 ص')])]);
    assert.deepEqual(mine().map(([body]) => body), ['b الساعة 11:00 ص']);
  },
  'signing out removes them, also while they are being set': async () => {
    const trips = [trip('t', [item('a', day(1), '10:00 ص'), item('b', day(1), '11:00 ص')])];
    await reminders.refreshScheduleReminders(trips);
    setCurrentAccount(null);
    await reminders.cancelAllTripReminders();
    assert.deepEqual(mine(), []);
    setCurrentAccount('me');
    const setting = reminders.refreshScheduleReminders(trips);
    await new Promise((resolve) => setImmediate(resolve));
    setCurrentAccount(null);
    await reminders.cancelAllTripReminders();
    await setting;
    assert.deepEqual(mine(), []);
  },
  'the switch and the phone permission turn them off': async () => {
    const trips = [trip('t', [item('a', day(1), '10:00 ص')])];
    await reminders.refreshScheduleReminders(trips);
    await reminders.setReminderEnabled('schedule', false);
    assert.equal(mine().length, 0);
    await reminders.refreshScheduleReminders(trips);
    assert.equal(mine().length, 0);
    assert.equal(await reminders.areScheduleRemindersOn(), false);
    await reminders.setReminderEnabled('schedule', true);
    await reminders.refreshScheduleReminders(trips);
    assert.equal(mine().length, 1);
    permission = 'denied';
    assert.equal(await reminders.areScheduleRemindersOn(), false);
    await reminders.refreshScheduleReminders(trips);
    assert.equal(mine().length, 0);
  },
  'the nearest are kept within what the phone holds': async () => {
    others(40);
    const items = Array.from({ length: 50 }, (_, i) => item(`i${i}`, day(1 + (i % 5)), `${1 + Math.floor(i / 5)}:00 م`));
    await reminders.refreshScheduleReminders([trip('t', items)]);
    assert.equal(waiting.length, 64);
    const nearest = items.map((i) => reminders.nextScheduleReminders([trip('t', [i])])[0].at.getTime()).sort((a, b) => a - b).slice(0, 24);
    assert.deepEqual(mine().map(([, time]) => time), nearest);
  },
  'the other kinds take their place back from the furthest': async () => {
    const items = Array.from({ length: 70 }, (_, i) => item(`i${i}`, day(1 + Math.floor(i / 14)), `9:${String(i % 14).padStart(2, '0')} ص`));
    const full = trip('t', items);
    await reminders.refreshScheduleReminders([full]);
    assert.equal(mine().length, 64);
    const last = mine().at(-1)[1];
    await reminders.scheduleTripReminders(trip('far', [], day(20), day(22)), [{ startsAt: new Date(at(day(20), '10:00')).toISOString() }], null);
    const kinds = waiting.map((n) => n.content.data.type).filter((type) => type !== 'schedule').sort();
    assert.deepEqual(kinds, ['flightCheckin', 'offline', 'quickRate']);
    assert.equal(waiting.length, 64);
    assert.ok(mine().at(-1)[1] < last);
    // Asked again, they fill what is left and the others stay.
    await reminders.refreshScheduleReminders([full, trip('far', [], day(20), day(22))]);
    assert.equal(mine().length, 61);
    assert.deepEqual(waiting.map((n) => n.content.data.type).filter((type) => type !== 'schedule').sort(), kinds);
    await reminders.refreshDocumentReminders([1, 2].map((n) => ({ at: new Date(at(day(30 + n), '10:00')), title: '', body: `${n}` })), []);
    assert.equal(waiting.filter((n) => n.content.data.type === 'documents').length, 2);
    assert.equal(await reminders.remindAboutEvent({ id: 'e', name: '', about: '', startsAt: new Date(at(day(8), '20:00')).toISOString() }), 'set');
    assert.equal(mine().length, 58);
  },
  'prayers are counted as if they were not there': async () => {
    const trips = [trip('t', Array.from({ length: 60 }, (_, i) => item(`i${i}`, day(1 + (i % 5)), `9:${String(i % 60).padStart(2, '0')} ص`)), today, day(5))];
    const mecca = { latitude: 21.4, longitude: 39.8, country: 'السعودية' };
    const prayers = async () => {
      await reminders.scheduleTripReminders(trips[0], [], mecca);
      return waiting.filter((n) => n.content.data.type === 'prayer').length;
    };
    await reminders.setReminderEnabled('prayer', true);
    const before = await prayers();
    assert.ok(before > 10);
    await reminders.refreshScheduleReminders(trips);
    assert.equal(waiting.length, 64);
    assert.equal(await prayers(), before);
  },
  'the trip reminders already set are left alone': async () => {
    const t = trip('t', [item('a', day(12), '10:00 ص')], day(10), day(14));
    await reminders.scheduleTripReminders(t, [], null);
    await reminders.refreshScheduleReminders([t]);
    const before = waiting.map((n) => n.identifier).sort();
    await reminders.refreshTripReminders([t], () => null);
    await reminders.refreshScheduleReminders([t]);
    assert.deepEqual(waiting.map((n) => n.identifier).sort(), before);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  waiting = [];
  store.clear();
  permission = 'granted';
  setCurrentAccount('me');
  try {
    await run();
    console.log('ok  ', name);
  } catch (error) {
    failed++;
    console.log('FAIL', name, '\n', error.message);
  }
}
process.exit(failed ? 1 : 0);
