import { randomUUID } from 'node:crypto';
import { connect } from '../src/listings/api.js';
import { local } from '../scripts/local-listings.mjs';
export { local };

export function credentials() {
  return { email: 'propview-' + randomUUID() + '@example.com', password: randomUUID() };
}

// Only read messages for this run's unique test address. Never log email links.
export async function emailLink(email, type) {
  const mailbox = 'http://127.0.0.1:54324/api/v1/';
  for (let i = 0; i < 40; i++) {
    const inbox = await (await fetch(mailbox + 'messages')).json();
    for (const mail of inbox.messages.filter((m) => m.To.some((to) => to.Address === email))) {
      const body = await (await fetch(mailbox + 'message/' + mail.ID)).json();
      const href = body.HTML.match(/href="([^"]+verify[^"]+)"/)?.[1].replaceAll('&amp;', '&');
      if (!href) continue;
      const link = new URL(href);
      if (link.origin === local.url && link.searchParams.get('type') === type) return link.href;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw Error('No local ' + type + ' email arrived.');
}

export async function account() {
  const db = connect(local.url, local.key);
  const login = credentials();
  const { data, error } = await db.auth.signUp(login);
  if (error) throw error;
  if (data.session) throw Error('Restart local Supabase with email confirmations enabled.');
  const confirmation = await fetch(await emailLink(login.email, 'signup'), { redirect: 'manual' });
  if (confirmation.status !== 303 && confirmation.status !== 302) throw Error('Local verification failed.');
  const signedIn = await db.auth.signInWithPassword(login);
  if (signedIn.error) throw signedIn.error;
  return db;
}
