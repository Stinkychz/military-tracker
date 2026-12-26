# Outlook protocol (frozen 2026-12-26, before any fit)
Aim: for every situation on the map, all outcomes over the next 90 days, adding to 100%.

**A. Fighting under way.** Every month from 1990, each UCDP state-based conflict with 25+ deaths in the past year. UCDP publishes about 8 weeks late, so features stop 56 days before the forecast date, in training too. base = deaths in the last 90 known days, at least 25. Deaths in the 90 days after the forecast date: under a tenth of base = nearly stops; a tenth to half = eases; half to double = about the same; over double = gets much worse. If the last 90 known days had under 5 deaths, "nearly stops" is worded "stays quiet".
Model: multinomial logistic on ln deaths 90 d, 30 d x3 and 365 d, share of the last 12 months with deaths, state-against-state or not. Trained on forecast dates to 2010-12, tested 2012-2025. Compared with always quoting the training shares. Used only if its Brier sum is lower; otherwise the shares are used.

**B. Tension between states.** Pairs of states that had a threat, show or alert (MID, 1993-2014) in the past 60 days, one row a month. Outcome, worst incident between them in 90 days: no force; force without deaths; 1-25 deaths; 26 or more. Model on ln days since either last used force on the other. Trained to 2004, tested 2005-2014, same rule for use.

**C. Buildups (Cuba).** Tested 90-day force odds, split by how the 63-case set's US cases went, one added to each count. The split is a base rate, not tested.

# Result and amendment (2026-12-26)
A passed: Brier sum 0.611 against 0.727 for the training shares, 8,500 forecasts 2012-2025 (95% interval of the gain 0.096 to 0.137). It is used.
B passed on Brier but rested on 2% of rows for "26 or more deaths" and gave that class odd weights, so the two deadly classes are merged. It also said "no force" too often when force was recent (said 61%, came true 46%), which the page must say.
MID ends in 2014, so the date of the last force after that is entered by hand with its source.

# Amendment 2 (2026-12-26)
The first war model stretched too far for unusual cases (it gave Ukraine 30% for "gets much worse"; that came true about 6% of the time for wars of that size). Three bend terms were added, chosen on 1990-2002 against 2004-2010 (0.561 against 0.576). "Gets much worse" is held at 30%, because above that it came true 25% of the time in 2004-2010. The 2012-2025 years had been seen once by then, so their second result is not fully blind.
