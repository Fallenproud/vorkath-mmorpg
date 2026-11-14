# Graphics upgrade, stage 2: geometry and lighting (2026-11-14)

Follows `PILOT_REPORT.md` (PBR terrain + GTAO pilot). Goal: move off the faceted low-poly look.

## What changed (all new procedural assets; no external models added)
| Area | Before | After | Files |
|---|---|---|---|
| Crystal spires | 6-8 sided prisms | irregular multi-ring shards, striations, dents, uneven tips; LOD hi/far | `crystals.ts` |
| Red fill spikes | 8-triangle octahedra | 4 spire-geometry variants | `props.ts` |
| V2 Crystal Outcrop and hero clusters | 30-100 triangle GLB prisms + 4-8 copies | merged clusters of detailed shards (dominant shard + 5-9 leaning satellites) | `crystals.ts` `crystalCluster`, `v2assets.ts`, `props.ts` |
| V2 Basalt Rubble | subdivided, smoothed ovoid | icosphere detail 3/5/6 with ridged noise, 5-7 chisel planes, creased normals; triplanar PBR (normal, AO, albedo breakup, roughness) near camera | `rockfx.ts`, `v2assets.ts`, `v2flora.ts` |
| Explorer readability | unlit silhouette in crystal shadow | one shadowless point light riding with the player, placed toward the camera | `game.ts` |
| Quality tiers | n/a | low tier uses the coarse crystal LOD (`dens.flora < 0.6`) | `game.ts`, `props.ts`, `crystals.ts` |

## Verified
- `tsc --noEmit`, `vitest` (26 tests), `pnpm build` incl. size check: pass.
- `scripts/e2e/e2e_v2.mjs`: 29/29 (gameplay, eco states, persistence, corrupt-save recovery, no console errors) with the API server running.
- Screenshots in `evidence/stage2_*.jpg` (headless software GL, 1000x560 / 800x720).

## Not verified / limits
- No GPU measurements. All timings come from SwiftShader (about 0.7 fps), so frame-time impact of the denser geometry
  and the extra point light is unknown on real hardware. Triangle counts in the crystal field view were 3.6-3.9 M with
  all effects on (reported by the renderer probe); I did not capture an identical-camera "before" count for this stage.
- The rock close-ups were not isolated: rocks are small in the captured frames, so the rubble result is only partially
  confirmed visually. Treat it as implemented and typechecked, not as visually signed off.
- Cloud-save e2e (41 checks) was not re-run for this stage; no account/AI code changed.
- The sandbox renderer is slow enough that the old G1 walking check (2.5 s hold) fell short; it now holds 7 s.
  A separate 8 s walk covered 8.05 units at 0.67 fps, so movement itself is unaffected.
- Still faceted/low detail: the player torso/limb silhouette, the frond tree and mossgrazer GLBs, and the water.
  GTAO stays opt-in (+296 draw calls measured in the pilot).
