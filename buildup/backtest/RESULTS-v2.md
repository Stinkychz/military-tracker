# Method 2: what the history tests found, 2026-12-26
Error is the Brier score: 0 is perfect, and lower is better. Rules were written down first (PROTOCOL-v2.md, with three dated amendments).

| Test | New | First method | Usual rate |
|---|---|---|---|
| 735 threats, shows of force and alerts, 2005-2014, coded by academics, not used in training | **0.132** | not possible | 0.179 |
| 63 buildups, 1990-2026: record method alone, nothing fitted to them | 0.202 | 0.200 | 0.236 |
| 63 buildups: record method averaged with the first method (**this is what is live**) | **0.190** | 0.200 | 0.236 |
| 27 of those buildups since 2015, later than all training data: the average | **0.181** | 0.210 | 0.244 |

- Against the usual rate, the live average is better by 0.046 on the 63 (95% interval 0.005 to 0.086).
- Against the first method it is better by 0.010 (interval -0.015 to 0.039), so that gain **could still be luck**.
- The plan was to replace the first method only with one new method scoring under 0.200. The first design scored 0.205 and failed. The average was tried after seeing that, so its 63-case result is exploratory. It has no fitted weight.

## What helped
- **How recently this attacker last hit this target.** Alone it cut the error on 6,200 later country-pair weeks (2010-2014) from 0.073 to 0.041.
- **Public threats, and alerts or mobilisations**, in the past 60 days.

## What did not
- **Force size.** Counting carriers, aircraft and troops instead of yes/no scored 0.239 on the 63 buildups, no better than the usual rate (0.236). Big deployments often ended without force (Iraq 1994, China 1996), and small ones sometimes came before it.
- **Machine-read world news** (GDELT, 1990-2026, 5,096 files). Worse than quoting the usual rate in development, and no help as a stand-in for coded threats.
- **Shows of force** such as exercises and patrols, and what the target did.

## How the live odds matched what happened (63 buildups)
| Said | Assessments | Force followed |
|---|---|---|
| under 10% | 22 | 5% |
| 10-20% | 36 | 14% |
| 20-30% | 36 | 14% |
| 30-40% | 20 | 45% |
| 40-50% | 18 | 50% |
| 50-60% | 19 | 47% |
| 60-70% | 7 | 29% |
| over 70% | 15 | 73% |

At 50% or more it was right 22 times and wrong 19, and it missed 29 of the 51 assessments that force followed. It is a guide to risk, not a yes or no.

## Limits
- The 63 cases were chosen and coded by Claude knowing the outcomes. The academic test does not have that problem.
- The 63 overlap in time with the training data up to 2014. The 27 since 2015 do not.
- "Alerts or mobilisations" was fitted on academic coding and is fed by our own rules (method.json), which are not identical. The same goes for "threats".
- Force sizes (scripts/sizes.py) were written down by Claude from the case notes.
- Force before 1993 is dated by the end of the dispute, so gaps are approximate.

## Data
Militarized Interstate Disputes 5.0/5.01 (correlatesofwar.org), UCDP GED 26.1 and candidate events (ucdp.uu.se), GDELT 1.0 (gdeltproject.org). Scripts expect them under /tmp/lab and /tmp/g; the raw files are not copied here. Order: gdelt-one-file.sh, feats.py, labels.py, train.py, val.py, val2.py, t.py, t2.py, t3.py, t4.py, t5.py.
