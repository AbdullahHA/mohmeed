#!/usr/bin/env node
// How a chat's list changes when its newest page is fetched again.
// Usage: node scripts/test-chat-messages.mjs   (Node 22.18 or newer)
import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeLatest, mergeMessages, missingFrom } from '../src/lib/chatMessages.ts';

const SIZE = 3;
const m = (at, id = `m${at}`) => ({ id, at });
const ids = (list) => list.map((x) => x.id).join(' ');
// What the chat does with an answer: `shown` when it asked, `now` when it came.
const refresh = (shown, page, now = shown) => {
  const gone = new Set(missingFrom(shown, page, SIZE));
  return ids(mergeLatest(now, page, SIZE).filter((x) => !gone.has(x.id)));
};

test('nothing changed', () => assert.equal(refresh([m(3), m(2), m(1)], [m(3), m(2), m(1)]), 'm3 m2 m1'));
test('the newest was deleted', () => assert.equal(refresh([m(4), m(3), m(2)], [m(3), m(2), m(1)]), 'm3 m2 m1'));
test('one in the middle was deleted', () => assert.equal(refresh([m(4), m(3), m(2)], [m(4), m(2), m(1)]), 'm4 m2 m1'));
test('all were deleted', () => assert.equal(refresh([m(2), m(1)], []), ''));
test('the oldest of a short chat was deleted', () => assert.equal(refresh([m(2), m(1)], [m(2)]), 'm2'));
test('older pages stay', () => assert.equal(refresh([m(5), m(4), m(3), m(2), m(1)], [m(5), m(4), m(3)]), 'm5 m4 m3 m2 m1'));
test('one that arrived while asking stays', () => assert.equal(refresh([m(2), m(1)], [m(2), m(1)], [m(3), m(2), m(1)]), 'm3 m2 m1'));
test('one that arrived while asking stays when another was deleted', () =>
  assert.equal(refresh([m(2), m(1)], [m(1)], [m(3), m(2), m(1)]), 'm3 m1'));
test('same moment as the end of a full page is not taken for deleted', () =>
  assert.equal(refresh([m(3), m(2), m(1, 'a'), m(1, 'b')], [m(3), m(2), m(1, 'a')]), 'm3 m2 a b'));
test('a whole new page lets the older ones go', () => assert.equal(refresh([m(2), m(1)], [m(9), m(8), m(7)]), 'm9 m8 m7'));
test('no repeats', () => assert.equal(ids(mergeMessages([m(2), m(1)], [m(2), m(3)])), 'm3 m2 m1'));
