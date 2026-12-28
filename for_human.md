# For humans

So, I basically see transit as a network problem.

After all, it's all just connecting two or more nodes, and the path between them is roads. So when I asked what the best solution could look like today, I went to the biggest network we operate: the internet.

And it was designed by Mr. John TCP/IP XD jk. (It was Vint Cerf and Bob Kahn.)

When we look inside it, the atomic unit is a packet: a small bundle of data, usually up to about 1,500 bytes, or 12,000 bits. Each packet carries the info it needs for its journey from X to Y. It starts in your computer's own network, moves up through bigger and bigger networks, and comes back down to the small one where its destination is.

Of course, a lot more is going on to make all this work, but most of it is either very specific to networking or there to make it faster and safer. So I picked only the building blocks:

1. Packets
2. Routers
3. Network layers

This isn't a one-to-one copy of the internet. It's an inspiration. A lost packet can just be sent again, but a car can't. So I took the idea and changed it where roads need something different.

- **Each car is like a packet.** It has a start, a destination, and everything it needs to get there.
- **Each junction is a bit like a router.** It's where paths meet. But it doesn't pick your path, the car does. We'll come back to this one.
- **The roads are like the layers.** Small ones feed bigger ones. I'll call them tiers.

The core idea of autonomous transit isn't new. A lot of research and progress has been made, and as I write this, such systems already run in warehouses, at airports and in mines in China. One coal mine in Xinjiang alone has [more than 600 driverless trucks](https://eu.36kr.com/en/p/3988167128808195).

## Road tiers

| Tier | What it connects |
|---|---|
| **Local roads** | Homes, shops and streets |
| **Regional roads** | Local roads with each other |
| **City roads** | The regions of a city |
| **Highways** | One city with another, with bypasses joining the highways |

A long trip climbs up the tiers, then comes back down:

```mermaid
flowchart LR
    A[Local road] --> B[Regional road] --> C[City road] --> D[Highway] --> E[City road] --> F[Regional road] --> G[Local road]
```

## Let's build it from the ground up

### The car

Each car is an individual unit on the road. We can write its journey as **Q → P**, along with things that keep changing: its speed, direction, state, and the route it picked.

### The bubble

