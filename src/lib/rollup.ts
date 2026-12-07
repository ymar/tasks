/**
 * Pure goal-tree helpers. Goals form a tree through parent_id (year > quarter > month); finished
 * work rolls up from the goal a task links to through every ancestor.
 */
export interface TreeGoal {
  id: string;
  parent_id: string | null;
}
export interface Tally {
  count: number;
  minutes: number;
}

/** Ancestors of a goal, nearest first. Stops on a missing parent or a loop. */
export function ancestors<G extends TreeGoal>(id: string, byId: Map<string, G>): G[] {
  const out: G[] = [];
  const seen = new Set([id]);
  for (let p = byId.get(id)?.parent_id; p && byId.has(p) && !seen.has(p); p = byId.get(p)!.parent_id) {
    seen.add(p);
    out.push(byId.get(p)!);
  }
  return out;
}

/** The topmost goal above (or at) `id`. */
export function rootOf<G extends TreeGoal>(id: string, byId: Map<string, G>): G | undefined {
  const up = ancestors(id, byId);
  return up.length ? up[up.length - 1] : byId.get(id);
}

/** A goal and everything under it. */
export function subtree<G extends TreeGoal>(id: string, goals: G[]): Set<string> {
  const kids = new Map<string, string[]>();
  for (const g of goals) if (g.parent_id) kids.set(g.parent_id, [...(kids.get(g.parent_id) ?? []), g.id]);
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const x = stack.pop()!;
    if (out.has(x)) continue;
    out.add(x);
    stack.push(...(kids.get(x) ?? []));
  }
  return out;
}

/** Goals in tree order (parents before children, siblings by position then the given order), with depth. */
export function treeOrder<G extends TreeGoal & { position?: number }>(goals: G[]): { goal: G; depth: number }[] {
  const ids = new Set(goals.map((g) => g.id));
  const kids = new Map<string | null, G[]>();
  for (const g of goals) {
    const p = g.parent_id && ids.has(g.parent_id) ? g.parent_id : null;
    kids.set(p, [...(kids.get(p) ?? []), g]);
  }
  for (const list of kids.values()) list.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const out: { goal: G; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (p: string | null, depth: number) => {
    for (const g of kids.get(p) ?? []) {
      if (seen.has(g.id)) continue;
      seen.add(g.id);
      out.push({ goal: g, depth });
      walk(g.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/**
 * Finished work per goal: `own` counts tasks linked to the goal itself, `total` adds everything
 * under it. A task without an estimate still counts once.
 */
export function rollup<G extends TreeGoal>(goals: G[], tasks: { goal_id: string | null; estimate: number | null }[]): Map<string, { own: Tally; total: Tally }> {
  const byId = new Map(goals.map((g) => [g.id, g]));
  const out = new Map<string, { own: Tally; total: Tally }>();
  const get = (id: string) => {
    let v = out.get(id);
    if (!v) out.set(id, (v = { own: { count: 0, minutes: 0 }, total: { count: 0, minutes: 0 } }));
    return v;
  };
  for (const t of tasks) {
    if (!t.goal_id || !byId.has(t.goal_id)) continue;
    const m = t.estimate ?? 0;
    const self = get(t.goal_id);
    self.own.count += 1;
    self.own.minutes += m;
    for (const g of [byId.get(t.goal_id)!, ...ancestors(t.goal_id, byId)]) {
      const v = get(g.id);
      v.total.count += 1;
      v.total.minutes += m;
    }
  }
  return out;
}
