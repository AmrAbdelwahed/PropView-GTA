# PropView Supabase

## Hosted deployment

1. For a fresh project apply the SQL files in `supabase/migrations` in timestamp order. Confirm the Data API is enabled for the public schema and the listing-media bucket is private. Keep `propview_private` outside the exposed schemas.
2. In Authentication → URL Configuration set the site URL to the deployment origin, including the trailing slash. Allow the exact production redirects `https://propview-gta.vercel.app/?workspace=1` and `https://propview-gta.vercel.app/?workspace=recover`. Adjust these if the domain changes. Keep email confirmation on. Users should open email links in the browser that started the flow for PKCE verification. Configure custom SMTP before sending email to external customers.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel production and rebuild. Only browser-safe publishable keys belong here. Keep preview projects isolated. Without both variables the existing demo remains available.
4. To enable Google sign-in, configure a Google OAuth client with Supabase's callback URL and save the client credentials exclusively in Supabase Auth. Set `VITE_GOOGLE_AUTH_ENABLED=true` before deploying. The Google Maps browser key is unrelated.
5. Verify registration, email confirmation, password recovery, a private draft, publication, revocation and deletion with a test account and separate signed-out browser. Use a staging database for automated writes.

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

Install Playwright Chromium if needed with `npx playwright install chromium`. Set `CHROME_PATH` to use another Chrome binary. The listings tests require port 5173 and local Supabase on 54321 with Mailpit on 54324. They use generated local test accounts and block external browser requests. The other tests use a tile fixture and do not require Docker. Local email confirmation is disabled for test signup, and recovery links stay in Mailpit.

For interactive local testing run `npm run dev:listings` and visit http://127.0.0.1:5173/?workspace=1. This uses only the local publishable key and disables paid maps. Stop the server before rerunning the browser suite. Stop the isolated stack with `npx supabase@3.7.0 stop`.

## Access model

RLS restricts listing rows to the owner. The only public lookup returns the selected fields of a single published UUID. It deliberately omits the owner's ID. Storage policies permit private uploads to the owner's draft and signing only referenced published files for visitors. File names are generated UUIDs. Uploads are staged before a revision-checked update, so a stale browser cannot overwrite a newer edit. Deletion clears references and removes the folder's contents before removing the row. Interrupted uploads may leave unused private files until the listing is deleted.
