# Forecast scorecard: rules set before any forecast came due (2026-12-27)
**Saving.** The first recording of each UTC day saves that day's odds as published, on the `forecasts` branch, one file a day. Nothing saved is ever edited: scorecard.mjs only adds. Each file holds the SHA-256 of the file before it, so a changed or missing day breaks the chain, and the page says so. A situation with no odds that day is listed as having none.

**Waiting.** A forecast covers the 90 days after its own day. It is scored only after all 90 have passed and UCDP's records reach the last of them, even if the answer was clear sooner. Scoring early would count only the quick outcomes. UCDP publishes about three weeks after a month ends. Each forecast is scored once, on the records available then.

**What is scored, by the same records for every forecast:**
| Kind | Question | Answer |
|---|---|---|
| War | Which of the four bands? | UCDP deaths in the 90 days, against the band edges fixed on the day of the forecast |
| Tension | A deadly clash, or not? | Any UCDP death in fighting between the named governments |
| Buildup (Cuba) | Force used, or not? | Any UCDP death in fighting between the US and Cuba |

Not scored: incidents without deaths, and which kind of attack or settlement Cuba sees. No free record answers those without a person judging.

**Force that killed nobody.** UCDP doesn't list it. An entry in seen.json, with a public source, can say force was used (Cuba), or that a clash was deadly (tensions). It can only add an event the records missed, never remove one. It must be in place before the forecast is scored.

**Voids.** If the list of fighting pairs behind a situation changed after the forecast, or the situation left the map, that forecast is void and is counted as void in public.

**Numbers shown.**
- Top pick right: how often the likeliest outcome happened.
- Error: the sum over outcomes of (stated chance minus what happened) squared. 0 is perfect, 2 is the worst.
- Usual error: the same sum if the site had always quoted the usual shares, saved with each forecast. The method earns its place only if its error is lower.
- Separate periods: daily forecasts of one situation overlap almost completely, so 90 of them are about one test. This counts non-overlapping 90-day periods.

Usual shares: wars 29, 21, 37 and 12% (18,638 past months; nearly stops, eases, same, much worse); a deadly clash 8% (4,221 past months); US force after a buildup 33% (12 of 36).
Changing a rule needs a dated line here, and it applies only to forecasts saved after it.

**2026-12-27, for forecasts saved from now on.** Wars also carry the chance that an attack which kills someone happens in the next 30 days. The answer is yes if UCDP records a death between the named sides in the 30 days after the forecast's day. It is scored at the same time as the 90-day bands, kept apart from their totals, and compared with always quoting 65% (19,031 past months).
