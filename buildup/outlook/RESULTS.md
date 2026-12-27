# Likely outcomes: what is tested and what is not, 2026-12-26
Error is the Brier sum over all outcomes. Lower is better.

| Kind | Tested on | This method | Quoting the usual shares |
|---|---|---|---|
| War under way, first method | 8,500 forecasts, 2012-2025, trained on earlier years | **0.608** | 0.727 |
| Tension between states | 1,722 forecasts, 2005-2014, trained on earlier years | **0.422** | 0.545 |
| US buildup (Cuba): force or not | see ../backtest/RESULTS-v2.md | tested | |
| US buildup (Cuba): which kind | not tested | base rate only | |

War gain: 95% interval 0.097 to 0.142. Tension gain: 0.078 to 0.164.

## Is a stated chance right? (top pick, wars)
| Said about | Came true | Forecasts |
|---|---|---|
| 36% | 34% | 1,380 |
| 45% | 43% | 2,150 |
| 56% | 59% | 3,542 |
| 64% | 59% | 673 |
| 78% | 74% | 755 |

## The war odds now use five years of history. Live since 2026-12-27
Rules written first: PROTOCOL-history.md. Chosen on 2003 to 2010, then tested once on 9,172 forecasts for 132 conflicts, 2012 to August 2026, with records as late as they really are and a refit every January.

| Method | Error | Top pick right |
|---|---|---|
| First method | 0.590 | 53.6% |
| **Longer history, nearby fighting, average of two models** | **0.580** | 54.3% |

Gain 0.010, 95% interval 0.006 to 0.014, and better in 14 of 15 years (worse in 2021). It is a small gain: the odds are a little better, not much better. Its stated chances are closer to what happened (average miss 0.9 points against 1.6).

| Said about | Came true | Forecasts |
|---|---|---|
| 36% | 34% | 1,650 |
| 45% | 42% | 2,070 |
| 55% | 53% | 1,742 |
| 65% | 63% | 1,780 |
| 77% | 78% | 1,930 |

New terms: deaths over 2 and 5 years, the deadliest 90 days of five years, how much months swing, the change from the 90 days before, the war's age, and other deaths in the same country. `model.json` is made by `model-test/export.py` from UCDP's files; `history.json` holds the days before November 2025. If the history is missing, the first method is used.

## The chance that attacks continue. Live for 30 days since 2026-12-27
Rules written first: PROTOCOL-attacks.md. Same 9,172 forecasts. The question is whether an attack that kills someone is recorded, because no long record of harmless attacks exists. Error is on the same 0 to 2 scale.

| Question | Method | Share by recent activity | Overall share | Verdict |
|---|---|---|---|---|
| A deadly attack within 30 days | **0.262** | 0.281 | 0.429 | live: gain 0.014 to 0.025, every band within 5 points |
| A deadly attack within 90 days | 0.181 | 0.194 | 0.284 | not live: said 35%, came true 42% |
| Deadly attacks on 8 or more of 30 days | 0.144 | 0.240 | 0.357 | not live: said 45%, came true 39% |

Knowing whether a deadly attack happened in the last 30 days cuts the 30-day error to 0.248, but it was 9 points off in one band and history's list is fuller than ours, so it is not used.

## Does news fill the weeks the death records miss? Tested 2026-12-27, and no
Rules written first: PROTOCOL-news.md. 9,172 forecasts for 132 conflicts, 2012 to August 2026, with the records 1 to 2 months old as they are in real use. News is GDELT's daily count of assaults, fights and mass violence by country.

| Method | Error |
|---|---|
| Live method, records 1 to 2 months old | **0.599** |
| Same method refitted on old records | 0.608 |
| Refitted, plus news since the last record | 0.604 |
| Usual shares | 0.722 |

News made the refitted method better (gain 0.004, 95% interval 0.001 to 0.007), but the result was still worse than the live method (by 0.005, interval 0.000 to 0.010). By the rules it stays out. In the 166 cases where the live method expected calm while news of fighting had at least doubled, news did better (0.634 against 0.647), too little to count on.

**What the delay costs.** With records complete to the day, the live method's error is 0.583 and its top pick is right 54% of the time. With real delays it is 0.599 and 53%. So filling the gap perfectly could gain only about 0.016.

**Iran and Yemen, December 2026.** Their share of world news events about fighting was lower in December than in September to November (Iran 0.73 times, Yemen 0.62 times), so news would not have raised either. Iran's record shows many attacks and few deaths: 27 in the US and Israeli war with Iran since September 1. The page now says "few battle deaths, though attacks are still reported" instead of "fighting nearly stops".

## Limits
- War odds know only recorded deaths, up to the end of the latest month UCDP has published, 3 to 8 weeks ago. They don't know about truces, talks or offensives. No formal ceasefire odds are given.
- History used final death records; the live odds use early ones, which are usually lower.
- Situations on the map can group several UCDP conflicts; the test used single ones.
- Tension odds rest on one number, the time since force was last used. When they said "no force" about 60% of the time, it came true 46%. The records end in 2014, so later dates are entered by hand. Russia and NATO are treated as one pair, though the test used pairs of countries.
- US strikes on boats have no odds.

## How the US buildups ended (Claude's reading of the case notes)
- Strikes only: Iraq 1993, Bosnia 1995, Iraq 1998, Serbia 1999, Libya 2011, ISIS 2014, Iranian Guard sites 2023, Houthis 2024, Iran 2025, Iran 2026.
- Raid: Venezuela 2025-26 (after 90 days). Ground campaign: Iraq 1990-91 (after 90 days), Afghanistan 2001, Iraq 2003.
- Deal or the target gave way in 90 days: Iraq 1992, Somalia 1993, Haiti 1994, Iraq 1994, Serbia 1998, Liberia 2003, Syria 2013.
- Forces went home: Iraq 1995, China 1996, Iraq 1996, North Korea 2010 (twice), Iran and Yemen 2015, Cuba May 2026.
- Still dragging on after 90 days: Iraq 1990, Iraq 1997, North Korea 2003, Iran 2007, Iran 2012, North Korea 2017, Iran 2019, Russia 2022, Iran 2024, Venezuela 2025.
One is added to each count, so nothing is given a zero chance.
