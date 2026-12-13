# Time to Leave

**Know the exact moment to leave so you're on the platform 1–2 minutes before your U-Bahn, tram or bus in Vienna – not 5.**

<p align="center">
  <img src="docs/screenshots/home-light.png" width="200" alt="Start point with one card per line, each showing when to leave">
  <img src="docs/screenshots/countdown-dark.png" width="200" alt="Big leave countdown for tram 18 with a timeline of walking and waiting time, in dark mode">
  <img src="docs/screenshots/hurry-dark.png" width="200" alt="'Laufen!' for a departure you only catch at a brisk walk, next to the next relaxed one">
  <img src="docs/screenshots/station.png" width="200" alt="Picking lines and directions at Schwedenplatz with live next-departure hints">
</p>

Time to Leave is a mobile-first web app (PWA) built on the open real-time data of Wiener Linien. It answers one question – *when do I have to walk out the door?* – from live departures, your walking time and a safety margin it learns from the feed and from you. The app's interface is in German.

## Features

- **One countdown per line.** A start point (*Zuhause*, *Arbeit*, …) holds the lines you take from there. Each line card shows when to leave for its next departure. Tap one for the big countdown – *Losgehen in 4:12* – with a timeline of time left, walk and wait on the platform.
- **Traffic-light colours.** Grey: plenty of time. Yellow: get ready. Green: go now. Red: *Laufen!* – departures you can still catch at a brisk walk stay visible, always next to the next relaxed one.
- **A reserve for vehicles that leave early.** Plans include your buffer on the platform (default 1 min) plus a reserve per vehicle type: none for the U-Bahn with live data, 45 s for trams and buses, 2 min for departures without live data. The defaults come from a recorded [feed study](scripts/feed-study).
- **Learns per line and stop.** While the app is open it records how forecasts drift in the last minutes. On the platform, *Sie fährt jetzt ab* / *Schon weg* records when a vehicle really left – the only way to catch trains that leave before their final forecast – and counts three times. Plans use the 10th percentile, so you're in time for nine out of ten departures.
- **Walking time from real walks.** *Ich gehe jetzt los* and *Ich bin am Bahnsteig* measure your real walk. After three walks the app suggests a better walking time, and Settings shows your real waiting times on the platform.
- **Reminders that check again before notifying.** A heads-up, then *Jetzt losgehen*, then a warning while you walk if the vehicle suddenly comes earlier. With push configured, the server re-reads live data before every notification, also when the phone is locked.
- **Lines to the same place on one card.** Several lines from one stop to the same destination (e.g. three buses to Westbahnhof) can be merged into one card that counts down to whichever comes next.
- **Station-first setup.** Search for a station or list the ones near you, then pick lines and directions with live "next in 3 min" hints. Set up at home, and the walking time is estimated from your location.
- **Feels like an app.** Add it to the home screen: it opens instantly, also without signal (showing the last known departures), can pick the nearest start point by location, and backs up and restores everything as a file. Start points can be shared via link.
- **Your data stays on your phone.** Start points, settings and everything the app learns are stored on the device. The server only fetches departures for the stops you use, and a reminder carries your push subscription only until it has fired. There is no account and no database.

## Getting started

Requires Node.js 22 or newer. No API key is needed – the Wiener Linien real-time feed is open data.

```bash
git clone https://github.com/moritzgloeckl/time-to-leave.git
cd time-to-leave
npm install
npm run dev        # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests (timing engine, learning, parsing, reminders, start points) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm run build && npm start` | Production build and server |

## Notifications on a locked phone

Without any configuration the app works fully while it is open (chime, vibration, full-screen alert, screen kept on). For notifications while the phone is locked:

1. Run `node scripts/generate-vapid.mjs` and set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
2. Choose how reminders are woken up:
   - **Long-running server** (`npm start`, Docker, a VPS): nothing else to do. Reminders run in-process.
   - **Vercel or other serverless hosting:** create a free [Upstash QStash](https://console.upstash.com/qstash) project and set `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY`. QStash calls `/api/reminders/fire` at the right moment, and requests are signature-verified.

All variables are listed in [`.env.example`](.env.example). On iPhone, push only works after **Share → Add to Home Screen** and opening the app from there.

## Deploying

The app is a standard Next.js project. On Vercel it deploys as is; `vercel.json` runs the functions in Frankfurt (`fra1`), close to the Wiener Linien servers. Anywhere else, `npm run build && npm start` is enough. Set the variables above if you want notifications on a locked phone.

## How it works

| Piece | Where |
| --- | --- |
| Leave-time calculation: `leave = departure − walk − buffer − early-departure reserve` | `src/lib/timing.ts` |
| Learning forecast accuracy per line and stop | `src/lib/learning.ts` |
| Wiener Linien monitor client with a shared 10 s cache | `src/lib/server/monitor.ts` |
| Station and line network from the open-data CSVs (cached 12 h, compact wire format) | `src/lib/server/network.ts` |
| Server reminders: heads-up → leave → watch while walking | `src/lib/server/reminders.ts`, `scheduler.ts` |
| Start points, settings and learned data on the device | `src/lib/client/store.ts` |
| Offline app shell and notifications | `public/service-worker.js` |
| UI | `src/app`, `src/components` |

`scripts/feed-study` records the live feed and replays it to check how long you would really wait on the platform.

## Versioning

Releases follow [Semantic Versioning](https://semver.org). The version lives in `package.json` and is shown in Settings → *Über die App*. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

To cut a release, add its entry to `CHANGELOG.md`, then:

```bash
npm version minor -m "Release v%s"   # or patch / major: bumps package.json, commits, tags vX.Y.Z
git push --follow-tags
```

## Data

Real-time and network data: [Wiener Linien open data](https://www.wienerlinien.at/open-data), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app processes it – it filters departures, combines lines and turns them into leave times – and credits it on the home screen and in Settings. No API key is needed. Wiener Linien's API documentation: [wienerlinien-echtzeitdaten-dokumentation.pdf](https://www.wienerlinien.at/ogd_realtime/doku/ogd/wienerlinien-echtzeitdaten-dokumentation.pdf).

U-Bahn access times in `src/data/access-times.json` (entrance to platform, built by [`scripts/access-times`](scripts/access-times)) are derived from © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors and licensed under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

This is an independent project and is not affiliated with or endorsed by Wiener Linien.

## License

[MIT](LICENSE) © Moritz Glöckl

The libraries and fonts the app ships keep their own licenses. `npm run build` writes them to `public/third-party-notices.txt`, linked in Settings → *Über die App* → *Open-Source-Lizenzen*.
