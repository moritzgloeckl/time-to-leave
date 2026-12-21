# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org).

## [Unreleased]

### Fixed

- On the platform, the app now waits for *Sie fährt jetzt ab* instead of ending the wait 45 s after the vehicle drops out of the live feed. Late trams are removed from the feed at their forecast time while still standing there. Without a tap, the wait ends 10 min after the last forecast. The card shows how late the vehicle is.
- Tapping *Ich gehe jetzt los* while a reminder is set no longer leads to a *Jetzt losgehen* alert (full screen or push) for that departure. Warnings that the vehicle got earlier still come while you walk. Leaving for a different departure cancels the reminder.
- After a walk, the result card no longer claims the reserve "wird angepasst" when nothing changed. It now shows the new reserve (and the old one) if it moved, says it stayed the same otherwise, or that the line is still on the default reserve.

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
