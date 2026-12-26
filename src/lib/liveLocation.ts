import { useSyncExternalStore } from 'react';
import { AppState as DeviceState } from 'react-native';
import * as Location from 'expo-location';
import * as Crypto from 'expo-crypto';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { currentAccount } from './accountData';
import { logEvent } from './analytics';
import { buildShareChannelName, encodeLocationShareMessage } from './locationShare';
import { supabase } from './supabase';

// The one live share this phone can have. It lives outside the screens, so it
// goes on after leaving the page, and everything that ends it goes through
// `stopSharing`. LocationShareBar shows it on every page while it's on.

export type LiveShare = { friendId: string; friendName: string; channel: string; until: number };
type State = { share: LiveShare | null; startingWith: string | null };

const RESEND_MS = 10000;

let state: State = { share: null, startingWith: null };
const listeners = new Set<() => void>();
/** Shares that ended on this phone before their time. */
const ended = new Set<string>();

let owner: string | null = null;
let channel: RealtimeChannel | null = null;
let watch: Location.LocationSubscription | null = null;
let last: { latitude: number; longitude: number } | null = null;
let resend: ReturnType<typeof setInterval> | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;
let covered = false;
// Changes with every start and stop, so a slow start that was given up on knows.
let attempt = 0;

function show(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useLiveLocation = (): State => useSyncExternalStore(subscribe, () => state, () => state);
export const endedHere = (channelName: string) => ended.has(channelName);

/** Nothing is sent while the lock covers the app: the stop button is behind it. */
export function setSharingCovered(next: boolean) {
  covered = next;
}

const inFront = () => !covered && DeviceState.currentState !== 'background' && DeviceState.currentState !== 'inactive';

function sendPosition() {
  const { share } = state;
  if (!share || !channel) return;
  // Timers sleep with the phone, so the time is checked with every position.
  if (Date.now() >= share.until || currentAccount() !== owner) return stopSharing();
  if (!last || !inFront()) return;
  void channel.send({ type: 'broadcast', event: 'position', payload: { ...last, at: Date.now() } });
}

export function stopSharing() {
  attempt += 1;
  watch?.remove();
  watch = null;
  last = null;
  clearInterval(resend);
  clearTimeout(expiry);
  const open = channel;
  channel = null;
  if (state.share && open) {
    ended.add(state.share.channel);
    void open.send({ type: 'broadcast', event: 'ended', payload: { at: Date.now() } });
  }
  if (open) void supabase.removeChannel(open);
  if (state.share || state.startingWith) show({ share: null, startingWith: null });
}

/** Blocking someone, or deleting the message they follow it from. */
export function stopSharingWhen(matches: (share: LiveShare) => boolean) {
  if (state.share && matches(state.share)) stopSharing();
}

/** For leaving the page before it started. */
export function cancelStarting() {
  if (state.startingWith) stopSharing();
}

export async function startSharing(friend: { id: string; name: string }, durationMs: number): Promise<'started' | 'denied' | 'failed' | 'cancelled'> {
  stopSharing();
  const mine = attempt;
  const me = currentAccount();
  const givenUp = () => mine !== attempt || currentAccount() !== me;
  if (!me) return 'failed';
  owner = me;
  show({ share: null, startingWith: friend.id });

  const name = buildShareChannelName();
  const messageId = Crypto.randomUUID();
  let announced = false;
  const giveUp = (result: 'denied' | 'failed' | 'cancelled') => {
    // The message may have reached them already.
    if (announced) {
      ended.add(name);
      void supabase.from('direct_messages').delete().eq('id', messageId).then(() => {});
    }
    // A later start or stop has cleaned up already, and may own these now.
    if (mine === attempt) stopSharing();
    return result;
  };

  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (givenUp()) return giveUp('cancelled');
    if (status !== 'granted') return giveUp('denied');

    const opened = supabase.channel(name);
    channel = opened;
    const joined = await new Promise<boolean>((resolve) => {
      opened.subscribe((s) => {
        if (s === 'SUBSCRIBED') resolve(true);
        else resolve(false);
      });
    });
    if (givenUp()) return giveUp('cancelled');
    if (!joined) return giveUp('failed');

    const started = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, timeInterval: 8000, distanceInterval: 20 },
      ({ coords }) => {
        if (mine !== attempt) return;
        last = { latitude: coords.latitude, longitude: coords.longitude };
        sendPosition();
      }
    );
    if (givenUp()) {
      started.remove();
      return giveUp('cancelled');
    }
    watch = started;

    const until = Date.now() + durationMs;
    announced = true;
    const { error } = await supabase
      .from('direct_messages')
      .insert({ id: messageId, sender_id: me, recipient_id: friend.id, text: encodeLocationShareMessage(name, until) });
    if (error || givenUp()) {
      // In case they opened it in that moment.
      void opened.httpSend('ended', { at: Date.now() }).catch(() => {});
      return giveUp(error ? 'failed' : 'cancelled');
    }

    // Resent when they stand still too, so someone who opens it late doesn't wait for a move.
    resend = setInterval(sendPosition, RESEND_MS);
    expiry = setTimeout(stopSharing, until - Date.now());
    show({ share: { friendId: friend.id, friendName: friend.name, channel: name, until }, startingWith: null });
    sendPosition();
    logEvent('location_share_started', { friendId: friend.id });
    return 'started';
  } catch {
    return giveUp(givenUp() ? 'cancelled' : 'failed');
  }
}
