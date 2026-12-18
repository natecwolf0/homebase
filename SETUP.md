# Setup (about 20 minutes)

1. **Supabase** — create project `homebase` (East US). SQL Editor -> New query -> paste all of `supabase/schema.sql` -> Run.
   Then Project Settings -> API Keys: copy the Project URL and the *Publishable* key.
2. **Anthropic Console** — create an API key named `homebase`. Keep auto-reload OFF.
3. **GitHub** — create repo `homebase`, put these files in it (without `node_modules` / `.next`).
4. **Vercel** — Add New Project -> import `homebase`. Before deploying, add the three environment variables from `.env.example`. Deploy.
5. Open the Vercel URL -> Backup -> Load file -> pick your backup JSON.

## Commute + automatic coordinates (Google)

1. Google Cloud: enable **Geocoding API**, **Routes API**, **Maps JavaScript API** (billing must be on).
2. Create two API keys:
   - **Server key** -> restrict to *Geocoding API* + *Routes API*. No website restriction (it's called from Vercel's servers).
   - **Browser key** -> restrict to *Maps JavaScript API*; Website restrictions:
     `https://homebase-kappa-ashen.vercel.app/*` and `http://localhost:3000/*`
3. Vercel -> Settings -> Environment Variables:
   - `GOOGLE_MAPS_SERVER_KEY` = server key
   - `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` = browser key
   Then **Redeploy** (NEXT_PUBLIC_ values are baked in at build time).
4. In the app: Backup -> Commute setup -> 1) Run geocoding check, 2) Score unscored homes,
   review the reference check, then 3) turn on automatic coordinates.
