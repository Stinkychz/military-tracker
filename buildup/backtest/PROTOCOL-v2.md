# Method 2 protocol (frozen 2026-12-26 before any news feature or size score was compared with an outcome)

## Why
Method 1 used yes/no signals: 10 tankers and 100 counted the same. Its signals were coded by Claude, knowing how the cases ended.

## Parts
1. **News score.** GDELT 1.0 daily event files (machine-coded from world news, no hindsight). For attacker A and target B, counts per 100,000 world events, over the last 7, 30 and 365 days, of: threats and ultimatums (CAMEO 13), military posture (15), coercion (17), force (18-20), demands (10), talks and diplomacy (03, 04, 05), all in both directions. Nothing dated after the assessment day.
2. **Force size score.** From counts, not yes/no: S = ln(1 + carriers + 0.5*amphibious groups) + ln(1 + (tankers + 2*bombers + fighters)/24) + ln(1 + troops who could enter/10,000). Forces reported present or under way by that day.
3. **Final odds** = logistic on news score and size score. Three numbers are fitted, no more.

## News model training
- Every Monday from 1993, the 25 directed country pairs with the highest share of A-to-B codes 13, 15, 17 in the last 30 days, with at least 3 such events.
- Outcome from datasets coded by academics: attack, clash, occupation, seizure or war (Militarized Interstate Disputes incidents 5.01, to 2014) or a state-against-state fatal event (UCDP GED 26.1), by A on B within 90 days.
- Choice of model (logistic or boosted trees) by comparing on 2003-2009 after training on 1993-2002. Then trained on 1993-2009. **2010 on is not touched until the end.**

## Tests, in order of weight
- T1: Monday pairs 2010 to 2014 (MID and UCDP). Compared with the average, and with "same pair fought in the last year".
- T2: the 63 buildups. News score alone, size alone, both, method 1, and the average. Each case left out in turn; for news only, cases from 2010 on, which its training never saw.
- Scores: Brier (main), AUC, calibration by band; 95% intervals by resampling whole cases.

## Rule for replacing method 1
Method 2 goes live only if its case-weighted Brier on T2 (left-out) is below both method 1's fixed rule (0.200) and the average (0.236). If it isn't, say so, and use only parts that pass.
Results are reported whatever they are.

## Known limits, stated in advance
Force sizes in part 2 are still written down by Claude from the 2026-12-26 case notes, by someone who knows the outcomes, though they are published numbers. Case selection is unchanged. GDELT miscodes many events and covers English-language news best.

---
# Amendment 1 (2026-12-26, written after the 2003-2009 development check, before T1 or T2 was run)
**The news score failed development.** Trained on 1993-2002 and checked on 2003-2009, it scored worse than quoting the average (Brier 0.071-0.076 against 0.062), and adding it to conflict history made that worse too. It is dropped.
**What worked instead:** one number, the time since A last used force on B. Brier 0.043, AUC 0.93.
So part 1 becomes the **track record score**: a logistic on ln(days since last force, at least 7, at most 9,999), trained on Monday pairs 1993-2009.
Part 2 (size) is unchanged. Part 3 gains the **words score**, because news counts could not replace it: method 1's own weights for deadline, evacuation, authorisation, denial, talks and nuclear. Its "recent strike" signal is dropped, being covered by the track record.
Final odds = logistic on track record, size and words: four fitted numbers, ridge-penalised (C = 1 on standardised scores, not tuned).
T1 now compares the track record score with the average and with "fought last year". T2 compares each part alone, all together, method 1 and the average. The replacement rule is unchanged.
Force dates before 1993 come from MID disputes 5.0 (use of force or war), 1993-2014 from MID incidents, later from UCDP, plus a short published list of post-2014 strikes the two miss (extra-force.json).
Fixed before T2 ran: where a case's coding records a strike on the same target in the past 12 months that the datasets lack, days since last force is set to at most 180. NATO cases count as US. Non-state targets use their country (Taliban AFG, Houthis YEM, ISIS IRQ, Aidid SOM, Bosnian Serbs BIH, Syrian Kurds SYR); Iraqi federal forces against Kirkuk has no country pair, so it relies on the coding alone.

---
# Result and Amendment 2 (2026-12-26, after T1 and T2)
T1 passed: track record 0.041 against 0.073 for the average, on 6,200 untouched assessments. **T2 failed the replacement rule**: all three scores together 0.205, method 1 0.200, average 0.236. Size alone 0.239, no better than the average.
New test, T3, to get many more standoffs coded by outsiders: every MID incident 1993-2014 in which A threatens or shows force against B (actions 1-10) and is not itself force. Assess that day; force by A on B in the next 90 days.
Features: track record (A on B), the same for B on A, and what academics coded in the last 60 days: number of threats, shows of force, and alerts or mobilisations by A, and hostile acts by B. Logistic, trained to 2004, tested 2005 to September 2014.
A feature group is kept only if it lowers Brier in 2005-2014. Weights that survive are then checked on T2 as they are, without refitting.

---
# Result and Amendment 3 (2026-12-26, after T3)
T3 kept: time since A last hit B, threats in 60 days, alerts or mobilisations in 60 days. Dropped: shows of force, B's record, B's acts (no gain in 2005-2014). Held-out Brier 0.132 against 0.179 for the average.
Applied to the 63 buildups with no refitting: 0.202, level with method 1 (0.200). The plain average of the two methods scores 0.190. That average was tried after seeing the other T2 results, so it is exploratory; it has no fitted weight.
Last check, T4: can GDELT's threat counts (last 30 days, share of world news) stand in for the academics' threat coding, so that nobody has to read news? Same train and test years as T3. Used live only if it lowers Brier against track record plus alerts alone.