I read some news that India has opened up the 5.9 GHz radio band for cars. Since June 2026, the radio units fitted in vehicles [don't need a spectrum licence](https://www.lexology.com/library/detail.aspx?g=73b73745-6240-4e92-bab6-84131e8d29b5) for part of that band. This is for C2C (car to car) and C2V (car to everything around it) communication.

As I understand it, each car broadcasts its position, speed and direction to every car near it, up to ten times a second. The cars listening use that data to decide what to do, and they broadcast their own too.

> **Isn't that tracking?** The car doesn't broadcast who you are. It uses a temporary ID and keeps swapping it. So nearby cars know that *a* car is there, not that it's *your* car. That makes tracking much harder, but not impossible.

> **What if someone lies?** Say someone broadcasts a fake "accident ahead" to clear the road for themselves. The real-world answer is that every message is [signed with a digital certificate](https://ar5iv.labs.arxiv.org/html/1802.05323), so cars can ignore messages from unknown senders, and a sender that misbehaves can be blocked. But a valid signature only tells you who is allowed to talk, not that they're telling the truth. So a car should also check the message against its own cameras and what other cars are saying. My simulation doesn't test attacks yet.

China is already ahead here. Carmakers there delivered [344,000 passenger cars](https://en.cae.cn/cae/html/en/col2005/2026-11/02/20261102100852346372942_1.html) with this tech built in during the first half of 2026, though that's still only about 4% of the market.

So we have the tech for a car to share data in a limited space around it. I call that space its **bubble**, and the industry is slowly heading towards it.

### The cluster

When cars are close enough for their bubbles to overlap, they form a **cluster**.

```mermaid
flowchart LR
    subgraph Cluster
        A((Car A)) <--> B((Car B))
        B <--> C((Car C))
        A <--> C
    end
    D((Car D)) -. joins when close .-> C
```

Say 12 cars are heading down a highway, and the first one brakes hard. Without a network, each driver reacts only after seeing the brake lights in front, so the delay adds up all the way back. In a cluster, every car that can hear the first one knows at the same moment, and they all slow down together.

What if a car leaves or joins? Nothing breaks, because:

- **There's no leader.** Nobody leaving can bring the cluster down.
- **There's no sign-up.** A car is in the cluster because it can be heard. Once it's out of range, it's out.
- **Every car keeps its own picture.** If a neighbour goes quiet, the car stops counting on it and keeps a bigger gap.

It's less like a team with a captain, and more like people walking in a crowd.

### The road

One road can have many clusters. Towers along the road can connect them and give a continuous, live picture of that road. So the road is the next layer up: it carries news between clusters that are too far apart to hear each other.

```mermaid
flowchart TB
    R[Road network] <--> T1[Tower]
    R <--> T2[Tower]
    T1 <--> C1((Cluster 1))
    T2 <--> C2((Cluster 2))
    T2 <--> C3((Cluster 3))
```

In the simulation, when a car near a tower notices a blocked road, the tower picks it up and tells the other cars. The ones going that way look for another route.

### The city

Merge all the roads together and we get a city or region network. Authorities can use it to monitor the health of the traffic and the roads.

```mermaid
flowchart TB
    City[City network]
    City <--> R1[Road 1]
    City <--> R2[Road 2]
    City <--> R3[Road 3]
    R1 <--> C1((Clusters))
    R2 <--> C2((Clusters))
    R3 <--> C3((Clusters))
```

### The junction

This is where the router comes back. A router connects different networks, and when a packet arrives, the router decides where it goes next.

Here it's different. A junction is just two or more roads crossing, and a car moves from one road to another. The car already knows its way. The only question is **who goes first**.

Today, traffic lights answer that by giving each road a turn. But a light can stay green for an empty road while others wait, so it's less efficient when every car can talk.

**My first idea** was to let the cars decide. When their bubbles overlap, they share position and arrival time, and agree on who crosses first. But if two cars hear slightly different things, they could come to different answers. That felt too unpredictable, open to errors, and it left no clear record of why something happened.

**So the alternative is a junction box.** It sits at the junction like a traffic light, but it's smart enough to decide and keep a clear record.

```mermaid
flowchart LR
    A((Car from left)) -- "I'm coming" --> J[Junction box]
    B((Car from right)) -- "I'm coming" --> J
    J -- "you go first" --> A
    J -- "you go next" --> B
    J --> L[(Log of every decision)]
```

> **What does the box look at?** Each car's temporary ID, position, speed and arrival time, where it wants to go, whether it's an emergency vehicle, and whether there's room on the road it's heading into.

**To be honest, the box isn't proven better yet.** I tested both on the same 35 trips. With a working radio, the trip times were identical. With 30% of the messages lost, both were equally slow. But in the simulation the cars already share one booking list, so it can't show the disagreements I'm worried about. For now, the box is a design choice for clear decisions and clear records, not for speed.

**And who's responsible if the box makes a wrong call?** The city that runs it, the company that built it, or the carmaker? I don't know yet. But at least the log can show what the box knew and what it decided, and that's a start.

### Putting it all together

Say there's an accident a few km ahead of you:

```mermaid
flowchart LR
    A[Accident] --> B[Cars nearby sense it]
    B --> C[Road network]
    C --> D[Cars heading that way]
    D --> E[Slow down or change route]
    C --> F[Authorities get an alert]
```

All of this happens in near real time, before you even see the jam.

## Edge cases

- **Traffic jams:** the network can delay a jam, but it can't create more road. Past a certain point, everything slows down, with or without it.
- **The radio dies:** the car uses its own cameras, keeps a bigger gap, and stops to look at junctions. If the junction box doesn't answer, that means stop, never go.
- **Changing the route mid-drive:** you can change the destination or add a stop, and the car plans again from where it is.
- **"Drive faster":** you can ask, and the car decides what's possible. In the simulation it goes a little over the limit at most, and never faster than the vehicle can. It's a simple feature to explore what happens when someone is suddenly in a hurry.
- **Human drivers nearby:** they have no radio, so the cars around them have to be more careful. This is still the weakest part of the protocol.

## The journey

Most of the thinking happened before I started keeping a record, so this is the short version.

Once I'd designed the protocol, I used AI (Claude) to build a simulation to test it. It has 6 made-up cities, each with its own road tiers. Highways connect the cities, and bypasses connect the highways.

Everything worked while the traffic was bearable. But I have this instinct to try the worst case, so I kept adding cars.

The metric was **vehicles per lane per kilometre**, which is basically how packed a road is. Once traffic stayed above a certain level for long enough, jams grew and the whole network slowed down.

That gave me the idea of using a real city. I picked Bhubaneswar because I was living there, and I knew its choke points and how its traffic feels.

Honestly, the results weren't up to my expectations. Maybe it's the protocol, maybe it's the simulation, probably a bit of both.

## The results

Everything here is compared with the same trips driven entirely by humans, with today's traffic lights.

| Situation | Trip time |
|---|---|
| No human drivers, normal traffic | **about 10% faster** |
| No human drivers, heavy traffic, lights kept | about 9% faster |
| No human drivers, heavy traffic, no lights | about the same |
| Most drivers still human, lights kept | almost no change |
| Most drivers still human, network cars extra careful | up to 18% slower |
| Every two-wheeler ridden by a human | about 3% faster |
| All human drivers, but smarter traffic lights | about 6% faster |
| Some radio messages lost | about 15% slower |
| Radio completely down | about 26% slower |

How packed can a highway get before it slows down?

| Who's driving | Cars per lane per km |
|---|---|
| Humans | 15 |
| Self-driving, no network | 20 |
| Self-driving, on the network | **35** |

With trucks in the mix, the network's 35 drops to 25.

- **The good part:** a highway can carry about twice as many cars before it slows down.
- **The bad part:** in a city the gain is small, smarter lights alone get you more than half of it, and the network depends heavily on its radio.
- **What I can't say yet:** whether it's safer. There were too few crashes in the tests to tell.

## What's next

Right now, the network spots a jam only once it has formed. The internet has a better trick: when it gets congested, senders slow down before things get worse.

Roads could do the same. A busy junction could say "I'm filling up" a few km early, and the cars heading there would ease off a little. Nobody has to leave their road, they just arrive a bit more spread out. And since nobody is sent on a detour, the small local roads don't fill up with traffic that shouldn't be there.

This isn't built or tested yet. The other two things to work on are making cars less overcautious around human drivers, and handling a dead radio better.

## So, is it useful?

This protocol is made for fully autonomous traffic, and today only a small share of vehicles drive themselves. Maybe someday, when a new city is built with this in mind, it could be considered.

By today's standards, I think closed places like campuses and airports could benefit first, because every vehicle there can be on the network from day one.

You're free to add your own city, or any city you like, and see how well it holds up. If you find something I missed, that's exactly why this is open.

## See it yourself

- [Live simulation](https://claude.ai/artifact/6fvxb2UVigeCwqKABnQHak): Bhubaneswar on its real roads, plus the 6 made-up cities
- [Test results](https://claude.ai/artifact/Ahk3t8tfr3P3v93mrA7Apv): every number behind the tables above
- [Connected traffic systems](https://claude.ai/artifact/SVZqP9ErTH1hwTX3BUbtf8): what happened when others tried this
