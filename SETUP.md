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
     `https://homebase-natecwolf0.vercel.app/*`, `https://homebase-kappa-ashen.vercel.app/*` and `http://localhost:3000/*`
     (use whichever address you actually open HOMEBASE at)
3. Vercel -> Settings -> Environment Variables:
   - `GOOGLE_MAPS_SERVER_KEY` = server key
   - `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` = browser key
   Then **Redeploy** (NEXT_PUBLIC_ values are baked in at build time).
4. New properties are geocoded automatically after "Read & fill with AI" and scored
   (exact rooftop matches only; anything else is flagged "Needs check" on the property).
   Unscored homes can be scored from the Commute tab with "Score now".
