# Counter-Strike study — the numbers behind the CS mode

STRIKE 3D's **Bomb defusal** mode (`src/modes/CsMatch.ts`, `src/modes/csRules.ts`,
`src/weapon/csWeapons.ts`) follows Counter-Strike 2's Competitive / Premier rules:
a shop, money for wins, losses and kills, planting the C4 at site A or B, defusing
it, and two bomb maps modelled on Dust II and Mirage.

Everything below was taken from public sources in December 2026. Where the game
deliberately differs from CS2 it is said so explicitly.

> **Match length — a known difference.** CS2 Competitive and Premier are **MR12**
> (24 rounds, sides swap after 12, first to **13** wins; overtime at 12–12).
> STRIKE 3D keeps the older **MR15** format the project asked for: 30 rounds,
> sides swap after 15, first to **16** wins (`CS_TIMING.halfRounds = 15`,
> `CS_TIMING.roundsToWin = 16`). Economy, timers and round rules are CS2's.

## 1. Weapons (shop)

Stats are for one chest hit at point-blank range with **no armor**; "armor pen." is
how much of the damage goes through kevlar. Prices and kill awards are CS2's.
The game maps each item to one of its own models (some guns share a model, see
`modelUrl` in `src/weapon/WeaponData.ts`).

| Item | Side | Price | Kill award | Damage | Armor pen. | Magazine | RPM |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Glock-18 | T | $200 | $300 | 30 | 47% | 20 | 400 |
| USP-S | CT | $200 | $300 | 35 | 50.5% | 12 | 353 |
| Desert Eagle | both | $700 | $300 | 53 | 93.2% | 7 | 267 |
| MP5-SD | both | $1,400 | $600 | 28 | 62.5% | 30 | 750 |
| P90 | both | $2,350 | $300 | 26 | 69% | 50 | 857 |
| AK-47 | T | $2,700 | $300 | 36 | 77.5% | 30 | 600 |
| M4A4 | CT | $2,900 | $300 | 33 | 70% | 30 | 667 |
| SG 553 | T | $3,000 | $300 | 30 | 100% | 30 | 545 |
| AUG | CT | $3,300 | $300 | 28 | 90% | 30 | 600 |
| SSG 08 | both | $1,700 | $300 | 88 | 85% | 10 | 48 |
| AWP | both | $4,750 | $100 | 115 | 97.5% | 5 | 41 |
| Nova (shotgun) | both | $1,050 | $900 | 26 × 9 pellets | 50% | 8 | 68 |
| M249 | both | $5,200 | $300 | 32 | 80% | 100 | 750 |

Utility and gear:

| Item | Side | Price | Notes |
| --- | --- | --- | --- |
| HE Grenade | both | $300 | — |
| Flashbang | both | $200 | at most 2 carried |
| Smoke Grenade | both | $300 | — |
| Molotov | T | $400 | burns ~7 s |
| Incendiary Grenade | CT | $500 | burns ~5.5 s |
| Defuse Kit | CT | $400 | defuse 10 s → 5 s |

A player can carry **4 grenades in total**, of which at most **2 are flashbangs**
(CS2 rule; enforced in `CsMatch.buy`). Grenade prices are the standard CS2 shop
prices (see the sources below).

Sources: globalcsgo.com/cs2-weapon-stats, cs2game.com/weapons,
endgametools.com/en/counter-strike-2/weapons, cs2.gs/weapons/desert-eagle,
metabot.gg/en/cs2/weapons/all.

## 2. Economy

Values from `gamemode_competitive.cfg` (CS2 Competitive and Premier), as listed by
the economy guides below.

| Event | Money (per player) | Convar |
| --- | --- | --- |
| Start of each half (pistol round) | $800 | `mp_startmoney` |
| Maximum money | $16,000 | `mp_maxmoney` |
| Win by elimination | $3,250 | `cash_team_elimination_bomb_map` |
| CT win, time ran out | $3,250 | `cash_team_win_by_time_running_out_bomb` |
| T win, bomb exploded | $3,500 | `cash_team_terrorist_win_bomb` |
| CT win, bomb defused | $3,500 | `cash_team_win_by_defusing_bomb` |
| Loss bonus base | $1,400 | `cash_team_loser_bonus` |
| Added per loss in a row | +$500 | `cash_team_loser_bonus_consecutive_rounds` |
| Bonus step cap | 4 | `mp_consecutive_loss_max` |
| T side loses after a plant (defused) | +$600 | `cash_team_planted_bomb_but_defused` |
| The player who plants | +$300 | `cash_player_bomb_planted` |
| The player who defuses | +$300 | `cash_player_bomb_defused` |

