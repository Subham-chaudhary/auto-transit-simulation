# Traffic simulation research (24 Dec 2026)
Speeds are authors' claims on differing hardware and networks; not comparable head to head.

## 1. Scale
| Tool | How / licence | Largest figure and speed (hardware) |
|---|---|---|
| SUMO micro | Krauss car-following, mostly one core; EPL-2.0 [a] | ~80k vehicle updates/s on a complex grid, so ~80k vehicles at real time, 1 s step, "average desktop" [b]. Largest run: not verified |
| SUMO meso | Edge queues [c] | "Up to 100x" micro [c] |
| MATSim QSim | FIFO link queues; GPL-2.0 per SourceForge [d] | 10% Ruhr (491k persons): 82-202x real time, Xeon 9242; Rust prototype up to 20,662x on 1,024 processes [e]. Hermes engine: ~1M agents, 2.5x faster than QSim, 48 threads [f] |
| CityFlow | Modified Krauss, multithreaded; Apache-2.0 [g] | Tens of thousands; 72 steps/s, ~25x SUMO, 8 threads, Xeon E5 [h] |
| LPSim | GPU, IDM; MIT [i] | 9.01M trips (not concurrent) on 2x V100; 0-12 h demand in ~2.4 min on 2x A100 [j] |
| MOSS | GPU micro; MIT, Linux, CUDA 11.8 [k] | 2.46M vehicles, 1 h in 37.7 s (~95x, my arithmetic), RTX 4090 + 32 threads; 101x CityFlow, 10x MATSim [l] |
| QarSUMO | Partitioned SUMO; no code link found | 28,800 vehicles, up to ~5x SUMO, cloud CPU [m] |
| JAX simulator (2026) | Differentiable Newell queue/meso; no code link found | 1M vehicles, 173x in forecasting, 4x in calibration, H200 [n] |

**Pick for 1M, Windows + NVIDIA: try MOSS first**, under WSL2 (CUDA is supported there, with limits [o]). It has the strongest single-consumer-GPU figure. Caveats: no native Windows stated; concurrent vehicle count not stated; RTX 50-series compatibility with CUDA 11.8 unverified; no hybrid queue mode that I found. If our micro-plus-queue design is fixed, a custom CUDA queue kernel may fit better (my judgement).

## 2. Hybrid meso/micro
- **SUMO:** I found no official mode mixing micro and meso in one run [c]. hybridPy chains separate meso and micro models [p].
- **Burghout (MiMe)** [q]: problems are bad entry speeds/headways, lost or created vehicles, lane choice, inconsistent routes, and spillback. Fixes:
  - micro entry blocked: meso stops releasing vehicles from the upstream link; micro reports clearance, and meso computes the backward shockwave;
  - micro vehicles exiting follow a **virtual leader** whose speed comes from meso density, also when the downstream link blocks;
  - virtual links stop one blocked turn or lane closing the whole boundary node.
- **Aimsun:** meso-to-micro retries each step until there is space; micro-to-meso uses a dummy leader from a triangular fundamental diagram [r].
- **Open Traffic Models:** sender asks receiver for available space and sends only that; zero space propagates blocking upstream [s].
- **Queue-model flaws:** MATSim's basic queue has an unrealistic backward wave [t]. A 2026 preprint says SUMO meso starts spillback late and underestimates congestion [u].

**How a jam pushes back in (my proposal):** each outside link has storage = length x lanes / 7.5 m and an exit capacity. A detailed vehicle crosses only if there is space; otherwise it stops at the boundary and the micro queue grows. Freed space returns after a backward-wave delay. In reverse, a queued vehicle enters micro only when a safe gap exists, else keeps occupying storage. Keep boundaries away from junctions, use per-turn queues, and assert vehicle conservation.

## 3. Bhubaneswar
- ~15.4 lakh registered in city limits, Oct 2026: ~80% two-wheelers, ~16% four-wheelers (2.46 lakh), ~3.5% three-wheelers, under 0.5% heavy [v]. The article names no data source. It exceeds the ~1.25M population [w], so it may include inactive vehicles (my inference).
- Trip shares: two-wheeler 55%, auto 17%, bus 8%, car 7% (before 2023 bus upgrades) [w].
- No measured count of vehicles moving at peak found.

