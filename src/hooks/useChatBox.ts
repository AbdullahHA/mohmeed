import { useEffect, useReducer } from 'react';
import { chatBox, setDraft } from '../lib/chatOutbox';
import type { ChatRef } from '../lib/chats';

/** What was typed in a chat and what is still being sent, kept up to date on screen. */
export function useChatBox(chat: ChatRef, opening?: string) {
  const box = chatBox(chat);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    box.listeners.add(redraw);
    redraw();
    return () => {
      box.listeners.delete(redraw);
    };
  }, [box]);
  // Words brought from another screen, unless something is already written here.
  useEffect(() => {
    if (opening) void box.ready.then(() => box.draft || setDraft(box, opening));
  }, [box, opening]);
  return box;
}