**Loss bonus:** $1,400 → $1,900 → $2,400 → $2,900 → $3,400, one step up per loss,
one step down per win, capped at step 4. Each half starts with the counter at
**1**, so losing the pistol round pays **$1,900**. This is exactly
`lossBonus()` / `nextLosses()` / `CS_ECON.startLosses = 1` in `csRules.ts`.

At half time money returns to $800, gear is reset and the loss counter starts again
(`CsMatch.startRound` when `round === 16`).

Sources: fpstools.net/cs2/economy, cs2police.com/guides/cs2-economy-guide,
neuralboost.gg/blog/cs2-economy-what-valve-publishes-about-round-money,
caseway.net/blog/en/cs2-economy, counterstrike2.com/guides/cs2-economy-guide.

## 3. Timers

| Timer | CS2 Competitive / Premier | In STRIKE 3D |
| --- | --- | --- |
| Freeze time (shop open) | 15 s (`mp_freezetime 15`) | 15 s (`CS_TIMING.freeze`) |
| Buy window after the freeze | 20 s (`mp_buytime 20`) | 20 s (`CS_TIMING.buyWindow`) |
| Round clock before a plant | 1:55 (115 s, `mp_roundtime_defuse 1.92`) | 115 s (`CS_TIMING.round`) |
| Plant time | 3.2 s | 3.2 s (`CS_TIMING.plant`) |
| C4 timer | 40 s (`mp_c4timer 40`) | 40 s (`CS_TIMING.bomb`) |
| Defuse | 10 s | 10 s (`CS_TIMING.defuse`) |
| Defuse with kit | 5 s | 5 s (`CS_TIMING.defuseKit`) |
| Pause between rounds | 7 s (`mp_round_restart_delay 7`) | 7 s (`CS_TIMING.roundEnd`) |
| Molotov burn | 7 s (`inferno_flame_lifetime 7.0`) | 7 s (`CsMatch.ignite` `left: 7`) |
| Flashbang fuse | ~1.6 s | 1.6 s (`THROWABLES.flash.fuse`) |

A defuse needs 10 s on the bomb clock without a kit or 5 s with one; letting go of
the use key resets the progress (both true in `CsMatch.updateRound`).

Sources: cs2police.com/cs2-round-timers, juked.gg (C4 mechanics),
counterstrike2.com/guides/cs2-bomb-guide.

## 4. Dust II (`dust2`)

Real map layout, from the callout guides (T spawn south, CT spawn north next to A):

- **T spawn** (south) → **Outside Long / Long Doors** → **Long A** (with Pit and
  A Car) → **A site**; or **Top Mid / Suicide** → **Mid** (Xbox) → **Catwalk /
  Short** → **A Short** → A; or **Outside Tunnels → Upper Tunnels → Lower
  Tunnels** → **B site** (B Doors, B Window, Back Plat) from the west.
- **CT spawn** (north) sits between A and **Mid Doors**, with a short rotate to B
  through **B Doors**.
- A site is reached from Long A (A Ramp, Goose) and from Mid via Catwalk / Short.

STRIKE 3D's version (`scripts/generate-cs-maps.cjs`, `dust2.layout.json`):

- T spawns at z = +24 (south), CT spawns at z = −27 (north); 5 spawns per side.
- **A site** at (21, −9), r = 5.5 — east; **B site** at (−21, −11), r = 5.5 — west.
- **Long A** along the east side (x 24–30), **Mid** at x −4..4 with **Mid Doors**
  opening at z 0..4, **Catwalk** corridor (z −8..−4, x 6..16) to A, **Tunnels**
  along the west side (x −30..−26), **B Doors** opening in the wall at z = −20
  (x −20..−16).
- Landmarks: Xbox in mid, A car on the approach, crates/barrels on both sites,
  palms and street lights outside the lanes.

## 5. Mirage (`mirage`)

Real map layout, from the callout guides (T spawn east, CT spawn west next to A):

