# STRIKE 3D

First-person and third-person shooter that runs in the browser, on a computer or a phone.
Built on [Ravok](https://github.com/mshaheerz/ravok) by mshaheerz (code: Apache 2.0, models: CC BY 4.0),
with **an Arabic interface**, **a new Beirut map**, and the same full game underneath.

- **Play (GitHub Pages):** https://samskatim-dev.github.io/strike-3d/
- **Smoke report:** `smoke_report.json` · screenshots in `tests_shots/`
- **Map previews:** `public/assets/maps/previews/`

## What is in it

- First and third person at any time (V). Foot IK, ragdolls, sliding, crouching, prone, leaning, ledge climbing.
- Guns: AK-47, VX-9, sniper rifle with 2x–8x scopes, rocket launcher, pistol, knife, grenades and smoke.
- Bots that take cover, peek, flank and warn each other; Team deathmatch (you vs a squad, rounds), Free roam,
  Battleground with a shrinking safe zone, and Training with targets and a race track.
- Vehicles: cars, trucks and a tank. Weather and time of day, bounced light, cloth and ropes.
- Maps: Shooting Range, Suburban Street, Industrial Yard, Team deathmatch 1, Pine Valley, Scrap Yard,
  Training Ground, and **Beirut** (new: 64 m walled city block with four corner houses, a paved square,
  containers, sandbags, balconies and washing lines).
- **Arabic interface**: follows the phone's language, or `?lang=ar` / `?lang=en`; switch in Settings → Game → Language.
  Menus, settings, HUD, touch buttons and map names are translated (`src/i18n.ts`).

## Controls

WASD move · Shift sprint · C crouch/slide · Z prone · Space jump/climb · LMB fire · RMB aim/scope · R reload ·
G grenade · X smoke · 1/2 main guns · 3/4 pistol/knife · B bag · F pick up/drive · V view · T torch · Tab map · Esc pause.
On a phone: left stick, drag right side to look, round buttons on the right (arrange them in Settings → Controls).

## Links into the game

`/?map=beirut&tdm=6` starts Team deathmatch against 6 bots on Beirut at once.
`&weather=night|sunset|rain|fog|clouds|random` picks the weather. `?lang=ar` forces Arabic.

## Development

```
npm install
npm run dev            # local dev server
npm run beirut         # rebuild the Beirut layout from scripts/generate-beirut.cjs
npm run build:game-sites   # static build in dist-game-sites/ (no studio, no online server)
npm run smoke          # headless-Chrome smoke test on a served build (BASE_URL)
npm start              # optional: serve the full build with the online rooms server
```

CI (`.github/workflows/deploy.yml`) installs, builds, runs the smoke test (Arabic menu, Team deathmatch on
Beirut, movement, firing, English menu, phone layout), commits screenshots and the Beirut preview, and deploys
to GitHub Pages.

## Credits and license

Based on [Ravok](https://github.com/mshaheerz/ravok) by mshaheerz — code under Apache License 2.0 (see `LICENSE`
and `NOTICE`), models under CC BY 4.0, other files by their own licenses. All of it is listed in `CREDITS.md`.
