import { randomUUID } from 'node:crypto';
import { connect } from '../src/listings/api.js';
import { local } from '../scripts/local-listings.mjs';
export { local };

export function credentials() {
  return { email: 'propview-' + randomUUID() + '@example.com', password: randomUUID() };
}
export async function account() {
  const db = connect(local.url, local.key);
  const { error } = await db.auth.signUp(credentials());
  if (error) throw error;
  return db;
}
