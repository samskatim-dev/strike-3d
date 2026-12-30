# STRIKE 3D — PROGRESS (resume file)

Repo: `samskatim-dev/strike-3d` (fork of `mshaheerz/ravok`, Apache-2.0 code / CC-BY-4.0 models).
Live: https://samskatim-dev.github.io/strike-3d/
The older hand-written project is now `samskatim-dev/strike-3d-classic` (do not mix the two).

## Verified state — 2026-12-30

- **Run 17 (commit f3e282e, workflow_dispatch) — ALL GREEN**: build OK, Pages deployed 04:59 UTC.
  `smoke_report.json` ok:true; `smoke_arabic_report.json` ok:true (now lists `dust2` «داست ٢»
  and `mirage` «ميراج» + mode «قصف وتفكيك»); `smoke_cs_report.json` ok:true
  (Dust II boot/shop/round win/plant at A, Mirage load, both previews, no console errors).
  Temporary branch `cs-bundle` (with the `apply-cs` workflow and `tmp-cs-bundle/`) deleted —
  only `main` remains. The failed push run 16 (98840608) was superseded by f3e282e.
- **Run 18 — Arab roster (this push)**: see the roster section below; CI runs
  `tools/smoke-roster.mjs` after the other three smokes (report `smoke_roster_report.json`,
  shots `tests_shots/16_roster_*.jpg`, `17_roster_match.jpg`).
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
`node scripts/generate-arabic-maps.cjs` + `node scripts/generate-cs-maps.cjs` →
`npm run build:game-sites` (`tsc --noEmit && vite build --mode game-sites`)
→ copy previews → serve dist on 8124 → `node tools/smoke.mjs` → `node tools/smoke-arabic.mjs`
→ `node tools/smoke-cs.mjs` → `node tools/smoke-roster.mjs`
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
6. The commit step of `deploy.yml` carries a `git pull --rebase --autostash -X theirs`; files
   a smoke overwrites (reports, previews, shots) must be in its `git add` list or the run's
   results are lost on the next push.

## Counter-Strike mode (2026-12-30)

- **Mode `cs` ("Bomb defusal")** — `src/modes/CsMatch.ts`, rules in `src/modes/csRules.ts`
  (kept three.js-free so they can be tested alone), shop data in `src/weapon/csWeapons.ts`.
  MR15: 30 rounds, sides swap after 15, first to 16, T attacks first (5 v 5: player + 4 allies
  vs 5 bots; `?cs=<bots>&allies=<0-4>&csFreeze=<s>` override for tests). 15 s freeze/buy,
  115 s round, 3.2 s plant (hold E on A or B), 40 s C4, 10 s defuse or 5 s with a kit ($400).
  CS2 economy: $800 start each half, $16k cap, win $3,250 / $3,500 (bomb), loss bonus
  $1,400 + $500 a loss capped $3,400 with the half starting one loss in (pistol loss $1,900),
  plant/defuse +$300, T side +$600 when planted but defused, kill awards per weapon.
  Flashbang white-out, molotov fire (7 s), bots plant/defuse, CT bots run for the bomb.
- **12 CS2 guns + utility**: `WeaponData.ts` gained `m4a4, sg553, aug, awp, ssg08, deagle, usp,
  glock, mp5, p90, nova (9 pellets), m249` sharing the existing GLB models; `throwables.ts`
  gained `flash` (Digit5) and `molotov` (Digit6). `scopes.ts`, `WeaponLogicSystem.ts`
  (reload/draw sounds, `csLoadout`), `WeaponShooter.ts` (pellets), `icons.ts`,
  `TouchControls.ts`, `Loot.ts`, `Backpack.ts` updated for them.
- **HUD / shop** — `src/ui/csHud.ts`: score, round, clock, C4 timer, money, side,
  plant/defuse prompt + bar, flashbang white-out, buy menu (B in freeze time + first 20 s).
- **Two CS maps** — `scripts/generate-cs-maps.cjs` builds `dust2` and `mirage` into
  `public/assets/maps/*.layout.json` (real Kenney model bounds, overlap + spawn checks):
  T spawns south, CT north, sites A (east) and B (west), lanes named after the CS originals
  (Dust II: Long A, Catwalk, Mid Doors, Tunnels, B Doors; Mirage: A Ramp, Connector,
  Apartments). `customMaps.json` lists both with mode `cs`; previews `dust2.webp` / `mirage.webp`.
- **Arabic** — `src/i18n-ar-extra.ts` translated the CS strings, shop items, round results and
  HUD patterns (`Round N — Buy time`, `Bomb planted at A`, `Hold E to plant at A`, …).
