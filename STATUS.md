# Traffic lab: where things stand
Everything is merged in main and live on the "Autonomous traffic lab" page (built by v2/build2.sh from v2/page2.html, v2/panels.js and the modules).
Checked: realistic traffic (12%): 4 of 4 trips, 1.0-1.2x the estimate, no crashes. Junction benchmark: no crashes, cars-only and Indian mix.
Bus experiment: v2/results_bus.jsonl (60% load not finished).
Known problems, in order:
1. Busy traffic (30%): one of four test trips gridlocks (places 10 to 60), others take up to 1.9x the estimate.
2. Vehicles stopping on zebra crossings in the unplanned city: not rechecked with the new junction code.
3. One taxi check fails (a fleet vehicle is sometimes replaced by another).
4. Bikes do not filter to the front of queues. Replay crash explanations tested on few cases.
5. Parking and taxi experiments (modes compared) not run yet.
Later: local service on the user's PC, WebAssembly engine, GPU.
