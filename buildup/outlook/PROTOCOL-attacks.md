# Can the chance that attacks continue be forecast? Rules written 2026-12-27, before any fit
**Result: 30 days passed with method A and is live. 90 days and "8 or more days" failed. See RESULTS.md.**

**What history allows.** The only long, dated, worldwide list of attacks we may use is UCDP's, and it lists attacks that killed someone. Our own list of attacks, deadly or not, starts in November 2026. So the question that can be tested is "a deadly attack is recorded", not "any attack". The page must say so.

**Rows.** As in PROTOCOL-news.md: 1st of each month, wars with 25 or more deaths in the last known year, records 1 to 2 months old.

**Outcomes.** (1) At least one day with a recorded death in the next 30 days. (2) The same in the next 90 days. (3) At least 8 such days in the next 30.

**Method A.** Logistic model on late records only: days since the last deadly day, deadly days in the last 30, 90 and 365 known days, deaths in 90 and 365 days, government against government or not. **Method B.** A, plus whether a deadly attack happened in the 30 days before today. In history that fact comes from UCDP itself, which is more complete than our own list, so B is an upper limit.

**Compared with.** Simple rate 1: the share over all past rows. Simple rate 2: the share among past rows with as many deadly days in the last 90 known days (0, 1-2, 3-9, 10 or more).

**Test, once.** Refit each January, forecast 2012 to August 2026. An outcome goes live only if its error is below both simple rates, the 95% interval of the gain over rate 2 (resampling conflicts) is above zero, and stated chances are within 5 points of what happened in every band with 100 or more forecasts. B goes live only if A does and B beats A.
