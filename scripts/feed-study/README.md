# Feed study

Tools for checking how well the leave-time plan works against real Wiener Linien data.

```bash
cd scripts/feed-study
node record.mjs 30                 # poll the default stops every 5 s for 30 min → log.jsonl
node record.mjs 30 4205,4210       # or your own stop ids
python3 backtest.py               # replay: leave when the app says "Go now", measure the wait
```

`backtest.py` assumes you walk exactly your walking time and treats the final forecast
as the departure. Wiener Linien removes vehicles from the feed at their final forecast
time, so trains leaving *before* that can only be caught by the in-app "It's leaving now"
confirmations, not by this replay.

Result from one late evening (Dec 2026, 28 departures, 1 min buffer, default margins):
trams/buses 12/12 within 20 s – 2½ min (median 86 s), U-Bahn 14/16 (median 105 s), none missed.
