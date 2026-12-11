/** A unit of knowledge, e.g. "Determinants". `prereqs` lists concept ids it builds on. */
export interface Concept {
  id: string
  name: string
  prereqs: string[]
  /** One-paragraph explanation shown in the repair plan. May contain $inline math$. */
  summary: string
  /** A short worked example. May contain $inline math$. */
  example: string
}

/** A multiple-choice question. `concepts` are ALL concepts needed to answer it (DINA "q-vector"). */
export interface Question {
  id: string
  concepts: string[]
  prompt: string
  options: string[]
  answer: number
  explanation: string
}

export interface Course {
  id: string
  title: string
  subtitle: string
  concepts: Concept[]
  questions: Question[]
}

/**
 * Parameters of the generative model.
 * Prior: Bayesian network over binary mastery variables shaped by the prerequisite graph.
 * Likelihood: DINA model — a question is answered correctly with prob 1-slip when all its
 * concepts are mastered, and with prob `guess` otherwise.
 */
export interface ModelParams {
  pRoot: number
  pGivenPrereqs: number
  pWithoutPrereqs: number
  slip: number
  guess: number
}

export const DEFAULT_PARAMS: ModelParams = {
  pRoot: 0.75,
  pGivenPrereqs: 0.7,
  pWithoutPrereqs: 0.1,
  slip: 0.1,
  guess: 0.25,
}

export interface Observation {
  questionId: string
  correct: boolean
}
