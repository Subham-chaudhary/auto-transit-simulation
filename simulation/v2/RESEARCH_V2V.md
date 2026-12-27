# V2V research for the simulation (checked 24 Dec 2026)

## 1. Tesla, Waymo, China
- **Tesla:** found no official evidence of car-to-car radio. The [owner's manual](https://www.tesla.com/ownersmanual/modely/en_eu/GUID-2E8E5E0B-DAA8-40B8-9804-45F5960538DF.html) describes data going car to Tesla. A 2022 Musk hint at sharing hazards was [reported as an idea, not a feature](https://www.notateslaapp.com/news/907/teslas-to-report-real-time-data-to-help-with-road-closures-and-traffic-issues). Fleet-to-car latency: not verified.
- **Waymo:** company says a car that detects a road change [shares it with operations and the fleet "in real time"](https://waymo.com/blog/2020/09/the-waymo-driver-handbook-mapping/), sometimes after mapping-team review. No number given. No V2V found.
- **China:** [TechInsights estimates](https://www.techinsights.com/blog/analysis-china-c-v2x-policy-ambition-meets-commercial-reality) about 4% of vehicles had C-V2X in 2025, under 30 models. Robotaxi car-to-car negotiation: not verified.

## 2. Production V2V/V2X
| Maker | Functions |
|---|---|
| [VW Golf, ID and others](https://www.volkswagen-group.com/en/articles/a-milestone-for-greater-road-safety-more-than-two-million-vehicles-produced-with-car2x-19913) (ITS-G5 type, Wi-Fi p) | jam, accident, roadworks, emergency-vehicle warnings; helps ACC slow early; "up to 800 m", 2M+ cars (company claims) |
| [Cadillac CTS 2017](https://www.automotive-fleet.com/news/v2v-safety-tech-now-standard-on-cadillac-cts) (DSRC) | hard braking, slippery road, disabled car warnings; about 300 m |
| [Toyota ITS Connect, 2015](https://global.toyota/en/detail/9676551) (760 MHz) | V2V: cooperative radar cruise, emergency-vehicle notice. From infrastructure: right-turn and red-light cautions, signal countdown |
| [Buick China](https://www.automotiveworld.com/news/buick-debuts-v2x-technology-and-launches-refreshed-gl6-mpv-in-china/) (announced 2020) | emergency braking, loss-of-control, intersection warnings |
| [Ford China](https://autonews.gasgoo.com/articles/icv/fords-c-v2x-system-deployed-in-xian-70020640) | roadside-to-car services (headline only checked) |

**Negotiation:** found no production system where cars agree lane changes or junction order. A [2023 survey](https://arxiv.org/pdf/2311.18430) says cooperative manoeuvres are still further off.

## 3. Standards and radio performance
- [J3216 classes](https://www.fhwa.dot.gov/publications/research/operations/22067/22067.pdf): A status, B intent, C agreement-seeking, D prescriptive.
- [SAE J3186](https://saemobilus.sae.org/standards/j3186_202303-application-protocol-requirements-maneuver-sharing-coordinating-service) (2023): issued standard for V2V manoeuvre coordination.
- ETSI Manoeuvre Coordination: [TR 103 578](https://www.etsi.org/deliver/etsi_tr/103500_103599/103578/02.01.01_60/tr_103578v020101p.pdf) is a study. Cars resend reference trajectories; a requested trajectory is accepted when the other car changes its own; ACK/NACK is an extension; conflicts fall back to e.g. slowing. Normative TS 103 561: publication not verified.
- [Collective Perception TS 103 324](https://www.etsi.org/deliver/etsi_ts/103300_103399/103324/02.01.01_60/ts_103324v020101p.pdf): share detected objects, including non-radio users, every 100-1000 ms.
- US basic safety message: [10 per second](https://www.govinfo.gov/content/pkg/FR-2017-01-12/html/2016-31059.htm).
- 5G sidelink [requirements, TS 22.186](https://www.etsi.org/deliver/etsi_ts/122100_122199/122186/16.02.00_60/ts_122186v160200p.pdf) (targets, not measurements): collision avoidance 10 ms, 99.99%, 100 msg/s.
- Measured, by [5GAA](https://5gaa.org/content/uploads/2019/06/5GAA_P-190033_V2X-Functional-and-Performance-Test-Report_final-1.pdf) (industry body, 2019): 90% reception out to 625-925 m DSRC, 1050 to over 1350 m C-V2X, line of sight. Blocked intersection at 11 dBm: two 90% crossings, 90/400 m DSRC, 600/800 m C-V2X, so loss is not monotonic. Congested bench test: packet error 2% to 19% as signal weakens. Lab latency about 13-17 ms mean. Real dense-street loss with hundreds of cars: not verified.

## 4. Silence and lost messages
- V2X supplements onboard sensors ([VW](https://www.volkswagen-group.com/en/articles/a-milestone-for-greater-road-safety-more-than-two-million-vehicles-produced-with-car2x-19913)). Found no production system using radio as the only sensor.
- Cooperative cruise control: [research](https://scispace.com/pdf/graceful-degradation-of-cooperative-adaptive-cruise-control-59aim82ju5.pdf) widens the time gap on loss. Model values: 0.25 s with radio, 1.23 s using radar estimate, 3.16 s plain ACC.
- [Waymo, SF blackout](https://waymo.com/blog/2025/12/autonomously-navigating-the-real-world/): dead signals treated as four-way stops; remote-confirmation backlog added congestion; cars later pulled over.
- [Baidu, Wuhan 2026](https://thenextweb.com/news/baidu-apollo-go-robotaxi-wuhan-mass-malfunction): 100+ robotaxis stopped in live lanes (press report; cause not final).

## 5. Measured benefit and crash rates
- [NHTSA estimate](https://www.govinfo.gov/content/pkg/FR-2017-01-12/html/2016-31059.htm), modelled: intersection plus left-turn assist at full fleet, 425k-595k crashes and 955-1,321 lives a year.
- [Ann Arbor evaluation](https://www.nhtsa.gov/sites/nhtsa.gov/files/documents/812222-evallv_safetyapps_v2v.pdf): intersection alerts 61% false before a software fix, 6% after; forward-collision alerts mostly not in-path threats. No measured crash reduction there.
- C-Roads: the figure found is [modelled](https://www.itskrs.its.dot.gov/2023-b01803). Chinese pilots: no measured crash reduction verified.

| Human baseline | per million km |
|---|---|
| US 2023 police-reported **crashes** ([6.14M / 3.25T miles](https://crashstats.nhtsa.dot.gov/Api/Public/ViewPublication/813762), my division) | 1.17 |
| US police-reported **crashed vehicles** ([Waymo-authored paper](https://arxiv.org/html/2312.12675v1), 4.31 per M miles) | 2.7 |
| US **all** crashed vehicles incl. unreported, same paper (21.0, modelled) | 13 |
| India | not computable |

Count the simulator's crashes in the same unit: one two-car collision is 1 crash but 2 crashed vehicles.

India 2023: [480,583 accidents, 172,890 deaths](https://theprint.in/india/india-saw-4-8-lakh-road-accidents-in-2023-tamil-nadu-accounted-for-14-highest-fatalities-in-up/2731870), but [vehicle-km is not directly measured](https://csep.org/blog/the-curious-case-of-vkm-measurement/). Under-reporting is large: [cited studies](https://pmc.ncbi.nlm.nih.gov/articles/PMC7163273) put serious injuries at over 50% unreported. Do not compare with a made-up Indian rate.

## Five lessons (my inferences)
1. **Silence is not "clear road".** A car yields or slows unless it has a positive, fresh grant or sees the way free; age out messages after a few missed periods.
2. **Keep an onboard sensor** and a radio-off mode with wider gaps. Test radio-only as a labelled stress case.
3. **Announce intent, then confirm:** periodic state plus intended path; explicit accept with expiry for junctions; no reply means stop before the conflict point. Break ties deterministically (e.g. waiting time, then ID).
4. **Model a bad radio:** 10 Hz, delay, random and burst loss, hidden vehicles at corners, loss rising with density. Range is not a hard 300 m circle.
5. **Never require a tower or cloud to move,** and avoid everyone stopping at once: clear the junction or pull aside. Test for gridlock: enter a junction only if the exit has room.

On jams (my arithmetic, not researched): 1,000 cars on 10 km is 100 cars/km, or 25 per lane-km over four lanes but 50 over two. The second is very dense (about 20 m per car), so report lane count with any jam result.
