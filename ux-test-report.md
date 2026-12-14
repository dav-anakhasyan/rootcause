# UX test report: RootCause (local run, 14 Dec 2026)

Run on http://localhost:5173 (local in-memory data, live site not touched).
Persona checks were done by one tester (Claude) acting each role. Students' answers were scripted, not human.

## What was tested

| Role | What was done | Result |
|---|---|---|
| Teacher (adult, low tech) | Created account `test-teacher-anna`, class "9A Algebra" (Algebra foundations), read class page | Works. Re-teach advice, groups and table are clear |
| Student 15, phone (375px) | Joined by code, typed name, took the test (15 questions), read diagnosis | Works. Sent to class |
| Students Leo, Sara, Pablo (scripted answers) | Same join and test flow | All four in the class table, groups updated |
| Student 19, university | Linear Algebra diagnostic without a class (15 questions) | Works. Diagnosis shown |
| Judge, 3 minutes | Landing page at desktop size | Headline, subject choice and example image visible in about 10 seconds |
| Non-native reader (Russian) | Landing, How it works, Notes | Mostly understandable; method section has heavy jargon |

## Findings

| ID | Severity | Where | Problem | Evidence |
|---|---|---|---|---|
| F1 | Medium | Landing vs quiz | Landing says "about ten questions", quiz says "Question N of at most 15", and How it works says 15 | Landing text; quiz header |
| F2 | Medium | Report, "Your map of topics" | Percentages (2%, 7%) next to topics are not explained for a 15-year-old; "How sure" and "estimated mastery" are different words for different numbers | Report text for Mia |
| F3 | Low | Quiz, mobile 375px | "How sure we are" label wraps awkwardly next to the bar | Screenshot |
| F4 | Low | Quiz, mobile 375px | Topic map is a sideways scroll region; cards are cut at the right edge ("Slope & linear g") | Screenshot; region label "scroll sideways to see all" |
| F5 | Low | How it works | Dense method text with terms like DINA, Bayesian inference, information gain in bits. Formulas are hidden under "Show the maths", which helps | Page text |
| F6 | Info | Landing for a student in a class | Shows "You're in class 9A Algebra as Pablo" with Start test and Leave class | Landing text |
| F7 | Medium | Teacher class table | One row per name. Pablo, Sara and Leo each took the test twice in the run, and the table showed 8 rows for 11 saved results. Two real students with the same name would be merged into one row, with no warning | API `list-class` returned 11 submissions; table "Students · 9" |

## What works well

- Student flow is short: class code or invite link, name, start. No sign-up.
- Teacher gets one clear next step ("Re-teach Negative numbers first") and groups to teach together.
- Notes page states honestly that text goes to Google's AI and what Google may do with it.
- The landing gives a demo student for a judge who has three minutes.

## Checks run in the second round

Local dev server, local in-memory data. Teacher `test-teacher-anna`, class 9A Algebra (code CNM-VAR), 9 students.

| Check | Result |
|---|---|
| axe-core 4.10.2 (injected from CDN, not added to the project) on landing, How it works, Your notes, teacher page, join page, quiz first screen, diagnosis report | 0 violations on every page. Teacher page: 48 rules passed. Automated scans miss many problems, so this is not a full accessibility audit |
| Keyboard, landing | Tab goes logo, then "Your notes", then "For teachers" in order. Focus ring is a visible 2px outline. Not checked: the Tab order past "For teachers" (How it works, Start diagnostic, and the rest of the page) |
| Keyboard, quiz | Enter starts the test. Enter selects an answer. After answering, focus moves to "Next question". Not checked: the teacher page by keyboard alone |
| Width sweep, no sideways scroll on the whole page | 375, 768, 1024, 1280 and 1440 px on landing, How it works, Your notes, diagnosis report, teacher page: 0 px overflow on each |
| Teacher page on phone (375px) | Sign-in state, "Old way: paste student codes" opens and its text is readable |
| Teacher page on desktop, Students section | Collapsed by default to "Students · 9" with a short hint. Opens to the table with filters All / Fractions / Negative numbers and sort buttons |
| "Show the maths" on How it works | Opens one block at a time, formulas render (11 KaTeX blocks on the page) |
| Wrong password at teacher login | Shows "Wrong username or password." and a link to "Create one". Correct password logs in |
| Console on a fresh landing load (dev server) | 0 errors, 0 warnings. The 401 responses in the log came from earlier page loads: one from the wrong-password test and the logged-out account check. Each one was not traced separately |
| Timing, live site, one sample | DOMContentLoaded about 0.3 s, load event about 0.3 s. LCP and CLS were not captured: the browser pane did not report those entries on either the dev server or the live site. INP was not measured |

## Still not covered

- No real users. Scripted answers do not show confusion, hesitation or reading difficulty. A parent, a 45-year-old teacher and a 15-year-old need to try it.
- LCP, CLS and INP need a measurement from a normal browser (Chrome DevTools, Lighthouse) on the live site.
- Test accounts exist only in local memory and disappear when the dev server restarts.
- The live Blob store was not used in this round.

## Status after fixes

| ID | Status |
|---|---|
| F1 | Fixed: landing now says "up to 15 questions", matching the quiz |
| F2 | Partly: the caption under "Your map of topics" already explains the %. The "How sure" bar and the topic % are still different numbers. Not changed |
| F3 | Fixed: "How sure we are" no longer wraps |
| F4 | Left as is: the topic map scrolls sideways on phones by design, and the region is labelled for screen readers |
| F5 | Not changed: the method text is still dense. Shortening it is a wording decision for the author |
| F6 | Info only, not changed |
| F7 | Clarified, not changed in behaviour: the teacher page now says one row per name and newest result wins. Two students with the same name still share a row. A real fix needs a student ID |
