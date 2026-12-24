# Traffic lab v2: shared contract
Browser simulation of self-driving cars. v1 lives in ../sim.js (engine) and ../page.html (UI); read them, never edit them.
Goal: 6 cities, 300,000+ individually simulated cars, 2.5D roads (flyovers, underpasses), smooth on an ordinary PC.
Plain browser JS, no libraries, no build step, no network. Each file is a classic script defining one global and also
`if(typeof module!=='undefined')module.exports=...` for Node. Units: metres, seconds, m/s. Screen y points down. Traffic drives on the LEFT (India).

## World object W (typed arrays, made by world2.js: `World2.build({seed,scale})`)
Nodes: N; nx,ny Float32; ncity Int8 (-1 = countryside)
Directed edges: E; ea,eb Int32; eL Float32; ev Float32 (limit); elanes Uint8; etier Uint8; erev Int32 (-1 one-way);
  ename Int16 (index in W.names, -1 none); ecity Int8 (-1 countryside); ez0,ez1 Float32 = road height at start and end (0 ground, +6 flyover, -5 underpass)
Every edge is straight; curves are chains of 2-way nodes. Roads that cross at different heights share NO node, so there is no conflict there.
Adjacency CSR: outStart Int32[N+1], outList Int32; inStart, inList (edge ids)
Tiers: 0 local 25km/h 1 lane, 1 urban 40 1, 2 city/arterial 50 2, 3 bypass 70 2, 4 state highway 80 2, 5 national highway 100 3, 6 ramp 40 1
W.cities[{id,name,kind:'planned'|'semi'|'organic',x,y,r,target}] target = flowing cars at full load
W.places[{node,name,short,city,kind}] kind: market station hospital college charge food parking home office mall
W.drives {edge Int32, s Float32, side Int8(+1 left of travel,-1 right), len Float32} = driveways, W.lots[{x,y,w,h,rot,node,cap,city}] = car parks
W.zones: zoneOf Int16[N] (global zone id, -1 countryside), zoneNode Int32[Z] (centre node), zoneCity Int8[Z]; about 60-100 zones per city
W.towers[{x,y,r,name}]
Cities (kind, target): Rekhapur planned 80000, Chaukhat planned 60000, Adhgarh semi 70000, Modpur semi 50000, Uljhan organic 40000, Bhulpur organic 20000

## Queue engine (meso.js): `new Meso(W,{seed,cap})`
Every car is its own agent with its own origin, destination zone, vehicle type and route choice. Roads are FIFO queues, as in MATSim:
a car entering edge e may leave no earlier than now + L/min(v,vmax), leaves in order, at most at the flow capacity, and ONLY if the next edge
has storage space (spillback). Hence jams far away still push back onto the watched route.
API: setTarget(city,n); fill(); step(simSeconds); count; counts per edge: onEdge Uint16/Int32[E]; edgeSpeedRatio(e) 0..1;
 nextEdge(car,node); forEachOnEdge(e,(car,approxPosition 0..L)=>); closeEdge(e,bool); setMicro(e,bool) marks an edge as owned by the detailed engine:
 a car reaching a micro edge is handed to `onHandover(car,edge)` (return false = no room, car waits upstream);
 inject(car,edge) returns false if full: gives a car back from the detailed engine; vehicle type per car vtype Uint8 (0 car,1 auto,2 bus,3 truck).
Routing works like internet routing tables: per-zone next-edge tables inside a city, plus per-city gateway tables between cities.
A few table variants with different weights; each car picks its own, so cars do not all choose the same road.

## Renderer (render2.js): `new Render2(canvas,W,{colors})`
draw({cam:{x,y,z}, cars, clusters, route, markers, hazards, selected}) ; toWorld(sx,sy); toScreen(x,y,h)
z = pixels per metre. 2.5D oblique look for ROADS ONLY: height lifts a point up the screen; flyovers get a deck side, pillars and a ground shadow, underpasses a cutting with portal; buildings are flat 2D footprints.
Level of detail: zoomed out = clusters (bubbles with a count); middle = dots; close = drawn vehicles in lanes.
