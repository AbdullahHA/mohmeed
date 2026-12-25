import { useEffect, useReducer } from 'react';
import { chatBox } from '../lib/chatOutbox';
import type { ChatRef } from '../lib/chats';

/** What was typed in a chat and what is still being sent, kept up to date on screen. */
export function useChatBox(chat: ChatRef) {
  const box = chatBox(chat);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    box.listeners.add(redraw);
    redraw();
    return () => {
      box.listeners.delete(redraw);
    };
  }, [box]);
  return box;
}
