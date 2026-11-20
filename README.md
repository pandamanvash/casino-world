# Casino (offline Home Screen app)

Static site: launcher (index.html) + Casino World + 4 standalone trainers, with a web app manifest,
icons, self-hosted fonts and a service worker (sw.js) that precaches every file.

Updating a game: copy the changed file in (trainer HTML -> <game>/index.html; keep the PWA head block
and the "Games" button/service-worker snippet at the bottom), then run `python3 build-sw.py` so sw.js
gets a new version, and push. The iPad picks up the update the next time the app opens online.
