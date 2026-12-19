# RootCause — find the gap behind your mistakes

> You keep missing eigenvalue questions. The problem might be determinants.

RootCause is a 5-minute adaptive diagnostic. It asks about ten questions, each chosen to be the most informative one at that moment, and uses **exact Bayesian inference over a prerequisite graph** to name the concept that is actually broken — not just the topic you got wrong most often — then gives you a study path in the order that unblocks the most.

**Live demo: https://rootcause-seven.vercel.app** · **Demo video: https://youtu.be/yR-MZYL1xOk** · Built for **Ryze Hacks 2026 · AI in Education**.

No sign-up is needed to try it: pick a subject on the home page, or press **Watch a demo student**. For the teacher side, create an account under **For teachers**, or open **See an example class**.

![RootCause: the diagnosis circles Determinants on the prerequisite map](media/thumbnail.png)

![A simulated student who never learned determinants takes the diagnostic](media/demo.gif)

*Demo mode: a simulated student who never learned determinants answers on their own; RootCause finds the cause in 12 questions.*

## Why

Most quiz apps report "the topic with the most wrong answers". That is a symptom. If you never learned determinants, you will also fail inverses, eigenvalues and diagonalization, and "most wrong" will usually point at one of those. RootCause models *why* answers are wrong.

## How it works

| Step | What happens |
|---|---|
| **Prior** | A Bayesian network over binary mastery variables, shaped by the prerequisite DAG: you rarely master a concept without its prerequisites. |
| **Likelihood** | DINA model from psychometrics: a student who knows all required concepts answers correctly with probability 1 − slip; otherwise they guess. |
| **Inference** | Exact posterior over all 2ⁿ knowledge states (4096 for 12 concepts), in the browser, in milliseconds. |
| **Root cause** | P(concept is not mastered ∧ all its prerequisites are mastered), summed over the posterior. |
| **Next question** | The unasked question with the highest expected information gain (mutual information with the knowledge state). Stops when every concept is ≥ 90 % certain or after 15 questions. |
| **Re-check** | After studying, "Check me again" re-asks only the root gap's questions, keeps the other answers, and shows the probability before and after. The last diagnosis is kept in the browser (localStorage), so a reload does not lose it. |
| **Class view** | A teacher signs up with a username, password and email (`api/teacher.ts`; passwords hashed with scrypt, sessions expire after 30 days). A forgotten password is reset with an emailed one-time link, or with a recovery code shown once at sign-up. The teacher creates a class (e.g. "5B Algebra") picks a subject (a built-in course, or **Any other subject**, built from their own notes in the same form) and gets a 6-character code and invite link. Students open the link or type the code, enter their name and take the test; the result goes straight into that class's table (`api/classes.ts`, private Vercel Blob storage, only name and answers are stored, submissions expire after 180 days; the teacher's key is stored as a SHA-256 hash). The teacher sees every student's gaps (a student with two gaps counts in both), one topic to re-teach when at least a quarter of the class shares it, otherwise groups, and with one click each student's map, test date and every answer. Classes never mix. Without the server, students can still copy a code and the teacher pastes it. A sample class of 28 simulated students with one weak lecture planted shows how often the diagnosis matched each student's true gap. |
| **Your notes** | Gemini (JSON-schema output) turns pasted notes into a concept map + questions; the same engine then diagnoses. Model output is validated and repaired (cycles, bad ids, invalid answer keys) before use. Notes can also be uploaded as a PDF, Word (.docx), PowerPoint (.pptx), text file or a photo; Word, PowerPoint and text are read in the browser, while PDFs and photos are read by Gemini (up to 3 MB). If Gemini's main model is overloaded or slow, the server switches to a second Gemini model after 75 s, so a build still finishes. |

Full derivation with formulas: the **How it works** page in the app.

## Results (simulated students)

1,000 simulated students with known hidden gaps; metric = share whose top suspect is a true root gap.

| Strategy | after 5 Qs | after 10 Qs | after 15 Qs |
|---|---|---|---|
| **RootCause** (Bayesian + adaptive) | **64 %** | **77 %** | **83 %** |
| Bayesian, random question order | 46 % | 58 % | 67 % |
| Baseline: most-wrong topic | 27 % | 29 % | 29 % |

Stress test (students noisier than the model assumes): 57 % vs 30 % after 10 questions.
Reproduce: `npm run evaluate` (deterministic seed).

**Limitations.** Simulated, not real, students; slip/guess/prerequisite parameters are set by hand (they could be fitted with EM from response logs); exact inference is limited to ~16 concepts.

## Testing

- 61 unit tests (engine, validation, server): `npm test`.
- End-to-end tests with Playwright: every student, teacher and API scenario run 10 times in Chrome, plus Firefox and mobile Chrome; accessibility checked with axe (0 serious issues, light and dark); layout checked from 320 to 1920 px. Live Lighthouse: accessibility, best practices and SEO 100.

## Screens

| Adaptive quiz | Diagnosis | Class view |
|---|---|---|
| ![Quiz with the live prerequisite map](media/2-quiz.png) | ![Diagnosis with the root cause circled](media/3-diagnosis.png) | ![Class view: which concept to re-teach](media/7-class-view.png) |

## Run locally

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # engine + validation tests
npm run evaluate     # re-run the simulation experiment
```

The "your notes" feature needs a free Gemini API key (from Google AI Studio) in `.env.local`:

```bash
GEMINI_API_KEY=...
```

Everything else (demo course, quiz, diagnosis, evaluation) runs fully client-side with no key.

## Project structure

```
src/engine/        model.ts (exact inference, information gain), diagnosis.ts (root causes,
                   study path, stopping rule), simulate.ts (simulated students, baselines),
                   normalizeCourse.ts (validates LLM output), classroom.ts (class aggregation), studentCode.ts (student codes)
src/courses/       hand-written courses: linear algebra (12 concepts, 36 questions), algebra foundations (11, 33)
src/views/         Landing, Quiz, Report (printable), Notes, ClassView, HowItWorks
src/components/    ConceptGraph (layered DAG layout), AccuracyChart, MathText (KaTeX)
server/, api/      Gemini call (Vercel function; served by Vite in dev), with a per-IP rate limit,
                   same-origin check and body-size cap; security headers in vercel.json
scripts/evaluate.ts
```

Stack: React + TypeScript + Vite, KaTeX, Vitest, Google Gen AI SDK (Gemini). No UI framework, no chart library: the graph layout and chart are hand-written SVG.

## Built with

Built by David Anakhasyan during Ryze Hacks 2026 (Dec 10–17, 2026), with Claude Code as a coding assistant. I designed the method, the model and the evaluation, and checked every result. The "Your notes" feature uses Google's Gemini API; the demo video narration is a synthetic voice (Kokoro).
