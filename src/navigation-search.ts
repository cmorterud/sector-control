import { dist, type Vec } from "./map";

// A* over a navigation graph that visits nodes in exactly the order the
// original search did. That search kept its open nodes in a Set and scanned
// every one of them for the lowest cost-plus-distance score on each step,
// taking the first in Set order on a tie. Here a binary heap keyed on
// (score, sequence) finds the same node: the sequence is the order in which a
// node joined the open set, which is the Set's iteration order. A node whose
// cost drops while open keeps its sequence, as it keeps its Set position, and
// its old heap entry goes stale. The scores are the same sums of the same
// numbers, so routes come out bit for bit the same, but each step costs
// O(log n) instead of a scan of the whole open set.

// Scratch arrays shared by every search, reset by bumping a generation stamp
// instead of refilling them. The simulation is single threaded and a search
// never calls back into another search.
let capacity = 0;
let generation = 0;
let stamp = new Uint32Array(0); // node touched in this search when stamp[v] === generation
let cost = new Float64Array(0);
let heuristic = new Float64Array(0);
let came = new Int32Array(0);
let sequence = new Float64Array(0); // open-set position; -1 when not open
let heapNode: number[] = [];
let heapScore: number[] = [];
let heapSeq: number[] = [];

function prepare(n: number) {
  if (n > capacity) {
    capacity = Math.max(n, capacity * 2);
    stamp = new Uint32Array(capacity);
    cost = new Float64Array(capacity);
    heuristic = new Float64Array(capacity);
    came = new Int32Array(capacity);
    sequence = new Float64Array(capacity);
    generation = 0;
  }
  if (++generation === 0xffffffff) { stamp.fill(0); generation = 1; }
  heapNode.length = heapScore.length = heapSeq.length = 0;
}

const before = (a: number, b: number) =>
  heapScore[a] < heapScore[b] || (heapScore[a] === heapScore[b] && heapSeq[a] < heapSeq[b]);
function swap(a: number, b: number) {
  let t = heapNode[a]; heapNode[a] = heapNode[b]; heapNode[b] = t;
  t = heapScore[a]; heapScore[a] = heapScore[b]; heapScore[b] = t;
  t = heapSeq[a]; heapSeq[a] = heapSeq[b]; heapSeq[b] = t;
}
function push(node: number, score: number, seq: number) {
  let i = heapNode.length;
  heapNode.push(node); heapScore.push(score); heapSeq.push(seq);
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (!before(i, parent)) break;
    swap(i, parent); i = parent;
  }
}
function pop() {
  const last = heapNode.length - 1;
  swap(0, last);
  const node = heapNode.pop()!, score = heapScore.pop()!, seq = heapSeq.pop()!;
  for (let i = 0; ;) {
    const l = 2 * i + 1, r = l + 1;
    let m = i;
    if (l < heapNode.length && before(l, m)) m = l;
    if (r < heapNode.length && before(r, m)) m = r;
    if (m === i) break;
    swap(i, m); i = m;
  }
  popped.node = node; popped.score = score; popped.seq = seq;
}
const popped = { node: -1, score: 0, seq: 0 };

// Nodes every search has expanded, ever: callers that share a per-tick budget
// of route searching read it before and after (src/village-tactics.ts).
export const searchWork = { expanded: 0 };

// The node indices from start to goal, or undefined when the goal cannot be
// reached. `extra` is an optional non-negative cost added to each edge.
export function searchGraph(
  nodes: readonly Vec[],
  edges: readonly (readonly number[])[],
  start: number,
  goal: number,
  extra?: (a: Vec, b: Vec) => number,
  // Gives up once no route this short or shorter can exist: the search opens
  // nodes in order of the least a route through them could cost.
  limit = Infinity,
): number[] | undefined {
  prepare(nodes.length);
  open(nodes, start, goal);
  const found = expand(nodes, edges, goal, generation, extra, limit, Infinity);
  return found === "more" ? undefined : found;
}

