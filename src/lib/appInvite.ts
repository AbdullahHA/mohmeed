import { logEvent } from './analytics';
import { sendMessage } from './sendMessage';
import { profileLink, STORE_URL } from './shareLinks';

// The link opens the sender's profile on a phone that has the app, and offers
// the App Store on one that doesn't.
const message = (username: string) =>
  `حمّل يلا نسافر وخلّنا نرتب سفراتنا فيه، الجدول والميزانية والقروب بمكان واحد.\n\nأضفني: @${username}\n${profileLink(username)}\n\nالتطبيق: ${STORE_URL}`;

/** Calls friends to the app, whether or not they have an account. */
export async function sendAppInvite(username: string, from: 'profile' | 'friends'): Promise<void> {
  logEvent('app_invite', { from });
  await sendMessage(message(username));
}
