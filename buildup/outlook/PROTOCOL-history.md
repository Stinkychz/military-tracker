# Do longer history and nearby fighting improve the war odds? Rules written 2026-12-27, before any fit
**Result: passed, live since 2026-12-27. See RESULTS.md.**

**Rows, outcomes, lag, error.** As in PROTOCOL-news.md. Every model is refitted each January on rows whose 90-day outcome was already known.

**H0.** The live method, fitted on fresh records and used on late ones.

**New terms allowed.** Deaths over the last 2 and 5 years; the deadliest 90 days of the last 5 years against now; how much monthly deaths swing; the change from the 90 days before; years since the conflict's first death; deaths in the same country's other conflicts and in all violence there (UCDP types 1 to 3). Methods allowed: the same logistic model, gradient-boosted trees, or their average.

**Choice.** On forecasts for 2003 to 2010 only. One version goes on.

**Test, once.** Forecasts for 2012 to August 2026. It goes live only if its error is lower than H0's and the 95% interval of the gain (resampling whole conflicts) is above zero, and its stated chances are no further from what happened than H0's. These years were already used to test other methods, so a gain under 0.005 counts as no gain.
