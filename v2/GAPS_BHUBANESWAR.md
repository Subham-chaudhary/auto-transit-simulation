# Gaps found in Bhubaneswar (live version 11), 25 December 2026. Fixed since (version 13): only 58 junctions have lights (was ~2,000), spawn and lane-change crashes. The rest is open.
1. Traffic builds up: at Realistic (.35) vehicles in jams 32% -> 41% over 2 h, trips finished per 20 min 18,050 -> 13,840; at Rush hour 42% -> 54%. Worst: Rasulgarh, Palasuni, Hanspal, Kesora, Sai Mandir.
2. Buses: on time 43% after 1 h, 8.6 min late on average. 47 of 124 directions cross their own path. 87 have over 4 km without a mapped stop (route 16: 14 km). 59 of 207 mapped stop names unserved.
3. Setting the clock to 02:00 leaves about 107 buses running; going back adds more (231).
4. Search cannot find Jagamara, Dhauli, Trident, CET, Forest Park, Kalinga Stadium, Mukteswar, Saheed Nagar, Raj Bhavan. Spelling "jagmara" fails too.
5. Drive myself: first says "Keep going for 16.6 km" though a turn comes soon.
6. 59% of main road length has no name. Highway limits are 80 to 100 km/h: raised by realcity.js MIN.
7. Trips, network against human drivers with lights (s): KIIT-Airport 1477/2150, Rasulgarh-AIIMS 1527/1952, Baramunda-Patia 1419/2231, Infocity-Station 1121/1508, ITER-Patia .35 3055/2065, .36 2180/2483. 30% radio loss 1757, 0 crashes. One run each.
Tests: gap1.js gap2.js gap3.js t_gaps_ui.js. Uncommitted before this: map packed inside the page (page2.html, build2.sh).
