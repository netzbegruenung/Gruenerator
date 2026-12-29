/** Pairs `[index in a, index in b]`, both ascending. */
export type Pairs = Array<[number, number]>;

/**
 * The longest common subsequence of two lists of keys (Myers' greedy diff):
 * fast where the lists hardly differ, which is the normal case for an edit.
 */
export function commonPairs(a: readonly string[], b: readonly string[]): Pairs {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const pairs: Pairs = [];
  for (let i = 0; i < start; i++) pairs.push([i, i]);
  for (const [i, j] of myers(a.slice(start, endA), b.slice(start, endB))) {
    pairs.push([i + start, j + start]);
  }
  for (let i = endA; i < a.length; i++) pairs.push([i, i - endA + endB]);
  return pairs;
}

function myers(a: readonly string[], b: readonly string[]): Pairs {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return [];

  // trace[d][k + d] = the furthest x on diagonal k (x - y) after d edits.
  const trace: Int32Array[] = [];
  const furthest = (d: number, k: number): number =>
    d < 0 || Math.abs(k) > d ? -1 : (trace[d]?.[k + d] ?? -1);
  const cameDown = (d: number, k: number): boolean =>
    k === -d || (k !== d && furthest(d - 1, k - 1) < furthest(d - 1, k + 1));
  const startOf = (d: number, k: number): number => {
    if (d === 0) return 0;
    return cameDown(d, k) ? furthest(d - 1, k + 1) : furthest(d - 1, k - 1) + 1;
  };

  for (let d = 0; d <= n + m; d++) {
    const row = new Int32Array(2 * d + 1);
    trace.push(row);
    for (let k = -d; k <= d; k += 2) {
      let x = startOf(d, k);
      while (x < n && x - k < m && a[x] === b[x - k]) x++;
      row[k + d] = x;
      if (x >= n && x - k >= m) return backtrack(d, k);
    }
  }
  return [];

  function backtrack(lastD: number, lastK: number): Pairs {
    const pairs: Pairs = [];
    let k = lastK;
    for (let d = lastD; d >= 0; d--) {
      const from = startOf(d, k);
      for (let x = furthest(d, k) - 1; x >= from; x--) {
        // Diagonals off the grid pair nothing.
        if (x < n && x - k < m && x - k >= 0) pairs.push([x, x - k]);
      }
      k = cameDown(d, k) ? k + 1 : k - 1;
    }
    return pairs.reverse();
  }
}

/** The order-keeping pairs with the highest total score; 0 means "not a pair". */
export function bestPairs<T>(
  a: readonly T[],
  b: readonly T[],
  score: (x: T, y: T) => number
): Pairs {
  if (a.length === 0 || b.length === 0) return [];
  const width = b.length + 1;
  const scores = new Float32Array(a.length * b.length);
  const best = new Float32Array((a.length + 1) * width);
  const at = (table: Float32Array, index: number): number => table[index] ?? 0;
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const own = score(a[i] as T, b[j] as T);
      scores[i * b.length + j] = own;
      best[i * width + j] = Math.max(
        at(best, (i + 1) * width + j),
        at(best, i * width + j + 1),
        own > 0 ? own + at(best, (i + 1) * width + j + 1) : 0
      );
    }
  }

  const pairs: Pairs = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const here = at(best, i * width + j);
    if (here === at(best, (i + 1) * width + j)) i++;
    else if (here === at(best, i * width + j + 1)) j++;
    else pairs.push([i++, j++]);
  }
  return pairs;
}

/** `pairs`, and within each gap between them the pairs `fill` finds there. */
export function fillGaps(
  pairs: Pairs,
  lengthA: number,
  lengthB: number,
  fill: (indexesA: number[], indexesB: number[]) => Pairs
): Pairs {
  const range = (from: number, to: number): number[] =>
    Array.from({ length: Math.max(to - from, 0) }, (_, index) => from + index);
  const all: Pairs = [];
  let i = 0;
  let j = 0;
  for (const [nextI, nextJ] of [...pairs, [lengthA, lengthB] as [number, number]]) {
    all.push(...fill(range(i, nextI), range(j, nextJ)));
    if (nextI < lengthA) all.push([nextI, nextJ]);
    i = nextI + 1;
    j = nextJ + 1;
  }
  return all;
}