- **Study** — `docs/CS-STUDY.md`: weapon table, economy, timers, Dust II and Mirage layouts,
  each with its sources. Note: CS2 Competitive/Premier is MR12 (first to 13); this mode keeps
  MR15 (first to 16) as the project asked — economy and timers are CS2's.
- **CI** — `deploy.yml` runs `node scripts/generate-cs-maps.cjs` before the build and
  `node tools/smoke-cs.mjs` after the other smokes (Dust II boot + shop + round win + plant,
  Mirage load, previews). Report `smoke_cs_report.json`, shots `13_cs_dust2*`, `15_cs_mirage`.

## Arab roster (2026-12-30)

- **Five Arab characters** — `src/character/roster.ts` (pure data, no three.js): the Syrian
  Khaled Al-Shami, Lebanese Jad Al-Beiruti, Saudi Fahd Al-Najdi, Egyptian Amr Al-Saidi and
  Moroccan Youssef Al-Marrakshi. Each has a country, city, flag, base rig
  (`scout`/`breacher`/`ranger`), a local outfit (`cloth`, `clothAlt`, `pattern` plain/camo/
  stripes, `headgear` keffiyeh-red / keffiyeh-green / ghutra / tarboosh / hood, optional
  `cloak: 'bisht'`), a light perk (speed / recoil / ads spread / reload / health multipliers),
  bot names and an unlock rule:
  - Syria, Lebanon — free.
  - Saudi Arabia — 300 coins (white thobe, ghutra + black agal, black bisht cloak).
  - Egypt — achievement: 10 kills (beige galabeya stripes + red tarboosh, +15% health).
  - Morocco — 500 coins (hood).
- **Outfit builder** — `src/character/rosterLook.ts`: paints the character's own meshes
  (materials flagged `userData.rosterOwned`, so the base model is never mutated for other
  players), builds the head cloth named `skin-head-cloth` tied to the head bone and the
  `roster-cloak` bisht mesh; `skins.ts` / `characterAssets.ts` keep the old Default /
  Keffiyeh / Thobe / Jacket outfits working as before.
- **Economy & progression** — `src/profile/progression.ts` + roster state stored in
  localStorage (`strike3d:roster`): coins earned in matches (kills, headshots), unlocks by
  coins or by kills, the picked character; `window.__game.roster` exposes `snapshot()`,
  `grantCoins()`, `kill()`, `teams()`, `teamLabel()` for the smoke test.
- **Loadout UI** — `src/menu/RosterPicker.ts` + `MapMenu.ts`: a «الشخصيات العربية» section in
  the Loadout screen with five cards (flag, name, country, perk, lock/price/achievement state,
  selected ring), a coins counter, a detail line and the 3D preview (`CharacterPreview.ts`)
  turning the picked character with its outfit and cloak. Picked character is saved and used
  in matches (`Player.ts`, HUD shows its perk; `main.ts` wires it).
- **Teams & bots** — a TDM match puts the player's character country against a rival country
  (Beirut match: «فريق لبنان» vs «فريق سوريا») and the enemy bots take that country's names
  (`src/ai/names.ts` + `enemyLifecycle.ts` / `Enemy.ts`); the HUD (`HUD.ts`, `hudState.ts`,
  `csHud.ts`) shows the team labels and the roster perk.
- **Arabic + docs** — `src/i18n-ar-extra.ts` holds every roster string (names, countries,
  perks, unlock wording, team labels); `docs/ROSTER-AR.md` is the character table;
  `docs/FPS-IDEAS.md` lists the next FPS ideas (kept as ideas only).
- **CI** — `deploy.yml` runs `node tools/smoke-roster.mjs` after the other smokes and commits
  `smoke_roster_report.json`. Check: five cards + Arabic title + flags + locks, coin purchase,
  achievement unlock at 10 kills, each character on the 3D turntable (`16_roster_<id>.jpg`,
  one head cloth, >= 2 roster cloth meshes, bisht only on the Saudi), a Beirut TDM match
  (Egyptian +15 HP perk, «فريق لبنان» vs «فريق سوريا», 4 Syrian bots in roster outfits,
  `17_roster_match.jpg`), no console errors.

## Next

- More Arabic coverage where screens are still English (about/credits panel body, pause sub-lines).
- Defend mode: show the capture bar in the HUD itself (currently the banner shows it above 8%),
  and a marker for the point on the minimap.
- Roster: more unlock achievements (headshots is already a supported stat), a perk line on
  the pause screen, and asking the user before adding generated audio.
- Optional: online rooms need the repo's Node server (`npm start`) — not part of the Pages build.
