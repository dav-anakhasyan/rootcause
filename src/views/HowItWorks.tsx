import katex from 'katex'
import { useState } from 'react'
import { AccuracyChart, type Series } from '../components/AccuracyChart'
import { MathText } from '../components/MathText'
import evaluation from '../data/evaluation.json'
import { DEFAULT_PARAMS, type Course } from '../engine/types'

function Formula({ tex }: { tex: string }) {
  return (
    <div
      className="formula"
      role="region"
      aria-label="Formula, scroll sideways"
      tabIndex={0}
      dangerouslySetInnerHTML={{ __html: katex.renderToString(tex, { displayMode: true, throwOnError: false }) }}
    />
  )
}

const r = String.raw

// Validated with the dataviz palette checker (CVD + normal-vision separation); end labels + table view
// compensate for the ochre's lower contrast.
const STYLE = {
  'bayes-adaptive': { color: '#ba1c7c', label: 'RootCause: updates beliefs + picks questions' },
  'bayes-random': { color: '#2769b7', label: 'Updates beliefs, questions in random order', short: 'Random order', dashed: true },
  'most-missed': { color: '#d79628', label: 'Baseline: topic with the most wrong answers' },
} as const

type ScenarioKey = keyof typeof evaluation.scenarios

const SCENARIOS: Record<ScenarioKey, { tab: string; note: string }> = {
  matched: {
    tab: 'Students behave as the model assumes',
    note: 'Simulated students are drawn from the same model RootCause uses: the best case.',
  },
  mismatched: {
    tab: 'Noisier students than assumed',
    note: 'Stress test: students slip twice as often, guess more, and learn topics out of order 2.5× more often than the model believes.',
  },
}

