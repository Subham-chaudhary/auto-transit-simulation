# Third wave: control by network level
The user wants the interface organised by the levels of his network. Each level shows what is happening there and lets him change it.
1 Car      one vehicle: its state, decisions and settings; commands in plain words ("slow down and stop at the side")
2 Bubble   the vehicles the followed car can hear: members, who joined or left, links, messages lost, bubble settings
3 Road     one road or junction: traffic, density per lane, towers, closures, blocked lanes, limits, junction rule, layout
4 City     one city or all six: supervisor dashboard with events, crashes per hour, blockages, jams, trends, comparisons
Lower levels win: a car's own setting beats its bubble's, then its road's, then its city's, then the default.

## layers.js  (written by the main session)  `Layers.attach(H,{focus})` -> L   focus() returns the ref {m,c} of the followed vehicle or null (default: your own car)
L.SETTINGS = [{id,name,help,unit,type:'range'|'switch'|'choice',min,max,step,options,levels:['car','bubble','road','city']}]
  ids: headway (time gap while heard, s), alone (time gap when not heard, s), hear (radio range, m), loss (messages lost, 0..1), burst (dropout length, s),
  lag (message age, s), gps (position error, m), cameras, aeb, memory, tie, together (queues pull away together), group (turning cars go as a group),
  speed (speed limit factor .3..1.3), junction ('agree'|'box'|'signals'; road and city only), turn (longest turn, s; road and city only)
L.set(level,key,{id:value|null})  null = back to inherited.  level 'car' key = vehicle ref {m,c}; 'bubble' key = null (the bubble of the followed vehicle);
  'road' key = {edge:id} (whole named road when it has a name) or {node:id} for a junction; 'city' key = city id or 'all'
L.own(level,key) -> own settings only;  L.effective(level,key) -> {id:{value,from:'car'|'bubble'|'road'|'city'|'default'}};  L.clear(level,key);  L.changed() -> [{level,key,name,settings}] every override in force;  L.clearAll();  L.refresh() after changing sim.cfg directly
  set() returns {ok,reason}. `fallback` and `cycle` are settings too. Junction settings of a road also apply to the junctions it runs into.
  Radio and junction settings act where vehicles are shown in detail; the speed factor also slows far-away traffic.
## stats.js  `Stats.attach(H,{plate})` -> ST   (analytics agent)
## infra.js  `Infra.apply(W,{...})` before the engines exist: roundabouts and better highway connections  (infrastructure agent)
Text people read: plain sentence case, no jargon (micro, meso, node, edge, agent). Test at 0.2 s steps. Only two processor cores are shared by everyone:
run at most one heavy process at a time and keep single commands under 9 minutes. Work only in your own worktree; commit often, short plain messages, no attribution lines.
