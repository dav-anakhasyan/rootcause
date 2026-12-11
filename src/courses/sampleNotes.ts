export const SAMPLE_NOTES = `Introduction to Probability — lecture notes

1. Sample spaces and events
An experiment has a sample space S, the set of all possible outcomes. An event is a subset of S. For a fair die, S = {1,2,3,4,5,6} and "even" is the event {2,4,6}. The complement of A, written A^c, contains the outcomes not in A, so P(A^c) = 1 − P(A).

2. Counting and equally likely outcomes
If all outcomes are equally likely, P(A) = |A| / |S|. Counting tools: the product rule (k independent choices with n_1, ..., n_k options give n_1·…·n_k outcomes), permutations n!/(n−k)! when order matters, and combinations C(n,k) = n!/(k!(n−k)!) when it does not.

3. Axioms and the addition rule
Probabilities are between 0 and 1, P(S) = 1, and for disjoint events P(A ∪ B) = P(A) + P(B). In general P(A ∪ B) = P(A) + P(B) − P(A ∩ B), because the intersection would otherwise be counted twice.

4. Conditional probability
The probability of A given that B happened is P(A | B) = P(A ∩ B) / P(B), for P(B) > 0. Conditioning shrinks the sample space to B. The multiplication rule follows: P(A ∩ B) = P(A | B) P(B).

5. Independence
A and B are independent if P(A ∩ B) = P(A) P(B), equivalently P(A | B) = P(A). Disjoint events with positive probability are never independent: if one happens, the other cannot.

6. Law of total probability
If B_1, ..., B_n partition S, then P(A) = Σ P(A | B_i) P(B_i). Example: a factory has two machines producing 60% and 40% of parts with defect rates 2% and 5%; the overall defect rate is 0.6·0.02 + 0.4·0.05 = 0.032.

7. Bayes' theorem
P(B | A) = P(A | B) P(B) / P(A), where P(A) usually comes from the law of total probability. Example: a test for a disease with 1% prevalence has 95% sensitivity and 90% specificity. P(positive) = 0.95·0.01 + 0.10·0.99 = 0.1085, so P(disease | positive) = 0.0095 / 0.1085 ≈ 0.088 — under 9%, because false positives from the large healthy group dominate.

8. Random variables and expectation
A discrete random variable X assigns a number to each outcome. Its expectation is E[X] = Σ x P(X = x). Expectation is linear: E[aX + bY] = aE[X] + bE[Y], even when X and Y are dependent. The variance is Var(X) = E[X²] − (E[X])².

9. The binomial distribution
Counting successes in n independent trials with success probability p gives X ~ Bin(n, p) with P(X = k) = C(n,k) p^k (1−p)^(n−k), E[X] = np and Var(X) = np(1−p).
`
