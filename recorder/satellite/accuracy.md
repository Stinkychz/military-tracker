# How good is the radar ship finder?

Checked on 26 December 2026 by comparing old radar passes with every ship that was broadcasting its position at that minute. Denmark and the United States publish those signals. The passes: Denmark on 12, 19 and 23 December 2026 (sea off Skagen, Kattegat), and Los Angeles and Long Beach on 11 September 2024.

| Length the ship broadcasts | Ships there | Found by radar |
| --- | --- | --- |
| 100 m or longer | 208 | 204 (98%) |
| 50 to 100 m | 54 | 54 (100%) |
| 25 to 50 m | 19 | 13 (68%) |
| under 25 m | 51 | 21 (41%) |

**Finds that may not be ships.** Of 328 finds of 50 m or longer, 264 (80%) matched a broadcasting ship: 82% off Skagen, 85% in the Kattegat, 68% off Los Angeles. The other 20% are a mix of ships that weren't broadcasting, ships the coast stations missed, and mistakes such as rocks and echoes. The radar can't say which, so 20% is the most that can be wrong, not a measured error rate. Shorter finds are less certain: 32 of 127 matched.

**What was left out first.** Before anything fixed was removed, 1,487 finds came out of these passes and most were wind turbines, platforms and rocks. Leaving out spots that also showed up on about ten older passes brought that to 455. The rule was set on the Skagen passes; the Kattegat and Los Angeles passes only tested it.

**Length** is off by about 20 m for a typical ship, and by more than a quarter for about one ship in four. It was fitted to 306 ships from these same passes and others nearby.

**Position.** Radar shows a moving ship away from its true place, along the satellite's track, by its speed towards the satellite times about 70 seconds. That is up to about 700 m at 20 knots.

## What this does not show

- These are waters with ordinary shipping. A warship built to reflect little radar may be missed more often. That has not been tested, because warships often don't broadcast.
- Other seas have more small wooden or fibreglass boats (Hormuz, the South China Sea), which is where most mistakes and misses would be.
- Water within 300 m of land is not searched, so ships in port are never counted.
- A wind farm or platform built in the past few weeks will look like ships until the next monthly look.

To repeat it: `python recorder/satellite/fixed.py --area kattegat --box=10.9,56.2,12.2,57.2 --before 2026-12-05 --out fixed`, then `python recorder/satellite/accuracy.py --area kattegat --day 2026-12-19 --fixed fixed --out checks`.