export function HowItWorks({ course, onStart }: { course: Course; onStart: () => void }) {
  const [scenario, setScenario] = useState<ScenarioKey>('matched')
  const sc = evaluation.scenarios[scenario]
  const series: Series[] = (Object.keys(STYLE) as (keyof typeof STYLE)[]).map((k) => ({
    key: k,
    ...STYLE[k],
    values: sc.accuracy[k],
  }))
  const p = DEFAULT_PARAMS
  const at = (k: keyof typeof STYLE, n: number) => `${Math.round(sc.accuracy[k][n - 1] * 100)}%`

  return (
    <article className="how">
      <header className="how-head">
        <h1 className="display">How RootCause finds the cause</h1>
        <p className="how-plain">
          RootCause is not a quiz score. It works out which topic causes your mistakes, because a wrong answer often
          comes from a topic you never learned.
        </p>
        <p className="lede">
          Most quiz apps tell you which topic you got wrong most often. That is the symptom. If you never learned
          determinants, you will also fail eigenvalues, inverses and diagonalization, and "most wrong" will often
          point at one of those instead. RootCause models <em>why</em> you got things wrong.
        </p>
      </header>

      <section className="how-section">
        <h2 className="section-title">1 · A map of what depends on what</h2>
        <p>
          The course is a map of {course.concepts.length} topics, with arrows from each topic to the topics that build
          on it. Each topic <MathText text="$c$" /> is either mastered (<MathText text="$m_c = 1$" />) or not. The
          model rests on a simple belief: you rarely master a topic without the topics it needs first.
        </p>
        <details className="how-maths">
          <summary>Show the maths</summary>
          <Formula
            tex={r`P(m_c = 1 \mid \text{parents}) = \begin{cases} ${p.pGivenPrereqs} & \text{all topics needed first mastered} \\ ${p.pWithoutPrereqs} & \text{otherwise} \end{cases}`}
          />
        </details>
      </section>

      <section className="how-section">
        <h2 className="section-title">2 · What an answer tells us</h2>
        <p>
          Each question lists the topics it needs. It uses DINA, a standard model from test science: someone who knows
          all of them still slips sometimes, and someone who doesn't can still guess right.
        </p>
        <p>
          With 12 topics there are only <MathText text="$2^{12} = 4096$" /> possible knowledge states, so RootCause
          does <strong>exact</strong> probability updating (Bayesian inference) in the browser. No sampling, no
          approximation, and the same answer every time.
        </p>
        <details className="how-maths">
          <summary>Show the maths</summary>
          <Formula
            tex={r`P(\text{correct} \mid \mathbf{m}) = \begin{cases} 1 - s = ${1 - p.slip} & \text{all required topics mastered} \\ g = ${p.guess} & \text{otherwise} \end{cases}`}
          />
          <Formula tex={r`P(\mathbf{m} \mid \text{answers}) \propto P(\mathbf{m}) \prod_{i} P(\text{answer}_i \mid \mathbf{m})`} />
        </details>
      </section>

      <section className="how-section">
        <h2 className="section-title">3 · Root cause, defined precisely</h2>
        <p>
          A topic is a <em>root gap</em> when you have not mastered it although you have mastered everything it builds
          on. That is the first thing to fix. Its probability adds up the chance of every combination of what you know,
          given your answers.
        </p>
        <details className="how-maths">
          <summary>Show the maths</summary>
          <Formula tex={r`P(\text{root}_c) = \sum_{\mathbf{m}\,:\; m_c = 0,\; m_p = 1 \;\forall p \in \text{pa}(c)} P(\mathbf{m} \mid \text{answers})`} />
        </details>
      </section>

      <section className="how-section">
        <h2 className="section-title">4 · Asking the right next question</h2>
        <p>
          Before each question RootCause works out, for every unasked question, how much its answer would reduce the
          uncertainty about what you know (the information gain, in bits), and asks the best one. It stops once every
          topic is pinned down with 90% confidence, or after {15} questions.
        </p>
        <details className="how-maths">
          <summary>Show the maths</summary>
          <Formula
            tex={r`\operatorname{IG}(q) = H\big(P(\text{correct}_q)\big) - \Big[\,P(\eta_q)\,H(1-s) + \big(1 - P(\eta_q)\big)\,H(g)\Big]`}
          />
          <p className="how-note">
            <MathText text="$\eta_q$" /> is the event that all topics needed by question <MathText text="$q$" /> are
            mastered, and <MathText text="$H$" /> is binary entropy.
          </p>
        </details>
      </section>

      <section className="how-section how-eval" aria-labelledby="eval-h">
        <h2 id="eval-h" className="section-title">
          5 · Does it work? An experiment with simulated students
        </h2>
        <p>
          Real students don't come with an answer key for what they misunderstand, so we generated{' '}
          {evaluation.students.toLocaleString('en')} simulated students with known, hidden gaps, let each strategy
          question them, and checked whether its top suspect was a true root gap.
        </p>

        <div className="seg" role="tablist" aria-label="Scenario">
          {(Object.keys(SCENARIOS) as ScenarioKey[]).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={scenario === k}
              className={`seg-btn${scenario === k ? ' is-on' : ''}`}
              onClick={() => setScenario(k)}
            >
              {SCENARIOS[k].tab}
            </button>
          ))}
        </div>
        <p className="how-note">{SCENARIOS[scenario].note}</p>

        <AccuracyChart
          series={series}
          title={`Share of simulated students whose top suspect is a true root gap, by number of questions answered. ${SCENARIOS[scenario].tab}.`}
        />

        <p>
          After 10 questions RootCause is right {at('bayes-adaptive', 10)} of the time, against {at('most-missed', 10)}{' '}
          for the most-wrong-topic baseline. The dashed line separates the two ideas: updating beliefs from answers alone
          (random question order) reaches {at('bayes-random', 10)}; choosing questions adaptively adds the rest.
        </p>
      </section>

      <section className="how-section">
        <h2 className="section-title">Limitations, honestly</h2>
        <ul className="how-list">
          <li>
            The evaluation uses simulated students. It shows the method works when its assumptions roughly hold;
            it is not yet a study with real students.
          </li>
          <li>
            Slip, guess and prerequisite probabilities are set by hand, not fitted to data. With real response
            logs they can be learned with expectation–maximization.
          </li>
          <li>The exact calculation gets much slower with more topics; it is instant up to about 16.</li>
          <li>The prerequisite map and the questions are written by hand for the two built-in courses. Courses built from your notes are drafted by Google's Gemini and are not checked by a person.</li>
        </ul>
      </section>

      <div className="how-cta">
        <button className="btn btn-primary btn-lg" onClick={onStart}>
          Try the diagnostic
        </button>
      </div>
    </article>
  )
}