**My rough estimate** (assumed: 1.3 trips/person/day, 1.5 per car, 1.2 per two-wheeler, 2.5 per auto, 10% in peak hour, 20-minute trips): ~2,500 cars, ~24,000 two-wheelers, ~4,000 autos moving at once. Buses and trucks add perhaps a few thousand.

**50-60k cars, buses and trucks is not supported.** It would mean over 20% of all registered four-wheelers and heavy vehicles moving at the same instant. Under 10,000 fits my estimate, and 25,000 would be generous. 50-60k is about double my all-types total (~30k plus buses and trucks), so use it as a stress test. Through traffic is not included.

## 4. Existing roads
- **SPaT/MAP:** signal phase/timing and intersection geometry; SAE J2735 messages [x], SPATEM/MAPEM in Europe. Austria, end 2025: Vienna ~160 roadside units, mainly SPaT/MAP; Klagenfurt 33 broadcasting; Graz has a city-wide unit rollout (121), SPaT share not stated [y].
- **India:** 5.875-5.925 GHz delicensed for C-V2X in June 2026 (secondary source) [z]. I found no SPaT deployment.
- **Virtual traffic lights:** Ferreira, Tonguz et al., 2010 [A]. Trial: two cars, empty Pennsylvania lot, 2018, ~20% faster than stop signs (authors, preliminary) [B]. Riyadh demo, four vehicles [C]. Simulations claim much larger commute cuts [C].
- **City-wide VTL:** none found.

## Sources
[a] https://sumo.dlr.de/docs/Libraries_Licenses.html
[b] https://sumo.dlr.de/FAQ
[c] https://sumo.dlr.de/docs/Simulation/Meso.html
[d] https://sourceforge.net/p/matsim/profile
[e] https://svn.vsp.tu-berlin.de/repos/public-svn/publications/vspwp/2024/24-10/LaudanEtAl2024DistributeQSim_submitted.pdf
[f] https://matsim.org/news/2020/introducing-hermes/
[g] https://github.com/cityflow-project/CityFlow
[h] https://arxiv.org/pdf/1905.05217
[i] https://github.com/Xuan-1998/LPSim
[j] https://arxiv.org/html/2406.08496v2
[k] https://github.com/tsinghua-fib-lab/moss
[l] https://arxiv.org/html/2405.12520v1
[m] https://arxiv.org/pdf/2010.03289
[n] https://arxiv.org/html/2603.25068
[o] https://docs.nvidia.com/cuda/wsl-user-guide/index.html
[p] https://www.tib-op.org/ojs/index.php/scp/article/view/1030
[q] https://kth.se/polopoly_fs/1.742065.1600688570!/hybrid%20mesoscopic.pdf
[r] https://docs.aimsun.com/next/26.0.0/UsersManual/HybridSimulator.html
[s] https://arxiv.org/pdf/1908.04009
[t] https://core.ac.uk/download/157752321.pdf
[u] https://arxiv.org/pdf/2606.09282
[v] https://argusenglish.in/odisha/exclusive-with-86k-new-vehicles-on-road-will-bhubaneswar-cps-2025-durga-puja-traffic-playbook-still-work-in-2026
[w] https://itdp.org/wp-content/uploads/2023/09/MOBILIZE-BhubaneswarSTA2023-final.pdf
[x] https://arxiv.org/pdf/2612.11668
[y] https://www.c-roads.eu/fileadmin/user_upload/www-c-roads-eu/07_Public_documents/2026/C-Roads_Extended_D1.7_Annual_C-ITS_Deployment_Overview_Report_final.pdf
[z] https://techarcinsights.com/india-has-opened-the-5-9-ghz-lane-for-v2x-the-hard-part-starts-now/
[A] https://cmuportugal.org/publications/self-organized-traffic-control/
[B] https://arxiv.org/pdf/1807.01633
[C] https://spectrum.ieee.org/transportation/infrastructure/how-vehicletovehicle-communication-could-replace-traffic-lights-and-shorten-commutes
