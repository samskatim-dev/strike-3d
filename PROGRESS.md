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
- Run 14 (commit 75f8831): build OK, old smoke (`smoke_report.json`, `ok: true`) all pass.
