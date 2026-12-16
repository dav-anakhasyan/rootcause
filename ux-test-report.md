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

## Live site run (rootcause-seven.vercel.app), 14 Dec 2026

Approved by David. Test data was named QA and removed at the end.

| Role | What was done | Result |
|---|---|---|
| Teacher (adult, low tech) | Created account `qa-teacher-linda`, class "QA Test 9B Algebra" (Algebra foundations) | Works. Class code shown with copy buttons |
| Teacher login | Wrong password, then correct password | Wrong: "Wrong username or password." with a link to create an account. Correct: signed in |
| Student 15, phone (375px) | Joined by code, typed name, took the test (14 questions) | Works. Sent to class, diagnosis shown |
| Student 19, university | No class, Linear Algebra test (15 questions) | Works. Diagnosis: 2 gaps (Vectors & linear combinations, Dot product) |
| Student 12, with a parent on desktop | Joined by code, took the test (15 questions) | Works. Same two gaps as the 15-year-old |
| Teacher view | Class table, groups, root gap advice | Correct: "Re-teach Negative numbers first", Fractions second, both students in both groups |

Answers in the tests were chosen by a script (DOM clicks on the real answer buttons), not by a human. A parent helping a child was not played by a person.

### Problems found on the live site

| ID | Severity | Problem | Evidence |
|---|---|---|---|
| L1 | High | "Remove class" hides the class from the teacher but leaves its files in storage: `classes/{code}/meta.json` and the `s/` folder with every student's answers stay in the Blob store. The removed class is gone from the teacher's list, so the teacher cannot see or undo it | After Remove class, Vercel Blob still listed `classes/XTNR5U/` with `meta.json` and `s/` |
| L2 | Medium | There is no way for a teacher to delete their own account. Cleaning up the test account needed the Vercel dashboard | Teacher API has no delete action |
| L3 | Info | The "Remove class" step uses a browser confirm(). The test pane cancels confirm() dialogs, so this is not a site bug, but a real user sees the prompt normally | Pane note after the click |

### Checks that could not be done on the live site

- **axe-core on the live site:** blocked by the site's Content-Security-Policy (`script-src 'self'`). This is a deliberate security setting, so I did not loosen it. The same code passed axe on localhost earlier (section above).
- **Console on the live site:** only 401 responses (one from the wrong-password test, one from the logged-out teacher check) and the CSP block from my axe attempt. No application errors.
- **LCP, CLS, INP:** not measured. The browser pane does not report those entries.
- **45-year-old teacher as a separate person:** not done. The teacher role was played once, with the low-tech adult profile.

### Clean-up

- Deleted: class XTN-R5U (`QA Test 9B Algebra`) with its results, the storage folder `classes/XTNR5U/`, and teacher file `teachers/74f21cc3…4fd6.json` (`qa-teacher-linda`).
- Not touched: `classes/B8G27M/` and everything else in the store.

## Full walk-through, 15 Dec 2026 (live site)

Visible in the browser pane. Test data: teacher `walk-teacher-ann`, class "Walk Test 10A Algebra" (code ACF-SUW), students Walk Mia 15, Walk Ben 12, and one student with no class (Linear Algebra). This data is still on the live site.

### What works
- Teacher sign-up, sign-in, wrong-password message, short-password message, empty class name check.
- Student: wrong code message ("No class with this code"), empty name check ("Enter your name."), join, test (11 to 15 questions), result sent to the class.
- Result page: "Check me again on Negative numbers" re-check runs with 3 questions and reports the change in certainty.
- Teacher table, root-cause groups, "Re-teach ... first".
- "Watch a demo student" runs a simulated student.
- Your notes: sample notes load, "Build my diagnostic" creates a map (took more than a minute; the page shows progress).
- Mobile and desktop widths: no sideways page scroll (checked earlier on the same code).

### Gaps and problems
| ID | Severity | Problem |
|---|---|---|
| W1 | High | Teacher page can show "Your classes" empty after a reload in the same browser where a student has just taken a test. The class is still on the server. Logging out and back in shows it again. Seen once; not reproduced in a clean reload |
| W2 | Medium | No teacher password reset. A forgotten password means a new account, and the old classes cannot be reached. The page does say "it can't be reset", but there is no way out |
| W3 | Medium | No teacher account deletion, and "Remove class" leaves the class files in storage (see L1 in the earlier section) |
| W4 | Medium | The landing said "About 10 questions" in the hero note after the earlier fix. Fixed in this round (commit 22f5e73) |
| W5 | Low | Notes build takes over a minute with no time estimate beyond "usually under a minute" |
| W6 | Low | The "Copy code for my teacher" button and "Old way" paste flow were not tested end to end (the clipboard cannot be read from the pane) |
| W7 | Info | Students with the same name share one row in the teacher table (F7 in the earlier report) |

### Not tested in this round
- A separate 45-year-old teacher persona (only one teacher account was used).
- Real people.
- LCP, CLS, INP (the pane does not report them).

### Clean-up of the 15 Dec walk-through data
- Deleted: class ACF-SUW ("Walk Test 10A Algebra") with `classes/ACFSUW/` (meta.json and the `s/` folder with three students' results), and teacher file `teachers/84090177…c80.json` (`walk-teacher-ann`).
- Still in storage: `classes/B8G27M/` only. Nothing else was removed.
- Later, on David's explicit yes: deleted `classes/B8G27M/` (its `s/` folder and `meta.json`). The live store now has no classes and no teacher accounts.
- Also deleted 6 session records in `sessions/` (login tokens of the walk-through teachers and earlier QA teacher logins). Four files were left and are not known to be ours: two from about 1 hour ago, one from about 4 hours ago, one from 3 days ago. Waiting for David's decision.
- Final clean-up, on David's instruction to remove everything left from the tests: deleted the last 4 session records. The live blob store `rootcause-classes` is now empty: no classes, no teacher accounts, no session records.

### 16 Dec: live check of the new class-view features
- Created a test class TXPKAS on the live site, pasted one student code in "Old way", saved it to the class: "Saved 1 student to class TXP-KAS". Works.
- Deleted the test class folder `classes/TXPKAS/` right after the check. Kept: class 749B2Z (teacher ANNA), as David asked.
- Repo: removed the second subject list on the landing page (duplicate of the subject cards at the top). Commit 8250a7d.

### 17 Dec: full clean-up of the live store
- On David's instruction, removed everything in the blob store `rootcause-classes`: the last teacher file, the last session files, and class 749B2Z (teacher ANNA) with its students' results.
- The store now shows "There are no blobs in this store yet".

### 17 Dec: final live check of teacher features (with David's yes)
- Created a test teacher and class on the live site, saved one test student through "Old way", checked the result as a teacher.
- Checked: one student card per student with the main gap, confidence, questions and date; a click opens that student's map (with the map shown); Refresh works.
- Copy code: when the browser blocks the clipboard, the button now shows "Copy blocked: copy by hand" instead of silently doing nothing. Verified on live.
- Console on the current page: no errors. Earlier errors came from the 404 test page and from the browser pane's own scripts.
- Clean-up: deleted the test teacher file, the test class folder and the test session file. The live blob store is empty again ("There are no blobs in this store yet").
