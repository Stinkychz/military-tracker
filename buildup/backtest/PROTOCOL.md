# Buildup backtest protocol (frozen 2026-12-26, before any case was coded)

## Question
A state visibly moves forces toward a named target during a standoff. Does it use force on that target's territory, waters or forces?

## Case inclusion (outcome plays no part)
Publicly reported at the time: an EXTRA deployment aimed at a named target, at least one of: one more aircraft carrier or amphibious group; 10+ tankers,
bombers or 24+ fighters sent forward; 3,000+ ground troops moved. Same target and same standoff = one case. If the first standoff ended and forces went home, a later one is a new case.

## Assessment dates
T0 = first day public reporting showed the threshold was met. Assess at T0, T0+14 and T0+30 days. Skip a date if force was already used on or before it.
Only facts published on or before the assessment date may count.

## Signals (1 = publicly reported by that date, 0 = not found)
- air: 10+ tankers sent forward, or bombers sent forward, for this standoff
- naval: 2+ carriers, or a carrier plus an amphibious group, within reach of the target
- ground: 3,000+ troops placed where they could enter the target
- deadline: leader or government set a dated or explicit "comply or we act" ultimatum
- evac: own embassy staff/families/citizens told to leave, or airspace/shipping closure tied to the standoff
- legal: legislature, UN, NATO or cabinet formally authorised force for this standoff
- recent: same attacker used force on the same target in the previous 12 months
- disavow: attacker's leadership publicly said it does not intend to attack, or that it is only an exercise/defensive
- talks: negotiations with a scheduled or ongoing meeting between the sides
- nuclear: target has nuclear weapons, or a treaty ally with nuclear weapons pledged to defend it

## Outcomes, counted from each assessment date
force30 / force90 = attacker carried out strikes, a raid, a forced landing or invasion against the target within 30 / 90 days. An unopposed, agreed entry is 0 (note it).

## Rule fixed in advance ("fixed rule")
log-odds = -1.4 (about 20%) + 0.7 air + 0.5 naval + 0.7 ground + 0.8 deadline + 0.8 evac + 0.8 legal + 0.8 recent - 0.7 disavow - 0.4 talks - 1.5 nuclear   -> probability of force90.

## Comparisons and scores
Compared with: (1) always saying the base rate, computed without the case being scored; (2) weights learned from the other cases (leave one case out, and train on earlier cases only).
Scores: Brier score (main), AUC, calibration by band, hits and misses at 50%. All assessment dates of one case are kept together. Results are reported whatever they are.

## Known weakness
The coders know how these cases ended, and famous cases are easier to remember. The large-dataset test (coded by outside academics) is the check on that.