- **A site** at the east: Ts arrive through **A Ramp (T Ramp)** or **Palace**;
  CTs hold from Stairs, Jungle, Connector and CT spawn.
- **Mid** runs between **Top of Mid** and **Window / Sniper's Nest**; **Connector**
  links Mid to Jungle and A; **Short (Catwalk)** leads to B from Mid.
- **B site** at the west: Ts come through **B Apartments (Apps)** from the
  south-west (House, Back Alley); **Market / Shop** links B to CT spawn; the van
  (Truck) sits on B.

STRIKE 3D's version (`scripts/generate-cs-maps.cjs`, `mirage.layout.json`):

- T spawns at (8..16, 27..29) south-east; CT spawns at x −10..6, z = −27 north.
- **A site** at (20, −12), r = 5.5 — east; **B site** at (−20, −6), r = 5.5 — west.
- **A Ramp** corridor x 24..30 on the east, **Mid** at x ±6 with the Connector
  opening at z −8..−4 and a mid-window shortcut at z 8..12, **Connector**
  corridor (x 6..12), **Apartments** along z 16..20 from x −26 to −10 with a door
  to B.
- Landmarks: palace boxes and firebox on A, van and crates on B, a market box,
  palms and street lights outside the lanes.

Sources: metabot.gg/en/cs2/guides/cs2-dust2-guide, grindhouse.gg/docs/maps/dust2,
guides.csgoluck.com/maps/dust-2, cs2police.com/maps/dust2,
metabot.gg/en/cs2/guides/cs2-mirage-guide, clutchhub.gg/cs2/guides/mirage-callouts,
csbepro.com/counter-strike-2/mirage.

## 6. What the mode implements

- **Match:** MR15 (30 rounds), sides swap after 15, first to 16; T attacks first.
- **Round:** 15 s freeze/buy → 115 s clock → plant (hold E on site, 3.2 s) →
  40 s C4 → defuse (hold E within 1.6 m, 10 s or 5 s with a kit). CT wins on
  time when the bomb is not planted; the bomb keeps running after the clock ends.
- **Bots:** 5 v 5 by default (player + 4 allies vs 5 bots, configurable for tests
  with `?cs=<bots>&allies=<0-4>&csFreeze=<seconds>`); a T bot plants after
  standing on its site for 3.2 s; CT bots run for the bomb and defuse in 10 s.
- **Shop:** `B` opens the buy menu during the freeze time and the first 20 s of
  the round; `src/weapon/csWeapons.ts` holds the items above.
- **HUD:** `src/ui/csHud.ts` — T/CT score, round counter, clock, C4 timer, money,
  side, plant/defuse prompt and bar, flashbang white-out, and the buy menu.
- **Tests:** `tools/smoke-cs.mjs` checks Dust II boot, shop buying, a round won by
  elimination (+$3,250), planting at A (+$300), and Mirage loading with both
  sites, and writes the map previews for the menu.

## 7. Sources

- Weapon stats: globalcsgo.com/cs2-weapon-stats; cs2game.com/weapons;
  endgametools.com/en/counter-strike-2/weapons; counterstrikego.com/guides/cs2-weapon-stats;
  cs2.gs/weapons/desert-eagle; metabot.gg/en/cs2/weapons/all.
- Economy: fpstools.net/cs2/economy; cs2police.com/guides/cs2-economy-guide;
  neuralboost.gg/blog/cs2-economy-what-valve-publishes-about-round-money;
  caseway.net/blog/en/cs2-economy; counterstrike2.com/guides/cs2-economy-guide.
- Timers: cs2police.com/cs2-round-timers; juked.gg (CS2 bomb mechanics);
  counterstrike2.com/guides/cs2-bomb-guide.
- Dust II: metabot.gg/en/cs2/guides/cs2-dust2-guide; grindhouse.gg/docs/maps/dust2;
  guides.csgoluck.com/maps/dust-2; cs2police.com/maps/dust2.
- Mirage: metabot.gg/en/cs2/guides/cs2-mirage-guide;
  clutchhub.gg/cs2/guides/mirage-callouts; csbepro.com/counter-strike-2/mirage.
- Match format (MR12 vs MR15): counterstrike2.com/guides/cs2-economy-guide;
  cs2police.com/guides/cs2-economy-guide.
