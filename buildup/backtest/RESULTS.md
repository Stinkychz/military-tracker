# Does the buildup method predict force? Results, 2026-12-26

**Short answer:** it ranks situations better than chance, but it is only modestly better than quoting the average, and with 63 cases that edge could still be luck.

## Test 1: 63 past buildups, 1990-2026 (36 US, 27 other), 173 assessments
Rule and scoring were frozen in PROTOCOL.md before any case was coded. Force followed within 90 days in 24 of 63 cases.

| | Method | Always quoting the average |
|---|---|---|
| Error score (Brier, lower is better, each case equal weight) | 0.200 | 0.236 |
| Ranking (AUC, 0.5 = coin flip) | 0.71 (US 0.79, others 0.56) | 0.50 |

- The improvement's 95% interval runs from slightly worse (-0.015) to clearly better (+0.087).
- Calling anything at 50% or more "force": 26 right, 24 false alarms; 25 assessments where force came were missed, 98 correct "no" calls. That is 124 of 173 right; always saying "no" gets 122.
- 30-day forecasts: no better than the average. Not used.
- Weights learned from the data did worse than the fixed rule (0.212), so the fixed rule stands.

| Method said | Came true |
|---|---|
| under 30% | 13 of 86 (15%) |
| 30-50% | 12 of 37 (32%) |
| 50-70% | 11 of 28 (39%) |
| over 70% | 15 of 22 (68%) |

The raw numbers run too high at the top, so the map shows the "came true" rates. These bands were set after seeing results; checked with each case left out in turn they still beat the average, by less (0.217 against 0.236).

## Signals: how often force followed within 90 days, with and without
Ultimatum 63% v 20%. Same attacker struck the target in the past year 61% v 21%. Formal authorisation 56% v 25%. Tankers or bombers sent forward 44% v 26%.
Evacuation 38% v 27%. 3,000+ ground troops 35% v 27%. Two carriers or equivalent 30% v 29%. Denials 25% v 32%.
Forces moving says less than words and recent history. Each is a simple comparison on overlapping assessments, not proof of cause.

## Notable errors
False alarms: Haiti 1994, Iraq Oct 1994, Iraq Sep 1996, Serbia Oct 1998, Syria 2013, Turkey-Syria 1998. Iraq 1990 counts as one because war came after the 90-day window.
Missed on at least one date: Georgia 2008, Libya 2011, ISIS 2014, Karabakh 2020, Ukraine 2021-22, Houthis 2023-24, India-Pakistan 2025, Iran 2025.

## Test 2: datasets coded by academics (base rates only, not a test of the rule)
- International Crisis Behavior v14, 1918-2017: of 75 crises set off by a non-violent military act, 49% saw some violence, 25% serious clashes or war, 8% full war.
- Militarized Interstate Disputes v5.01, 1992-2014: of 241 disputes opening with a show of force, alert or mobilisation, 10% saw an attack, clash or seizure of territory within 90 days.
The average depends heavily on how serious the situation already is. The buildups in Test 1 are the prominent ones, so their average is probably too high for minor movements.

## Weaknesses
- Cases were picked and coded knowing how they ended. Some signals rest on memory and are marked unconfirmed. Dropping the 15 low-confidence cases did not remove the edge (0.172 against 0.209).
- Several merge and outcome rulings could flip cases, such as Iran 2007, Iran 2019-20, Bosnia 1995 and Iran/Hezbollah 2023.
- Few cases, several about the same countries, so they are not fully independent.

Files: cases/ (every coding with sources), predictions.csv, method.json (weights and display rates), scripts/.
Dataset copies: github.com/CenterForPeaceAndSecurityStudies/ICBEdataset.
