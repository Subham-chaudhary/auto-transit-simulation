# auto-car

This is a protocol for self-driving cars to talk to each other and share the road. It's an experiment, not a finished product.

It takes its inspiration from how the internet works. Each car is treated like a data packet: it has a start, a destination and a route, and it shares its position and speed with the cars around it so they can move together safely. The full idea is explained in simple words in [for_human.md](for_human.md).

## The idea

The network is built from the car up, in four layers:

| Layer | What it does |
|---|---|
| **Car** | Drives itself, picks its route, and still works when everything above it goes silent |
| **Bubble** | Cars within radio range share position, speed and plans, and agree who goes first |
| **Road** | Roadside towers pass news along, like cell towers: jams, closures, crashes |
| **City** | The whole road network, where traffic spreads over many routes |

This repo has a simulator that tests the idea against human drivers, on made-up cities and on the real roads of Bhubaneswar.

## See it

- [Traffic lab](https://claude.ai/artifact/6fvxb2UVigeCwqKABnQHak): watch the traffic and try to break it
- [Bhubaneswar traffic test results](https://claude.ai/artifact/Ahk3t8tfr3P3v93mrA7Apv): what worked and what didn't
- [Connected traffic systems](https://claude.ai/artifact/SVZqP9ErTH1hwTX3BUbtf8): what happened when others tried this

## Where it stands

In the Bhubaneswar simulation, trips were about 10% faster with no human drivers. With people and network cars mixed, the gain is small, and the network's own caution near human drivers can make trips slower. If the radio fails completely, it does worse than human drivers. Those are the parts that need work.

## Folders

```
auto-car/
├── README.md
├── for_human.md         the whole idea in simple words
├── STATUS.md            progress notes and test numbers
└── simulation/
    ├── v2/              the simulator
    │   ├── cities/      real city maps
    │   ├── tests_bbsr/  Bhubaneswar test runs and data
    │   └── tools/       turns OpenStreetMap data into a city
    ├── cities/          map copy used by the built page
    └── *                first version and early experiments
```

## Run it

You need Node.js.

```
cd simulation/v2
npx serve
```

Open the address it prints and pick a city at the top.

## Contribute

Ideas, fixes and new cities are welcome. Try it on the roads you know, and open an issue with what you find.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
