# Traffic lab: where things stand (24 Dec 2026)
main has: bigger world, queue engine with two-wheelers, 2.5D renderer, new page with filters, recorder/replay module, school zones and crossings.
Live pages: "Autonomous traffic lab" (old version), "Traffic lab preview" (first build of the new page, before two-wheelers, replay, schools).
Unmerged branches (saved, stopped early, reports not written, final numbers unchecked):
- flow: junction fixes in v2/micro2.js. Merge FIRST. Then set full(k) to `this.meso.isFull(k)||this.meso.closed[k]` and retest with the bike mix.
- control: vehicle numbers, spectate, full control (v2/control.js)
- parking: car parks and charging (v2/parking.js)
- taxi: taxi fleets (v2/taxi.js)
- transit: buses, metro, journeys (v2/transit.js), on-time experiment
Next: merge flow, retest at 0.2 s steps, then control, parking, taxi, transit one at a time with tests; then add their panels to v2/page2.html
(spectate panel, record/replay timeline, bus and taxi journeys, parking and charging, layers), run v2/build2.sh, check in a browser, update the page.
Known problems: vehicles stopping on zebra crossings in the unplanned city; bikes cannot filter to the front of queues; recorder costs about 0.2 ms per step;
v2/index.html must be rebuilt after merges. Later: move to the user's PC as a local service, WebAssembly for the engine, then GPU.
