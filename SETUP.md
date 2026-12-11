# Setup (5 minutes)

1. Copy everything in this folder into your profile repo `Ahsan-Faraz/Ahsan-Faraz` (it replaces the old README).
2. Push to `main`.
3. Repo → **Settings → Actions → General → Workflow permissions** → pick **Read and write**.
4. Repo → **Actions → Redraw profile → Run workflow**. Done. It runs again every night.

## Show private work too (optional)
Your profile → **Contribution settings** → turn on **Private contributions**.
If numbers still look low, make a classic token with `read:user` scope and save it as repo secret `PROFILE_TOKEN`.

## Change anything
Edit `config.json` only. The README is rebuilt from it.
- `links` with an empty `url` are hidden (fill in X / Upwork when ready).
- `status` is the tilted sticker top right.
- `now` is the "Right now" card. Keep it fresh.

Preview locally with fake data: `npm install` then `npm run demo`

The title font is Unbounded Black (free, SIL Open Font License, in `fonts/`).
