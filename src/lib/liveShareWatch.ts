import { useEffect, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { endedHere } from './liveLocation';
import { supabase } from './supabase';

// Following a live share someone sent. The message bubble and its page can be
// open together, and Supabase gives both the same channel, so they share it here.

export type SharedPosition = { latitude: number; longitude: number; at: number };
type Watched = {
  users: Set<() => void>;
  open: RealtimeChannel | null;
  position: SharedPosition | null;
  heardAt: number;
  joinedAt: number;
  failed: boolean;
};

// A position comes every 10 seconds while the other app is open.
const QUIET_MS = 25000;

const watched = new Map<string, Watched>();
const closing = new Map<string, Promise<unknown>>();
/** Shares the other side said are over. */
const ended = new Set<string>();

export type ShareStatus = 'waiting' | 'live' | 'quiet' | 'ended';

export function shareStatus(now: number, until: number, over: boolean, w: { heardAt: number; joinedAt: number } | undefined): ShareStatus {
  if (over || now >= until) return 'ended';
  if (!w) return 'waiting';
  if (w.heardAt && now - w.heardAt < QUIET_MS) return 'live';
  return w.joinedAt && now - w.joinedAt > QUIET_MS ? 'quiet' : 'waiting';
}

async function connect(name: string, w: Watched) {
  // The same name can't be opened again before it has closed.
  await closing.get(name);
  if (watched.get(name) !== w || w.open) return;
  const tell = () => w.users.forEach((user) => user());
  const channel = supabase.channel(name);
  w.open = channel;
  channel
    .on('broadcast', { event: 'position' }, ({ payload }) => {
      if (ended.has(name)) return;
      w.position = payload as SharedPosition;
      w.heardAt = Date.now();
      w.failed = false;
      tell();
    })
    .on('broadcast', { event: 'ended' }, () => {
      ended.add(name);
      w.position = null;
      tell();
    })
    .subscribe((s) => {
      if (w.open !== channel) return;
      w.failed = s !== 'SUBSCRIBED';
      if (!w.failed) w.joinedAt = Date.now();
      tell();
    });
}

function disconnect(name: string, w: Watched) {
  if (!w.open) return;
  const done = supabase.removeChannel(w.open).catch(() => {});
  w.open = null;
  closing.set(name, done);
  void done.then(() => {
    if (closing.get(name) === done) closing.delete(name);
  });
}

function follow(name: string, user: () => void): () => void {
  let w = watched.get(name);
  if (!w) {
    w = { users: new Set(), open: null, position: null, heardAt: 0, joinedAt: 0, failed: false };
    watched.set(name, w);
    void connect(name, w);
  }
  const mine = w;
  mine.users.add(user);
  return () => {
    mine.users.delete(user);
    if (mine.users.size > 0 || watched.get(name) !== mine) return;
    watched.delete(name);
    disconnect(name, mine);
  };
}

function reconnect(name: string) {
  const w = watched.get(name);
  if (!w) return;
  w.failed = false;
  w.users.forEach((user) => user());
  disconnect(name, w);
  void connect(name, w);
}

/** `on` is false for a message that isn't a live share, or the one this phone is sending. */
export function useShareStatus(name: string, until: number, on = true) {
  const [, redraw] = useState(0);
  const over = ended.has(name) || endedHere(name);
  const status = shareStatus(Date.now(), until, over, watched.get(name));
  const following = on && status !== 'ended';

  useEffect(() => {
    if (!following) return;
    const update = () => redraw((n) => n + 1);
    const leave = follow(name, update);
    const timer = setInterval(update, 5000);
    return () => {
      clearInterval(timer);
      leave();
    };
  }, [name, following]);

  const w = watched.get(name);
  return { status, position: status === 'ended' ? null : w?.position ?? null, failed: !!w?.failed, retry: () => reconnect(name) };
}