let nextSeq = 0;
function open(nodes: readonly Vec[], start: number, goal: number) {
  nextSeq = 0;
  stamp[start] = generation; came[start] = -1;
  heuristic[start] = dist(nodes[start], nodes[goal]);
  cost[start] = 0; sequence[start] = nextSeq++;
  push(start, cost[start] + heuristic[start], sequence[start]);
}
// Expands up to `most` nodes of the search in the scratch arrays.
function expand(
  nodes: readonly Vec[],
  edges: readonly (readonly number[])[],
  goal: number,
  g: number,
  extra: ((a: Vec, b: Vec) => number) | undefined,
  limit: number,
  most: number,
): number[] | undefined | "more" {
  const target = nodes[goal];
  const touch = (v: number) => {
    if (stamp[v] === g) return;
    stamp[v] = g; cost[v] = Infinity; came[v] = -1; sequence[v] = -1;
    heuristic[v] = dist(nodes[v], target);
  };
  let done = 0;
  while (heapNode.length) {
    // Checked before the pop, so a search that stops here loses nothing.
    if (done >= most) return "more";
    pop();
    const u = popped.node;
    // Stale: closed since, or re-scored with a lower cost.
    if (sequence[u] !== popped.seq || cost[u] + heuristic[u] !== popped.score) continue;
    if (popped.score > limit) return undefined;
    if (u === goal) {
      const route = [u];
      for (let w = came[u]; w >= 0; w = came[w]) route.push(w);
      return route.reverse();
    }
    sequence[u] = -1;
    searchWork.expanded++;
    done++;
    const from = nodes[u], out = edges[u];
    for (let k = 0; k < out.length; k++) {
      const v = out[k];
      touch(v);
      const next = cost[u] + dist(from, nodes[v]) + (extra ? extra(from, nodes[v]) : 0);
      if (next < cost[v]) {
        came[v] = u;
        cost[v] = next;
        if (sequence[v] < 0) sequence[v] = nextSeq++;
        push(v, cost[v] + heuristic[v], sequence[v]);
      }
    }
  }
  return undefined;
}

// A search taken a slice at a time. One long route weighed against a danger
// map expands 4,500 to 7,000 nodes (45 to 70 ms; Gallipoli and the Spring
// Offensive at 50 a side, 2026-12-10), and a queue cannot split one search.
// A sliced search has scratch arrays of its own, swapped in for the length
// of each slice, so the searches run in between never see it. It visits
// nodes in the order searchGraph does and returns the same route.
// A pool lends only `slicedSearchRules.most` sets of arrays (some 32 bytes
// a node each): with all lent, startSearch gives undefined and the caller
// asks again next tick. Each battle has a pool of its own.
export const slicedSearchRules = { most: 4 };
export type SearchPool = { idle: Scratch[]; lent: number };
export const createSearchPool = (): SearchPool => ({ idle: [], lent: 0 });
type Scratch = {
  capacity: number; generation: number; stamp: Uint32Array<ArrayBuffer>; cost: Float64Array<ArrayBuffer>; heuristic: Float64Array<ArrayBuffer>;
  came: Int32Array<ArrayBuffer>; sequence: Float64Array<ArrayBuffer>; heapNode: number[]; heapScore: number[]; heapSeq: number[];
};
export type SlicedSearch = {
  nodes: readonly Vec[]; edges: readonly (readonly number[])[]; goal: number; limit: number;
  nextSeq: number; generation: number; scratch: Scratch; finished: boolean; pool: SearchPool;
};
const fresh = (): Scratch => ({
  capacity: 0, generation: 0, stamp: new Uint32Array(0), cost: new Float64Array(0), heuristic: new Float64Array(0),
  came: new Int32Array(0), sequence: new Float64Array(0), heapNode: [], heapScore: [], heapSeq: [],
});
// Exchanges the module's scratch arrays with the set held in `s`.
function exchange(s: Scratch) {
  const was: Scratch = { capacity, generation, stamp, cost, heuristic, came, sequence, heapNode, heapScore, heapSeq };
  ({ capacity, generation, stamp, cost, heuristic, came, sequence, heapNode, heapScore, heapSeq } = s);
  Object.assign(s, was);
}
export function startSearch(
  pool: SearchPool,
  nodes: readonly Vec[],
  edges: readonly (readonly number[])[],
  start: number,
  goal: number,
  limit = Infinity,
): SlicedSearch | undefined {
  if (!pool.idle.length && pool.lent >= slicedSearchRules.most) return undefined;
  const scratch = pool.idle.pop() ?? fresh();
  pool.lent++;
  exchange(scratch);
  prepare(nodes.length);
  open(nodes, start, goal);
  const search = { nodes, edges, goal, limit, nextSeq, generation, scratch, finished: false, pool };
  exchange(scratch);
  return search;
}
// The route, undefined when there is none, or "more" when `most` nodes did
// not settle it. A settled search has given its arrays back.
export function advanceSearch(
  search: SlicedSearch,
  most: number,
  extra?: (a: Vec, b: Vec) => number,
): number[] | undefined | "more" {
  if (search.finished) return undefined;
  const { scratch } = search;
  exchange(scratch);
  const outerSeq = nextSeq;
  nextSeq = search.nextSeq;
  const found = expand(search.nodes, search.edges, search.goal, search.generation, extra, search.limit, most);
  search.nextSeq = nextSeq;
  nextSeq = outerSeq;
  exchange(scratch);
  if (found !== "more") dropSearch(search);
  return found;
}
// Gives back the arrays of a search nobody will finish.
export function dropSearch(search: SlicedSearch) {
  if (search.finished) return;
  search.finished = true;
  search.pool.idle.push(search.scratch);
  search.pool.lent--;
}
