# How serious a situation is (2026-12-26)
Odds say how likely something is. These say how serious it is. They are shown side by side and never mixed: nothing here changes an odds figure. The levels describe; they are not forecasts and have not been tested as forecasts. Rules: gravity.mjs.

**Buildups (Cuba), 1 to 5.** Three kinds of force can each reach the mark used in the history test: aircraft (10 tankers, 24 fighters or any bomber), ships (2 carriers, or 1 with a landing group), ground troops (3,000 placed to go in). None = 1, or 2 if smaller moves are seen. One = 3, two = 4, three = 5. Also 5 if force was used in the past year and any kind is at its mark.
How the 36 past US buildups in ../backtest/cases went, by most kinds reached at any check, and whether force followed within 90 days of the last check: none 2 of 8, one 5 of 16, two 4 of 9, three 1 of 3 (Iraq 1990 came later). So the level alone says little about whether force comes, which is why it stays out of the odds.
Tankers: 20 or more were reported in Iraq 1990 (32), Iraq 1998 (25), Serbia 1999 (29), Afghanistan 2001 (20) and Iran 2026 (28). Force followed all five, in Iraq 1991 after more than 90 days. All five also had carriers or bombers, and a missing number in quiet cases may only mean nobody published one.

**Wars, 1 to 5.** All deaths recorded by UCDP in the last 90 known days: fighting that involves a government, fights between armed groups, and attacks on civilians in the same country (`others` in config.json; near Lake Chad only the two jihadist groups, because other violence in Nigeria is separate). The odds and their scores still use only fighting that involves a government, as tested. The steps: 25, 250, 1,000 and 10,000 are the steps. Compared with the average 90 days over the nine months before.

Deaths reach the records 4 to 8 weeks late, so newer events can raise the level, never lower it (added 2026-12-27, after Iran read "Almost quiet" while ships were hit almost daily). Over the last 30 days, from conflict-events.json, ship-attacks.json and conflicts/latest.json:
- Any attack: at least 2.
- Attacks on 8 or more different days, one report of 250 or more killed, or a running blockade: at least 3.
- A blockade and attacks on 8 or more days: at least 4.

The highest applies, and the page says whether deaths or recent events set it. Attacks are found by words such as "struck" or "killed", so a stray report can count. Killed is the highest single report, never a sum, and running totals ("since ...") are skipped. A blockade is entered by hand in config.json with its source and stops counting 60 days after `checked`. The lists miss a lot outside the Gulf, so a low count of days is not proof of calm. A truce since the last death records does not show.
US boat strikes have no usable death records, so only reports set their level: any attack 2, 8 days 3.

**Tensions, 1 to 3.** Force in the past 30 days, the past year, or neither.

**How bad each Cuba outcome would be.** Deaths on all sides in the first 90 days, UCDP GED 26.1 and 2026 candidate files, best estimate, for past US operations whose deaths the records separate from other fighting:
- Strikes: Iraq 1993 none recorded, Iraq 1998 none recorded, Houthis 2024 73, Iran 2025 99 (mostly Israel's strikes), Iran 2026 3,546 (with Israel).
- Raid: Venezuela 2026, 81.
- Ground campaign: Panama 1989 842, Iraq 1991 21,295, Afghanistan 2001 2,760, Iraq 2003 7,927.
Left out because local fighting can't be separated: Bosnia 1995, Serbia 1999, Libya 2011, ISIS 2014. Early counts for recent cases are usually too low. None was fought in Cuba, so these are a scale, not a forecast.

**Normal for the pair.** With no force in n spells of 90 days, the usual chance is taken as 1 in n + 2.
