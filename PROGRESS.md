# STRIKE 3D — PROGRESS (resume file)

Repo: `samskatim-dev/strike-3d` (fork of `mshaheerz/ravok`, Apache-2.0 code / CC-BY-4.0 models).
Live: https://samskatim-dev.github.io/strike-3d/
The older hand-written project is now `samskatim-dev/strike-3d-classic` (do not mix the two).

## Verified state — 2026-12-30

- Run 14 (commit 75f8831): build OK, old smoke (`smoke_report.json`, `ok: true`) all pass.
- New smoke `tools/smoke-arabic.mjs` (`smoke_arabic_report.json`): menu_cities_ar PASS
  (all 6 Arab cities listed in Arabic, emblem 150×150, Arabic tagline), no errors;
  each of the 5 new cities loads a real TDM match and writes its preview webp
  (`public/assets/maps/previews/<id>.webp`, 80–100 KB) — all PASS; `skin_keffiyeh` PASS.
  `defend_active` failed only on the test itself (production build minifies class names, so
  `constructor.name === 'DefendMatch'` was false) — fixed to read the state instead.
- Screenshots `tests_shots/09_menu_cities.jpg`, `10_damascus.jpg`, `10_amman.jpg`, `10_cairo.jpg`,
  `10_riyadh.jpg`, `10_casablanca.jpg`, `11_defend_damascus.jpg`, `12_keffiyeh.jpg`.

## What the fork changes from Ravok

- Branding: STRIKE 3D (title, README, NOTICE, about screen, package.json, home emblem
  `public/assets/logo.svg` + Arabic tagline «ساحة المعركة العربية» via `src/ui/identity.css`).
- Arabic: `src/i18n.ts` + `src/i18n-ar.ts` + `src/i18n-ar-extra.ts` (merged into AR on load;
  exact dictionary + number patterns, DOM MutationObserver, canvas fillText/2D hook),
  `src/ui/arabic.css`, language row in Settings → Game (reloads), `?lang=ar|en`, follows the
  phone language otherwise. New strings go into `src/i18n-ar-extra.ts`.
- Six Arab city maps (`src/maps/customMaps.json`, all modes roam/tdm/defend):
  `beirut` (existing) and five new ones built by `scripts/generate-arabic-maps.cjs`
  (reads real Kenney model bounds; fails on overlaps / blocked spawns):
  `damascus` (stone houses, two arcades, fountain, souk), `amman` (hillside, metal stairs,
  olive trees), `cairo` (old street, mosque wall + two minarets, market), `riyadh`
  (mud houses, majlis tent, fire pit, palms), `casablanca` (white arcades, round blue
  container souq). Each ~120–160 props, 8–9 enemies, 3 patrol routes, soft cloth/flags.
  CI runs the generator before the build and commits `public/assets/maps/*.layout.json`.
- **Defend mode** (`src/modes/DefendMatch.ts`, mode id `defend`): hold the spawn point
  against waves of bots (4 by default, waves 1–5 in the menu, `?defend=<bots>&waves=<n>`).
  Attackers walk for the point via EnemySquad guide; standing within 5.5 m fills capture
  (22 s per attacker alone); capture 100% = site lost. Player respawns after 4 s. Its state
  uses TdmState's shape (round = wave, wins = waves held, marks = attackers alive) and puts
  the banner (`Wave N`, `Hold the point / Capture N%`, `Wave cleared`, `The site was lost`,
  `You held the site`) in `notice`, so the HUD needs no changes. Arabic labels + spoken
  callouts (`src/audio/announcer.ts` via the device's speechSynthesis voice, only when a
  voice for the language exists).
- Local outfits (`src/character/skins.ts`): Default / Keffiyeh / Thobe / Jacket — tint the
  uniform and add a head cloth (keffiyeh or white ghutra with agal) tied to the head bone.
  Picked in Loadout (`Skin` stepper), stored in `fppandtpp:skin`, applied to the character
  template on every load and live (menu preview + `window.__game.character`).
- Local bot names (`src/ai/names.ts`, handed out by `spawnRegisteredEnemy` unless an identity
  is given): Abu Ali, Zain, Rami, Hamza, Khaled, Samer, Jad, Karim, Nour, Fadi, Marwan, Walid
  (Arabic spellings in the dictionary). Arabic weapon names too (كلاشنكوف، في إكس-٩ …).
- `src/main.ts` exposes `window.__game` in production too (used by the smoke tests).
- Tests: `tools/smoke.mjs` (original flow) + `tools/smoke-arabic.mjs` (new cities, defend,
  outfit, preview pictures). Reports `smoke_report.json` / `smoke_arabic_report.json`.

## CI — .github/workflows/deploy.yml

On push to main (or workflow_dispatch): npm install → `node scripts/generate-beirut.cjs` +
`node scripts/generate-arabic-maps.cjs` → `npm run build:game-sites` (`tsc --noEmit && vite build --mode game-sites`)
→ copy previews → serve dist on 8124 → `node tools/smoke.mjs` → `node tools/smoke-arabic.mjs`
→ upload Pages artifact → commit reports + tests_shots + previews + layouts (`[skip ci]`) → deploy-pages.

## Lessons already paid for

1. **YAML colon**: a plain `name:` value containing `": "` makes the workflow invalid → every run
   shows conclusion failure with 0 jobs. Never put `: ` in an unquoted value; quote it.
2. **Push step**: `npm install` rewrites package-lock.json and the generators write layouts, so
   the commit step needs those paths in `git add` and `git pull --rebase --autostash`.
3. **Previews**: the map menu loads `assets/maps/previews/<id>.webp` for every tile; a missing
   file logs a 404 console error and fails the smoke `no_errors` check. Every map needs a
   preview committed (placeholder first, the smoke then overwrites it with a real one).
4. Production builds minify class names — do not test `constructor.name` in smoke; read state.
5. SwiftShader runs the fixed simulation step slowly (dt capped at 0.05 per frame): waiting for
   `phase === 'active'` can take minutes; smoke checks should not depend on it.

## Next

- More Arabic coverage where screens are still English (about/credits panel body, pause sub-lines).
- Defend mode: show the capture bar in the HUD itself (currently the banner shows it above 8%),
  and a marker for the point on the minimap.
- Optional: online rooms need the repo's Node server (`npm start`) — not part of the Pages build.
