# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org).

## [Unreleased]

### Changed

- Forgiving check-in: every platform tap (*Sie fährt jetzt ab*, *Schon weg*) can be undone from the result card, and a mistaken *Ich bin am Bahnsteig* can be taken back with *Noch nicht da*. Double taps on a button that just replaced another are ignored.
- Walking times ignore walks that don't fit the others (a tap forgotten until later, or one made at the door), and a walk is only measured when *Ich bin am Bahnsteig* was actually tapped before the vehicle left.
- While walking, tracking no longer ends when the live feed drops the departure; it keeps going for 3 minutes past the forecast.

### Fixed

- On the platform, tracking no longer ends by itself as soon as the live feed drops the departure – trams often still board then. The card now waits for *Sie fährt jetzt ab* (shows how long it's been gone by forecast) and only gives up after 10 minutes. A missing or very late tap (more than 3 min off the forecast) counts the wait up to the forecast and is marked as unconfirmed, so it never shows up as a long wait or a delay.

## [1.0.0] - 2026-12-06

First public release.

### Added

- Leave-time engine: `leave = departure − walk − buffer − early-departure reserve`, with a live countdown per line (*Losgehen in* → *Jetzt losgehen* → *Laufen!*).
- Start points with one card per line; lines from one stop to the same destination can be merged into one card, and the start point can be picked automatically by location.
- Buses and trams you can still make at a brisk walk are shown instead of hidden, next to the next relaxed departure.
- Early-departure reserve learned per line and stop from forecast drift and platform confirmations (*Sie fährt jetzt ab* / *Schon weg*), with defaults tuned from a rush-hour feed study.
- Walking times calibrated from real walks; Settings shows real waiting times on the platform.
- Server reminders (heads-up, leave now, watch while walking) that re-check live data before each notification; Upstash QStash support for Vercel. Reminders are only sent to the browsers' push services.
- Station-first setup with nearby stations and live direction hints.
- Offline-capable PWA for iPhone with launch screens, backup and restore, and the in-app guide *So funktioniert's*.
- Vienna look: red accent, German UI, tram-and-clock app icon.
- Settings → *Über die App*: version number, data credits with license links, and the open-source licenses of the libraries and fonts the app ships.
- MIT license.

[Unreleased]: https://github.com/moritzgloeckl/time-to-leave/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/moritzgloeckl/time-to-leave/releases/tag/v1.0.0
