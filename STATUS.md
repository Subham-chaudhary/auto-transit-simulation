# Status, 25 December 2026
Page: https://claude.ai/artifact/6fvxb2UVigeCwqKABnQHak (version 7). Build: `sh v2/build2.sh && sed '1,3d' v2/index.html > index.html`.
Modules and interfaces: v2/CONTRACT.md, CONTRACT2.md, CONTRACT3.md. Browser tests: v2/t_ui.js, v2/t_layout.js.

## Verdict against the four marks set in advance (three rounds done)
1. Highway, 35 cars per lane per km: PASS cars only (35; people 15, no network 20). With 12% trucks 25 (15, 15).
2. Junctions 15% better than the best-timed lights: PASS, +38 to +66%.
3. Busy city trips 15% faster, no permanent jams: small city PASS (3.15 against 4.72 min, -33%). Full map FAIL: fine at 30% traffic, locks up on some trips at 40% and 60%. People and no-network cars lock up as well.
4. Bad radio, no more crashes than without the network: PASS on seeds 41-46, never used for tuning: 0 crashes in 229,000 km over ten radio conditions (people 1 in 19,800, no network 0 in 19,900).
   Not covered: inside a locked-up area of the full map the network had crashes (12 in one run at 40%, 3 at 60%), the others 0. Cause not traced; "R city start" = rear end just after a junction.
With half the vehicles driven by people there is no gain (4.94 min against 4.72).

## Next
- Trace those crashes (CR=1 node test_full.js .4 '[[10,60]]').
- Entry control: towers hold cars back before a full area (new, not built).
- One taxi fleet check fails; bikes do not filter; CSV download needs the downloads capability; service on his PC, WebAssembly.
