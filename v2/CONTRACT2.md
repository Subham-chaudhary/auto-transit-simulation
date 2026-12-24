# Second wave: four add-on modules
Each is ONE new file in v2/, a classic browser script with one global plus module.exports for Node, attached from OUTSIDE to the
existing engines (H = new Hybrid(W,meso,cfg), H.sim, H.meso). The junction code in micro2.js, the page, and the vehicle types are being
changed by other agents right now, so do not edit micro2.js, page2.html or meso.js; wrap instance methods instead and say in your report
which hooks you rely on. Time steps: 0.1 s at 1x and 5x, 0.2 s at 20x; results must not depend on the step. Test at 0.2 s (20x).

Car references: `ref = {m: queue-engine car id or -1, c: detailed car object or null}`. A car moves between engines while keeping id m.
Queue-engine ids are reused after a trip ends, so a vehicle's lasting identity is its vehicle number.

control.js  `Control.attach(H)` -> K
  K.plate(ref) string; K.find(plateText) -> list; K.info(ref) (everything worth showing); K.spectate(ref) / K.release(); K.spectated
  K.setStops, addStop, removeStop, moveStop, routes(n) choices, setRoute, setPreferredSpeed(kmh|null), pullOver(), resume(), and more.
  Vehicle numbers look like "RK 02 AB 4821". City codes RK Rekhapur, CK Chaukhat, AG Adhgarh, MD Modpur, UJ Uljhan, BL Bhulpur (invented on purpose).
recorder.js `Recorder.attach(H,{plate:ref=>string})` -> R
  R.start(ref|null), R.stop() -> recording; R.event(type,text,data) is the single place events are logged; player = Recorder.play(recording)
transit.js  `Transit.attach(H,{seed})` -> T : city buses, intercity buses, metro, timetables, journeys by public transport
streetlife.js `Streetlife.apply(W)` before the engines are created: zebra crossings and school zones as data on W:
  W.crossings [{edge,s,node,signal:false}], W.schools [{name,node,x,y,city,big,radius,edges:[ids]}], W.zoneLimit Float32[E] (0 = none, else m/s)
All text a person reads: plain sentence case, no jargon such as micro, meso, agent, PCU.
parking.js `Parking.attach(H,{seed})` -> PK : car parks, roadside bays, charging stations as managed places with bays, queues, prices and bookings
taxi.js     `Taxi.attach(H,{seed})` -> TX : taxi and auto-rickshaw fleets with ranks, ride requests and matching
Vehicle classes for map filters (page and renderer): `H.classOf(m)` returns one of 'car','taxi','auto','bus','truck','bike','metro'.
 Default from the vehicle type; taxi.js and transit.js wrap it to mark their own vehicles.
