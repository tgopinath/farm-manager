# Farm Manager

One app for running a small goat, cow and chicken farm — on iPhone, Android and the web, from a single Expo (React Native) codebase.

Architecture: see [ARCHITECTURE.md](ARCHITECTURE.md).

- **Livestock** — individual animals or whole flocks, with status (healthy, sick, pregnant, sold, dead), breed, weight and a health log.
- **Breeding and births** — log a mating and get the expected birth date (goat 150 days, cow 283 days) and a reminder the week before. Record the birth and each kid or calf becomes its own animal, linked to its mother and father.
- **Family tree** — sire and dam on every animal, three generations on one screen, the animal's young, and a warning when the parents of a mating are close kin.
- **Milk** — morning and evening litres per animal, the farm's daily total, a 14-day chart, the weekly average and its change against the week before.
- **Money** — income and expenditure by category, bank and cash accounts with live balances.
- **Stock** — feed, medicine, equipment and produce, with days-left estimates from daily use.
- **Maintenance** — one-off and repeating upkeep tasks for sheds, tanks, pumps and vehicles.
- **Cameras** — the phone camera for photos, and farm CCTV over HLS, MJPEG or JPEG snapshots.
- **AI health check** — a photo goes to Claude's vision model, which reports visible signs of illness, likely conditions, what to do, and whether to call a vet. Saved to the animal's health log.
- **Weight and growth** — weigh with a tape (heart girth and body length, Schaeffer's formula) or enter a scale reading. Each animal shows a weight chart with average daily gain and the gain since the last weighing; **Animals → Weight gain** ranks the herd and flags animals that are slowing down or losing weight.
- **Ask about symptoms** — describe what you see in your own words (or tap common signs) and the AI says how urgent it looks, what it could be, what to do today and when to call the vet, in English, Tamil or Hindi. It says on every screen that it is not a vet, and never gives medicine doses. Uses the same server API key as the photo check. Answers can be saved to the animal's health log.
- **Sell an animal** — mark it for sale with an asking price; it shows under **For sale** on the Animals page. The sale card (Tamil, Hindi or English, with a QR code) shares on WhatsApp with a link to a listing page. The listing lives entirely in the link (`/listing#…`), so buyers need no app or account and there is no marketplace server.
- **Tamil and Hindi** — Settings → Language switches the app to தமிழ் or हिन्दी, including the reminder list. Anything not yet translated stays in English.
- **Works offline** — in the full (server) build, records you open are kept on the device. Without signal you can still add and change records; they wait in an outbox and are sent in order when the connection is back, and a strip at the top says how many are waiting. On the web a service worker keeps the app's files so it opens offline too. If two people change the same record, the last change sent wins.
- **Reminders** — vaccinations due, births due, feed running low, account balance under its minimum, maintenance due, sick animals. Shown on the dashboard and scheduled as 8 am phone notifications.

```
app/       Expo app (iOS, Android, web) — expo-router screens in src/app
server/    Node/Express API — records, dashboard summary, AI check
scripts/   stage-appsail.mjs: bundles the API + web build for Zoho Catalyst AppSail
prototype/ case study and screens for the portfolio
```

## Run it locally

```bash
cd server && npm install && npm run dev          # API on http://localhost:4600
node server/seed.mjs                             # optional: sample farm data
cd app && npm install && npx expo start           # press w for web, scan the QR with Expo Go for a phone
```

The phone app finds the API on the computer running Expo automatically (port 4600 on the same Wi-Fi). Change it under **Settings** (gear icon).

### AI health check

Put an Anthropic API key in `server/.env`:

```
ANTHROPIC_API_KEY=sk-ant-...
```

The same key runs **Ask about symptoms** (`POST /api/ask`). The default model is `claude-opus-5` with server-side refusal fallbacks; override with `FARM_AI_MODEL`. Both are screening aids, not a diagnosis, and the app says so on every result.

## Data storage

Without configuration the server keeps data in `server/data/db.json`. For the hosted app, set Zoho Catalyst Data Store credentials so data survives redeploys:

```
FARM_CATALYST_PROJECT_ID=...
FARM_CATALYST_CLIENT_ID=...
FARM_CATALYST_CLIENT_SECRET=...
FARM_CATALYST_REFRESH_TOKEN=...
FARM_CATALYST_ENV=Development
FARM_CATALYST_TABLE=farm_records     # columns: collection varchar(50), rec_id varchar(64), data text
FARM_SESSION_SECRET=long-random-text  # optional; signs sign-in tokens (otherwise made and stored on first start)
ANTHROPIC_API_KEY=...                 # optional; AI health check and Ask about symptoms
```

Collections: animals (with `sireId`, `damId`, `forSale`, `askingPrice`), health, vaccinations, transactions, accounts, inventory, maintenance, cameras, breeding and milk. Every collection lives in the same `farm_records` table, so adding breeding and milk needed no table change, only the updated server. An older server answers 404 for them: the app then shows them empty and says "update the server" instead of failing.

### Team access

Each person has their own sign-in and a role (`server/src/auth.js`):

| Role | Can |
|---|---|
| Owner | Everything, and adds, pauses or removes people (People and roles in Settings) |
| Manager | Everything except the team |
| Worker | Sees everything; adds and updates animals, health, vaccinations, breeding, milk, stock and upkeep. No money, bank accounts or cameras, no deleting |
| Viewer | Sees everything, changes nothing |

The first person to open a new server creates the owner account. A server that used the old shared `FARM_ACCESS_KEY` keeps it until then, and creating the owner asks for it once; after that the key no longer opens anything. Passwords are stored as scrypt hashes; tokens last 30 days and end when the password or role changes.

### Buy and sell marketplace

Animals listed from an animal's Sale card ("Post to the marketplace") go to Firestore on the shared gopinath-apps project, in `fm_listings`. Anyone can browse them in Buy and sell (Animals tab) and call or WhatsApp the seller; the seller (this phone, anonymous Firebase sign-in) marks them sold or removes them. Rules are the fm_ block in `firebase/fm.rules`. It switches on when the app is built with `EXPO_PUBLIC_FIREBASE_CONFIG` (the public web config JSON) and the rules are merged into the live file; Anonymous sign-in must be on. Moderators are uids added by hand to `fm_mods`.

## Deploy (web + API on Catalyst AppSail)

```bash
node scripts/stage-appsail.mjs
npx catalyst deploy --only appsail --project <project id>
```

## Phone apps

```bash
cd app
npx eas-cli@latest build --platform android   # .apk / .aab
npx eas-cli@latest build --platform ios       # needs an Apple developer account
```

## Cameras

Browsers and phone WebViews can't play RTSP. Use the camera or NVR's HLS (`.m3u8`), MJPEG or JPEG snapshot URL, or put a gateway such as go2rtc or MediaMTX in front of RTSP cameras. AI checks on CCTV need a snapshot URL that the server can reach.

## Tests

```bash
cd server && npm test     # reminder and dashboard logic, birth due dates
cd app && npx tsc --noEmit && npm test   # weight, breeding, family tree, milk and listing maths
cd firebase && npm install && npm test   # marketplace rules + the app's market client on the emulators (Java 11+)
cd app && npx expo export --platform web && cd .. && node scripts/e2e-team.mjs   # sign-in and team screens in headless Chrome
```

`server` tests cover team access (`test/team.test.js`) and Ask about symptoms with the AI mocked (`test/ask.test.js`).
