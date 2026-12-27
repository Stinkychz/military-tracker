# Does news since the last death records improve the war odds? Rules written 2026-12-27, before any news was joined to outcomes
**Result: failed, not live. See RESULTS.md.**

**Problem.** UCDP's records reach us 3 to 8 weeks late. On December 27, 2026 the odds know nothing after November 30.

**Data.** GDELT 1.0 (free, no key, a file a day): events with root code 18 (assault), 19 (fight) or 20 (mass violence), by the country where they happened, as a share of all events that day. A war's country is where most of its recorded events were in its last known year. GDELT failed earlier as a stand-in for threats (../backtest/RESULTS-v2.md); this is a different use, so a new test is fair.
Wikipedia's daily events pages were the other candidate, but it answers "too many requests" from here, so they are left out for now.

**Rows.** As in PROTOCOL.md A: 1st of each month, conflicts with 25 or more deaths in the last known year, same four outcomes. The records' lag is drawn from the real pattern: the last known day is the end of the month before last, or of the last month (21 to 60 days), alternating by month.

**Models.** V0: the live model. V1: the same terms refitted on the real lags. V2: V1 plus news. News terms allowed: ln of (share since the last known day / share over the last 90 known days), its size limited to ln 8, and the same term times "few recent deaths" and "many recent deaths". Chosen on fits to 2004, checked on 2005-2010. Nothing else is tried after the test years are opened.

**Test, once.** Fit on 1991-2010. Forecast 2012 to August 2026. Error: Brier sum. V2 goes live only if its error is below V0's and V1's, with the 95% interval of its gain over V0 (resampling whole conflicts) above zero, and if it is no worse in the rows that matter most: V0's top pick is "stops" or "eases" while the news share has at least doubled. If only V1 beats V0 that way, V1 goes live. Otherwise nothing changes and the page keeps its warning.
