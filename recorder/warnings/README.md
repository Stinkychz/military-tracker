# Is my area at risk?

For people who live in Ukraine, Russia, Cuba or the United States. It gives a chance or a level for a whole region, what changed, and official alerts and advice. It is not an alert service.

## Limits kept on purpose

- Regions, provinces and counties only. No power, water, fuel, hospital or other civilian site is named or pinned, and nothing is ranked by how useful it would be to attack.
- No weak points, defence gaps, weapons to use or damage estimates. No positions of troops, launchers or air defence units.
- An estimate is never worded as knowledge of a plan. Missing data is shown as "no estimate", never as calm.

## Ukraine and Russia

`areas.json` gives for each region `p`, the chance that at least one recorded attack kills civilians there within 30 days. It is the weighted share of past months in which that happened, moved up or down together so that the last 12 months' forecasts add up to what then happened. Source: UCDP, monthly. The record for Russia fills up months late, so its last months are left out (`record.RU.dataTo`), and after 8 months without usable data there is no estimate.

`backtest.mjs` replays July 2025 and later with only what was known at the time (Ukraine one month behind, Russia five). Error is the mean squared distance, lower is better.

| | Forecasts | Error | Same chance everywhere | Repeat the last known month |
|---|---|---|---|---|
| Ukraine, to November 2026 | 459 | 0.125 | 0.257 | 0.205 |
| Russia, to July 2026 | 1,079 | 0.035 | 0.067 | 0.049 |

The weights were chosen on earlier months only. The step that moves all chances up or down was added after a first look at the test showed chances running too low while attacks were growing, so the test is slightly kinder to it than a fresh one would be. Chances between 5 and 80% still ran a little low, most of all in Russia. UCDP counts only deaths it can source, so the true numbers are higher.

`red` counts days with a red alert, from the official alerts as published once a day by [Vadym Klymenko](https://github.com/Vadimkin/ukrainian-air-raid-sirens-dataset) (MIT). The next-day chance had an error of 0.144 against 0.256 for the same chance everywhere, on only 25 days in December 2026, and ran high for western regions. `named` counts days on which Russia's defence ministry named the region in its reports of drones shot down.

## Cuba and the United States

`data/warnings/places.json`, written by hand and dated. Whether the US uses force at all comes from `assessments.json`. Provinces have one of three levels of exposure if it does, and no percentage, because the few comparable cases can't be tested. US areas get words only: no attack by Cuba on US soil is in the record.

## Updating

`collect.mjs` runs with every recording, looks for new UCDP files once a day and for alerts every three hours. `history.json` is the starting record, from UCDP GED 26.1 and the 2026 candidate files. Map outlines (`site/geo/areas.json`) are from Natural Earth and the US Census, both public domain.
