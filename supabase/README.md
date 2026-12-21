# PropView Supabase

## Hosted deployment

1. For a fresh project apply the SQL files in `supabase/migrations` in timestamp order. Confirm the Data API is enabled for the public schema and the listing-media bucket is private. Keep `propview_private` outside the exposed schemas.
2. In Authentication → URL Configuration set the site URL to the deployment origin, including the trailing slash. Allow the exact production redirects `https://propview-gta.vercel.app/?workspace=1` and `https://propview-gta.vercel.app/?workspace=recover`. Adjust these if the domain changes. Keep email confirmation on. Users should open email links in the browser that started the flow for PKCE verification. Configure custom SMTP before sending email to external customers.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel production and rebuild. Only browser-safe publishable keys belong here. Keep preview projects isolated. Without both variables the existing demo remains available.
4. For Google sign-in create a Web application client in the PropView Google Cloud project with an external audience. The origin is `https://propview-gta.vercel.app` and the authorized redirect is `https://slraxkxewefxkpurnlca.supabase.co/auth/v1/callback` for production. Store the client ID and secret only in Supabase Auth → Providers → Google. Verify the provider before setting `VITE_GOOGLE_AUTH_ENABLED=true` and rebuilding. The Google Maps browser key is unrelated.
5. Verify registration, email confirmation, password recovery, a private draft, publication, revocation and deletion with a test account and separate signed-out browser. Use a staging database for automated writes.

## Free setup

Set `VITE_GOOGLE_AUTH_ENABLED=true` and `VITE_TEAM_EMAIL_ONLY=true` for Google registration with a separate team email form. The latter flag controls presentation only. Supabase's default mailer restricts delivery to project team members. Keep email confirmation enabled. Never use this UI flag to authorize access to data.

Google's [Testing exception](https://support.google.com/cloud/answer/15549945) allows external users to sign in without a tester list when requesting only basic identity scopes. Do not add other scopes. For formal production publishing, complete Google's [homepage, privacy, terms and domain requirements](https://developers.google.com/identity/protocols/oauth2/policies). Once custom SMTP is verified, set `VITE_TEAM_EMAIL_ONLY=false` and rebuild to expose public email registration.

## Transactional email

Verify the dedicated sending subdomain in Resend and use the DNS records it supplies. Leave inbound mail and the root domain's records unchanged. Use a sending-only key scoped to the verified domain. In Supabase Authentication → Emails → SMTP Settings use `smtp.resend.com`, port `465`, username `resend` and the key as the SMTP password. Use a sender on the verified subdomain with display name PropView GTA. Keep link tracking off so confirmation and recovery URLs arrive intact. Never put the SMTP password or Google client secret in a Vite variable.

## Local checks

If you ran the original Phase 5 migration from commit `9eb9fc0`, its filename now matches the hosted migration timestamp. Only if your local migration list shows `20261220000100` applied and `20261220222703` missing, run `npx supabase@3.7.0 migration repair --status applied 20261220222703` and `npx supabase@3.7.0 migration repair --status reverted 20261220000100` locally before upgrading. These versions refer to the same SQL.

Use Docker and Node 22.12 or newer. From the repository root run the following commands.

```sh
npm ci
npx supabase@3.7.0 start -x studio,edge-runtime,postgres-meta,realtime,logflare,vector,imgproxy,supavisor
npx supabase@3.7.0 migration up
npm run test:listings
npm test
npm run test:browser
npm run build
```

Install Playwright Chromium if needed with `npx playwright install chromium`. Set `CHROME_PATH` to use another Chrome binary. The listings tests require port 5173 and local Supabase on 54321 with Mailpit on 54324. They use generated local test accounts and block external browser requests. The other tests use a tile fixture and do not require Docker. Restart the local stack after changing the auth configuration. Confirmation and recovery emails stay in Mailpit. The browser suite checks the Google authorization request and simulates a cancellation. Real Google consent and Resend delivery need separate hosted checks.

For interactive local testing run `npm run dev:listings` and visit http://127.0.0.1:5173/?workspace=1. This uses only the local publishable key and disables paid maps. Stop the server before rerunning the browser suite. Stop the isolated stack with `npx supabase@3.7.0 stop`.

## Access model

The listing imports migration allows 65 media references (60 home photos, four plans and a video in the editor). An optional normalized MLS number is private to the owner and excluded from both public projections. Each owner can have one active draft or published listing per MLS number. Archive an existing record before reusing its number. Restoring also checks uniqueness.

The residential migration keeps existing rows as condos and preserves private storage paths. For new uploads, `media_sections` pairs each filename with a room or level. Legacy rows fall back to filename prefixes. Both public lookups require a published UUID. `get_branded_listing` includes the optional public agent fields, while `get_published_listing` omits them. Both omit the owner's ID. Unbranded mode is a presentation choice, not an access control.

RLS restricts listing rows to the owner. The only public lookup returns the selected fields of a single published UUID. It deliberately omits the owner's ID. Storage policies permit private uploads to the owner's draft and signing only referenced published files for visitors. File names are generated UUIDs. Uploads are staged before a revision-checked update, so a stale browser cannot overwrite a newer edit. Deletion clears references and removes the folder's contents before removing the row. Interrupted uploads may leave unused private files until the listing is deleted.
