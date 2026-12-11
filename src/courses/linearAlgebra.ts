import type { Course } from '../engine/types'

const r = String.raw

export const linearAlgebra: Course = {
  id: 'linear-algebra',
  title: 'Linear Algebra',
  subtitle: 'First-year university · 12 concepts',
  concepts: [
    {
      id: 'vectors',
      name: 'Vectors & linear combinations',
      prereqs: [],
      summary: r`A vector is an ordered list of numbers. You add vectors entry by entry and scale them by multiplying every entry. A linear combination $a\mathbf{u} + b\mathbf{v}$ mixes vectors using scalars.`,
      example: r`$2(1,3) - (4,1) = (2-4,\ 6-1) = (-2, 5)$`,
    },
    {
      id: 'dot',
      name: 'Dot product',
      prereqs: [],
      summary: r`The dot product multiplies matching entries and adds them: $\mathbf{u}\cdot\mathbf{v} = \sum u_i v_i$. It also equals $\|\mathbf{u}\|\|\mathbf{v}\|\cos\theta$, so a zero dot product means the vectors are perpendicular.`,
      example: r`$(1,2,3)\cdot(4,-1,2) = 4 - 2 + 6 = 8$`,
    },
    {
      id: 'matmul',
      name: 'Matrix multiplication',
      prereqs: ['vectors', 'dot'],
      summary: r`Entry $(i,j)$ of $AB$ is the dot product of row $i$ of $A$ with column $j$ of $B$. An $m\times n$ matrix times an $n\times p$ matrix gives $m\times p$. In general $AB \neq BA$.`,
      example: r`$\begin{pmatrix}1&2\\0&1\end{pmatrix}\begin{pmatrix}3&0\\1&2\end{pmatrix} = \begin{pmatrix}5&4\\1&2\end{pmatrix}$`,
    },
    {
      id: 'systems',
      name: 'Linear systems & elimination',
      prereqs: ['matmul'],
      summary: r`A linear system $A\mathbf{x}=\mathbf{b}$ is solved by row-reducing the augmented matrix. A row $[0\ \cdots\ 0 \mid c]$ with $c\neq0$ means no solution; free variables mean infinitely many.`,
      example: r`$x+y=3,\ x-y=1 \Rightarrow 2x = 4,\ x=2,\ y=1$`,
    },
    {
      id: 'det',
      name: 'Determinants',
      prereqs: ['matmul'],
      summary: r`For a $2\times2$ matrix, $\det\begin{pmatrix}a&b\\c&d\end{pmatrix} = ad-bc$. The determinant measures how the matrix scales area/volume; $\det A = 0$ exactly when $A$ is not invertible. For $n\times n$, $\det(kA) = k^n\det A$.`,
      example: r`$\det\begin{pmatrix}2&3\\1&4\end{pmatrix} = 8 - 3 = 5$`,
    },
    {
      id: 'inverse',
      name: 'Matrix inverse',
      prereqs: ['det', 'systems'],
      summary: r`$A^{-1}$ undoes $A$: $AA^{-1}=I$. For $2\times2$: $A^{-1} = \frac{1}{ad-bc}\begin{pmatrix}d&-b\\-c&a\end{pmatrix}$. Inverses reverse order: $(AB)^{-1} = B^{-1}A^{-1}$.`,
      example: r`$\begin{pmatrix}1&2\\3&4\end{pmatrix}^{-1} = \tfrac{1}{-2}\begin{pmatrix}4&-2\\-3&1\end{pmatrix}$`,
    },
    {
      id: 'independence',
      name: 'Linear independence',
      prereqs: ['vectors', 'systems'],
      summary: r`Vectors are linearly independent if no one of them is a linear combination of the others, i.e. $c_1\mathbf{v}_1+\dots+c_k\mathbf{v}_k=\mathbf{0}$ forces all $c_i=0$. In $\mathbb{R}^n$ at most $n$ vectors can be independent.`,
      example: r`$(1,0,1)+(0,1,1) = (1,1,2)$, so these three vectors are dependent.`,
    },
    {
      id: 'basis',
      name: 'Span, basis & dimension',
      prereqs: ['independence'],
      summary: r`The span of vectors is every linear combination of them. A basis is an independent set that spans the space; the number of basis vectors is the dimension.`,
      example: r`The plane $x+y+z=0$ has basis $\{(1,-1,0),(1,0,-1)\}$, so its dimension is 2.`,
    },
    {
      id: 'rank',
      name: 'Rank & null space',
      prereqs: ['basis', 'systems'],
      summary: r`The rank of $A$ is the dimension of its column space (number of pivots). Rank–nullity: for $A$ with $n$ columns, $\operatorname{rank}A + \dim\operatorname{Null}A = n$.`,
      example: r`$\begin{pmatrix}1&2\\2&4\end{pmatrix}$: the second row is twice the first, so the rank is 1.`,
    },
    {
      id: 'eigen',
      name: 'Eigenvalues & eigenvectors',
      prereqs: ['det', 'systems'],
      summary: r`$\mathbf{v}\neq\mathbf{0}$ is an eigenvector of $A$ with eigenvalue $\lambda$ if $A\mathbf{v}=\lambda\mathbf{v}$. Eigenvalues are the roots of $\det(A-\lambda I)=0$.`,
      example: r`$\det\begin{pmatrix}2-\lambda&1\\1&2-\lambda\end{pmatrix} = (2-\lambda)^2-1 = 0 \Rightarrow \lambda = 1, 3$`,
    },
    {
      id: 'diag',
      name: 'Diagonalization',
      prereqs: ['eigen', 'basis', 'inverse'],
      summary: r`$A$ is diagonalizable if $A = PDP^{-1}$ with $D$ diagonal; this happens exactly when $A$ has $n$ independent eigenvectors (the columns of $P$). Then powers are easy: $A^k = PD^kP^{-1}$.`,
      example: r`$\begin{pmatrix}1&1\\0&1\end{pmatrix}$ has only one independent eigenvector, so it is not diagonalizable.`,
    },
    {
      id: 'ortho',
      name: 'Orthogonality & projections',
      prereqs: ['dot', 'basis'],
      summary: r`The projection of $\mathbf{u}$ onto $\mathbf{v}$ is $\frac{\mathbf{u}\cdot\mathbf{v}}{\mathbf{v}\cdot\mathbf{v}}\mathbf{v}$. An orthonormal basis consists of unit vectors that are pairwise perpendicular.`,
      example: r`$\operatorname{proj}_{(1,1)}(1,2) = \tfrac{3}{2}(1,1) = (1.5, 1.5)$`,
    },
  ],
  questions: [
    // vectors
    { id: 'v1', concepts: ['vectors'], prompt: r`Compute $2\begin{pmatrix}1\\3\end{pmatrix} - \begin{pmatrix}4\\1\end{pmatrix}$.`, options: [r`$\begin{pmatrix}-2\\5\end{pmatrix}$`, r`$\begin{pmatrix}6\\7\end{pmatrix}$`, r`$\begin{pmatrix}-2\\7\end{pmatrix}$`, r`$\begin{pmatrix}2\\5\end{pmatrix}$`], answer: 0, explanation: r`$(2-4,\ 6-1) = (-2,5)$.` },
    { id: 'v2', concepts: ['vectors'], prompt: r`With $\mathbf{u}=(1,0)$ and $\mathbf{v}=(1,1)$, which combination equals $(3,2)$?`, options: [r`$2\mathbf{u}+\mathbf{v}$`, r`$\mathbf{u}+2\mathbf{v}$`, r`$3\mathbf{u}+2\mathbf{v}$`, r`$\mathbf{u}+3\mathbf{v}$`], answer: 1, explanation: r`$a\mathbf{u}+b\mathbf{v} = (a+b, b)$, so $b=2$, $a=1$.` },
    { id: 'v3', concepts: ['vectors'], prompt: r`What is the length $\|(3,4)\|$?`, options: [r`$7$`, r`$25$`, r`$5$`, r`$\sqrt{7}$`], answer: 2, explanation: r`$\sqrt{3^2+4^2} = \sqrt{25} = 5$.` },
    // dot
    { id: 'd1', concepts: ['dot'], prompt: r`Compute $(1,2,3)\cdot(4,-1,2)$.`, options: [r`$12$`, r`$8$`, r`$6$`, r`$0$`], answer: 1, explanation: r`$4 - 2 + 6 = 8$.` },
    { id: 'd2', concepts: ['dot'], prompt: r`Two nonzero vectors have $\mathbf{u}\cdot\mathbf{v}=0$. What does that mean?`, options: ['They are parallel', 'They have the same length', 'They are perpendicular', 'One of them must be the zero vector'], answer: 2, explanation: r`$\mathbf{u}\cdot\mathbf{v} = \|\mathbf{u}\|\|\mathbf{v}\|\cos\theta = 0 \Rightarrow \theta = 90^\circ$.` },
    { id: 'd3', concepts: ['dot'], prompt: r`What is the angle between $(1,0)$ and $(1,1)$?`, options: [r`$30^\circ$`, r`$60^\circ$`, r`$90^\circ$`, r`$45^\circ$`], answer: 3, explanation: r`$\cos\theta = \frac{1}{1\cdot\sqrt2}$, so $\theta = 45^\circ$.` },
    // matmul
    { id: 'm1', concepts: ['matmul'], prompt: r`Compute $\begin{pmatrix}1&2\\0&1\end{pmatrix}\begin{pmatrix}3&0\\1&2\end{pmatrix}$.`, options: [r`$\begin{pmatrix}5&4\\1&2\end{pmatrix}$`, r`$\begin{pmatrix}3&0\\0&2\end{pmatrix}$`, r`$\begin{pmatrix}3&4\\1&2\end{pmatrix}$`, r`$\begin{pmatrix}5&2\\1&2\end{pmatrix}$`], answer: 0, explanation: r`Row 1 · columns: $(1\cdot3+2\cdot1,\ 1\cdot0+2\cdot2) = (5,4)$; row 2: $(1, 2)$.` },
    { id: 'm2', concepts: ['matmul'], prompt: r`$A$ is $2\times3$ and $B$ is $3\times4$. What is the size of $AB$?`, options: [r`$3\times3$`, r`$4\times2$`, r`$2\times4$`, 'It is undefined'], answer: 2, explanation: r`Inner sizes match (3), outer sizes give $2\times4$.` },
    { id: 'm3', concepts: ['matmul'], prompt: r`Which statement is true for general square matrices?`, options: [r`$AB = BA$`, r`$(AB)^T = A^TB^T$`, r`$A(B+C) = AB + CA$`, r`$AB$ and $BA$ can be different`], answer: 3, explanation: r`Matrix multiplication is not commutative; also $(AB)^T = B^TA^T$.` },
    // systems
    { id: 's1', concepts: ['systems'], prompt: r`Solve $x + y = 3,\ x - y = 1$.`, options: [r`$x=1,\ y=2$`, r`$x=2,\ y=1$`, r`$x=3,\ y=0$`, r`$x=2,\ y=-1$`], answer: 1, explanation: r`Adding the equations: $2x = 4$, so $x = 2$, $y = 1$.` },
    { id: 's2', concepts: ['systems'], prompt: r`Row reduction of an augmented matrix produces the row $[\,0\ \ 0\ \ 0 \mid 5\,]$. The system has…`, options: ['no solution', 'infinitely many solutions', 'exactly one solution', r`the solution $x = 5$`], answer: 0, explanation: r`The row says $0 = 5$, a contradiction.` },
    { id: 's3', concepts: ['systems'], prompt: r`A consistent system has 3 unknowns and 2 independent equations. How many solutions?`, options: ['Exactly one', 'None', 'Exactly two', 'Infinitely many'], answer: 3, explanation: r`One free variable remains, so there is a whole line of solutions.` },
    // det
    { id: 'de1', concepts: ['det'], prompt: r`Compute $\det\begin{pmatrix}2&3\\1&4\end{pmatrix}$.`, options: [r`$11$`, r`$5$`, r`$-5$`, r`$14$`], answer: 1, explanation: r`$2\cdot4 - 3\cdot1 = 5$.` },
    { id: 'de2', concepts: ['det'], prompt: r`If $\det A = 0$, then…`, options: [r`$A$ is the zero matrix`, r`$A$ is the identity`, r`$A$ is not invertible`, 'all entries of A are equal'], answer: 2, explanation: r`A zero determinant means $A$ squashes space, so it cannot be undone.` },
    { id: 'de3', concepts: ['det'], prompt: r`$A$ is $2\times2$ with $\det A = 3$. What is $\det(2A)$?`, options: [r`$6$`, r`$3$`, r`$24$`, r`$12$`], answer: 3, explanation: r`$\det(kA) = k^n\det A = 2^2\cdot3 = 12$.` },
    // inverse
    { id: 'i1', concepts: ['inverse'], prompt: r`What is $\begin{pmatrix}2&0\\0&4\end{pmatrix}^{-1}$?`, options: [r`$\begin{pmatrix}\frac12&0\\0&\frac14\end{pmatrix}$`, r`$\begin{pmatrix}-2&0\\0&-4\end{pmatrix}$`, r`$\begin{pmatrix}4&0\\0&2\end{pmatrix}$`, r`$\begin{pmatrix}\frac12&0\\0&4\end{pmatrix}$`], answer: 0, explanation: r`Invert each diagonal entry.` },
    { id: 'i2', concepts: ['inverse'], prompt: r`What is $\begin{pmatrix}1&2\\3&4\end{pmatrix}^{-1}$?`, options: [r`$\begin{pmatrix}4&-2\\-3&1\end{pmatrix}$`, r`$\begin{pmatrix}-2&1\\\frac32&-\frac12\end{pmatrix}$`, r`$\begin{pmatrix}-4&2\\3&-1\end{pmatrix}$`, r`$\begin{pmatrix}1&\frac12\\\frac13&\frac14\end{pmatrix}$`], answer: 1, explanation: r`$\det = -2$, so $A^{-1} = -\tfrac12\begin{pmatrix}4&-2\\-3&1\end{pmatrix}$.` },
    { id: 'i3', concepts: ['inverse'], prompt: r`For invertible $A, B$: $(AB)^{-1} = \;?$`, options: [r`$A^{-1}B^{-1}$`, r`$AB^{-1}$`, r`$B^{-1}A^{-1}$`, 'It does not exist'], answer: 2, explanation: r`$(AB)(B^{-1}A^{-1}) = A(BB^{-1})A^{-1} = I$.` },
    // independence
    { id: 'li1', concepts: ['independence'], prompt: r`Are $(1,2)$ and $(2,4)$ linearly independent?`, options: ['Yes, both are nonzero', 'No, one is a multiple of the other', r`Yes, they are in $\mathbb{R}^2$`, 'Only if we add a third vector'], answer: 1, explanation: r`$(2,4) = 2(1,2)$.` },
    { id: 'li2', concepts: ['independence'], prompt: r`What is the largest number of linearly independent vectors in $\mathbb{R}^3$?`, options: [r`$2$`, r`$4$`, 'Unlimited', r`$3$`], answer: 3, explanation: r`Any 4 vectors in $\mathbb{R}^3$ are dependent.` },
    { id: 'li3', concepts: ['independence'], prompt: r`Are $(1,0,1)$, $(0,1,1)$, $(1,1,2)$ independent?`, options: [r`Dependent: $\mathbf{v}_3 = \mathbf{v}_1 + \mathbf{v}_2$`, 'Independent', 'Independent, since none is the zero vector', r`Dependent: $\mathbf{v}_1 = \mathbf{v}_2$`], answer: 0, explanation: r`$(1,0,1) + (0,1,1) = (1,1,2)$.` },
    // basis
    { id: 'b1', concepts: ['basis'], prompt: r`What is the dimension of the plane $x + y + z = 0$ in $\mathbb{R}^3$?`, options: [r`$1$`, r`$2$`, r`$3$`, r`$0$`], answer: 1, explanation: r`One equation removes one degree of freedom: $3 - 1 = 2$.` },
    { id: 'b2', concepts: ['basis'], prompt: r`Which set is a basis of $\mathbb{R}^2$?`, options: [r`$\{(1,2),(2,4)\}$`, r`$\{(1,0)\}$`, r`$\{(1,1),(1,-1)\}$`, r`$\{(1,0),(0,1),(1,1)\}$`], answer: 2, explanation: r`Two independent vectors in $\mathbb{R}^2$ form a basis.` },
    { id: 'b3', concepts: ['basis'], prompt: r`What is $\operatorname{span}\{(1,0,0),(0,1,0)\}$?`, options: [r`All of $\mathbb{R}^3$`, r`The $xy$-plane`, r`The $x$-axis`, 'A single point'], answer: 1, explanation: r`All vectors $(a, b, 0)$.` },
    // rank
    { id: 'r1', concepts: ['rank'], prompt: r`What is the rank of $\begin{pmatrix}1&2\\2&4\end{pmatrix}$?`, options: [r`$2$`, r`$0$`, r`$1$`, r`$4$`], answer: 2, explanation: r`Row 2 is twice row 1, so there is one pivot.` },
    { id: 'r2', concepts: ['rank'], prompt: r`$A$ is $3\times5$ with rank 3. What is $\dim\operatorname{Null}(A)$?`, options: [r`$2$`, r`$3$`, r`$0$`, r`$5$`], answer: 0, explanation: r`Rank–nullity: $5 - 3 = 2$.` },
    { id: 'r3', concepts: ['rank'], prompt: r`$A$ is $n\times n$ with rank $n$. Then…`, options: [r`$\det A = 0$`, r`$A\mathbf{x} = \mathbf{0}$ has only $\mathbf{x} = \mathbf{0}$`, r`$A$ has a zero row`, r`$A$ is not invertible`], answer: 1, explanation: r`Full rank means the null space is $\{\mathbf{0}\}$.` },
    // eigen
    { id: 'e1', concepts: ['eigen'], prompt: r`What are the eigenvalues of $\begin{pmatrix}2&0\\0&5\end{pmatrix}$?`, options: [r`$7$ and $10$`, r`$2$ and $5$`, r`$2$ and $0$`, r`$10$ only`], answer: 1, explanation: r`For a diagonal matrix the eigenvalues are the diagonal entries.` },
    { id: 'e2', concepts: ['eigen'], prompt: r`What are the eigenvalues of $\begin{pmatrix}2&1\\1&2\end{pmatrix}$?`, options: [r`$2$ and $2$`, r`$3$ and $4$`, r`$1$ and $3$`, r`$-1$ and $3$`], answer: 2, explanation: r`$(2-\lambda)^2 - 1 = 0 \Rightarrow \lambda = 1, 3$.` },
    { id: 'e3', concepts: ['eigen'], prompt: r`$A\mathbf{v} = 3\mathbf{v}$ for some $\mathbf{v} \neq \mathbf{0}$. This means…`, options: [r`$A = 3I$`, r`$\det A = 3$`, r`$\mathbf{v}$ is in the null space of $A$`, r`$\mathbf{v}$ is an eigenvector with eigenvalue $3$`], answer: 3, explanation: r`That is exactly the definition of an eigenvector.` },
    // diag
    { id: 'dg1', concepts: ['diag'], prompt: r`If $A = PDP^{-1}$, then $A^3 = \;?$`, options: [r`$PD^3P^{-1}$`, r`$P^3D^3P^{-3}$`, r`$D^3$`, r`$3PDP^{-1}$`], answer: 0, explanation: r`The inner $P^{-1}P$ pairs cancel.` },
    { id: 'dg2', concepts: ['diag'], prompt: r`An $n\times n$ matrix is diagonalizable exactly when…`, options: ['it is invertible', 'its determinant is nonzero', r`it has $n$ linearly independent eigenvectors`, 'all its entries are nonzero'], answer: 2, explanation: r`Those eigenvectors form the columns of $P$.` },
    { id: 'dg3', concepts: ['diag'], prompt: r`Is $\begin{pmatrix}1&1\\0&1\end{pmatrix}$ diagonalizable?`, options: [r`Yes, with eigenvalues $1, 1$`, 'Yes, it is already diagonal', 'No, it is not invertible', 'No, it has only one independent eigenvector'], answer: 3, explanation: r`$A - I = \begin{pmatrix}0&1\\0&0\end{pmatrix}$ has a 1-dimensional null space.` },
    // ortho
    { id: 'o1', concepts: ['ortho'], prompt: r`Project $(3,4)$ onto $(1,0)$.`, options: [r`$(3,0)$`, r`$(0,4)$`, r`$(3,4)$`, r`$(5,0)$`], answer: 0, explanation: r`$\frac{3}{1}(1,0) = (3,0)$.` },
    { id: 'o2', concepts: ['ortho'], prompt: r`Project $(1,2)$ onto $(1,1)$.`, options: [r`$(3,3)$`, r`$(1,1)$`, r`$(1.5, 1.5)$`, r`$(0.5, 0.5)$`], answer: 2, explanation: r`$\frac{(1,2)\cdot(1,1)}{(1,1)\cdot(1,1)}(1,1) = \frac32(1,1)$.` },
    { id: 'o3', concepts: ['ortho'], prompt: r`An orthonormal basis consists of…`, options: ['parallel vectors', 'unit vectors that are pairwise perpendicular', 'any vectors with integer entries', 'vectors whose dot products all equal 1'], answer: 1, explanation: r`Orthogonal (dot product 0) and normalized (length 1).` },
  ],
}
