// Drill diagrams: a top-down court with players, cones and balls, one frame per drill step.
// Stored in drills.animation (written by supabase/drills/build_diagrams.py). Field units are
// x 0..100 (left→right) and y 0..54 (top→bottom); the SVG is 358×200 like the mockups.

export type Pt = [number, number];
/** a: the working side (navy). b: opponents / pressure (white, red ring). c: coach or feeder. */
export type Side = "a" | "b" | "c";
export type Court = "half" | "full" | "open" | "wall";

export type DiagramPlayer = { id: string; side: Side; at: Pt; /** shown instead of id */ label?: string };
export type DiagramMove = { who: string; to: Pt; via?: Pt; kind?: "run" | "dodge" };
export type DiagramPass = { from: string; to: string; via?: Pt };
export type DiagramStep = {
  moves?: DiagramMove[];
  passes?: DiagramPass[];
  /** a shot at the nearest goal (or at a point) */
  shot?: { from: string; to?: Pt };
  /** picks up the loose ball nearest to where this player ends up */
  scoop?: { who: string };
  /** these players put their ball down where they end up */
  drop?: string[];
  /** a ball rolled or tossed along the ground to a spot (a coach feeding a ground ball) */
  roll?: { from: string; to: Pt };
};
export type Diagram = {
  v: 1;
  court: Court;
  players: DiagramPlayer[];
  cones?: Pt[];
  /** loose balls on the ground */
  balls?: Pt[];
  /** who carries a ball when the drill starts (one id, or several for one ball each) */
  ball?: string | string[] | null;
  steps: DiagramStep[];
  /** one sentence for screen readers */
  alt: string;
};

export const VIEW = { w: 358, h: 200 };
const PAD = 6;
const SX = (VIEW.w - PAD * 2) / 100;
const SY = (VIEW.h - PAD * 2) / 54;
export const px = ([x, y]: Pt): Pt => [PAD + x * SX, PAD + y * SY];

export function goals(court: Court): Pt[] {
  if (court === "half") return [[50, 41]];
  if (court === "full") return [[9, 27], [91, 27]];
  return [];
}

export function nearestGoal(court: Court, from: Pt): Pt | null {
  const gs = goals(court);
  if (!gs.length) return null;
  return gs.reduce((best, g) => (dist(g, from) < dist(best, from) ? g : best));
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export type LineKind = "run" | "dodge" | "pass" | "shot" | "roll";

/** Which kinds of line a diagram uses, for its legend. */
export function lineKinds(d: Diagram): LineKind[] {
  const used = new Set<LineKind>();
  for (const s of d.steps) {
    for (const m of s.moves ?? []) used.add(m.kind === "dodge" ? "dodge" : "run");
    if (s.passes?.length) used.add("pass");
    if (s.shot) used.add("shot");
    if (s.roll) used.add("roll");
  }
  return (["run", "dodge", "pass", "shot", "roll"] as const).filter((k) => used.has(k));
}

export function isDiagram(v: unknown): v is Diagram {
  if (!v || typeof v !== "object") return false;
  const d = v as Partial<Diagram>;
  return d.v === 1 && Array.isArray(d.players) && Array.isArray(d.steps) && typeof d.court === "string";
}

export type Frame = {
  /** where everyone is at the start of the step */
  at: Record<string, Pt>;
  /** where everyone is when the step is done */
  end: Record<string, Pt>;
  /** every ball's position at the start and end of the step (same order) */
  ballsAt: Pt[];
  ballsEnd: Pt[];
};

const held = (p: Pt): Pt => [p[0] + 2.4, p[1] - 2.4];

/** Positions for every step, by replaying the steps in order. Balls: the ones carried at the
 * start (`ball`), then the loose ones (`balls`). A pass hands the passer's ball over, a scoop
 * picks up a loose ball, and a shot sends the shooter's ball to the goal. */
export function frames(d: Diagram): Frame[] {
  const pos: Record<string, Pt> = Object.fromEntries(d.players.map((p) => [p.id, p.at]));
  const holders = d.ball == null ? [] : Array.isArray(d.ball) ? d.ball : [d.ball];
  const balls: { holder: string | null; spot: Pt }[] = [
    ...holders.map((h) => ({ holder: h, spot: pos[h] ?? [50, 27] })),
    ...(d.balls ?? []).map((b) => ({ holder: null, spot: b })),
  ];
  const where = () => balls.map((b) => {
    const h = b.holder ? pos[b.holder] : undefined;
    return h ? held(h) : b.spot;
  });
  const out: Frame[] = [];
  for (const s of d.steps) {
    const at = { ...pos };
    const ballsAt = where();
    for (const m of s.moves ?? []) if (pos[m.who]) pos[m.who] = m.to;
    const scooper = s.scoop ? pos[s.scoop.who] : undefined;
    if (s.scoop && scooper) {
      const free = balls.filter((b) => b.holder === null);
      const b = free.reduce<(typeof free)[number] | null>((best, x) => (!best || dist(x.spot, scooper) < dist(best.spot, scooper) ? x : best), null);
      if (b) b.holder = s.scoop.who;
    }
    for (const p of s.passes ?? []) {
      const b = balls.find((x) => x.holder === p.from);
      if (b) b.holder = p.to;
    }
    if (s.roll) {
      const b = balls.find((x) => x.holder === s.roll!.from);
      if (b) {
        b.holder = null;
        b.spot = s.roll.to;
      }
    }
    if (s.shot) {
      const b = balls.find((x) => x.holder === s.shot!.from);
      const from = pos[s.shot.from];
      const target = s.shot.to ?? (from ? nearestGoal(d.court, from) : null);
      if (b && target) {
        b.holder = null;
        b.spot = target;
      }
    }
    for (const b of balls) {
      const h = b.holder ? pos[b.holder] : undefined;
      if (h) b.spot = held(h);
    }
    for (const who of s.drop ?? []) {
      const b = balls.find((x) => x.holder === who);
      if (b) b.holder = null;
    }
    out.push({ at, end: { ...pos }, ballsAt, ballsEnd: where() });
  }
  return out;
}

/** SVG path for a move or pass, optionally bending through `via`; dodges zigzag. */
export function pathFor(from: Pt, to: Pt, via?: Pt, zigzag = false): string {
  const [a, b] = [px(from), px(to)];
  if (zigzag) {
    // Even, tight zigs over most of the way, then a short straight tail so the arrowhead points
    // at the target. Short dodges get the same zig size as long ones.
    const total = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [ux, uy] = [(b[0] - a[0]) / total, (b[1] - a[1]) / total];
    const zigLen = Math.max(total - 12, total * 0.6);
    const n = Math.max(4, Math.round(zigLen / 8));
    const step = zigLen / n;
    const pts: Pt[] = [a];
    for (let i = 1; i < n; i++) {
      const k = i % 2 ? 5 : -5;
      pts.push([a[0] + ux * step * i - uy * k, a[1] + uy * step * i + ux * k]);
    }
    pts.push([a[0] + ux * zigLen, a[1] + uy * zigLen], b);
    return "M" + pts.map((p) => `${r(p[0])} ${r(p[1])}`).join(" L");
  }
  if (via) {
    const c = px(via);
    return `M${r(a[0])} ${r(a[1])} Q${r(c[0])} ${r(c[1])} ${r(b[0])} ${r(b[1])}`;
  }
  return `M${r(a[0])} ${r(a[1])} L${r(b[0])} ${r(b[1])}`;
}

/** A throw to a wall or into the air and back to the same player: two side-by-side lines,
 * out to `via` and back. */
export function loopPaths(at: Pt, via: Pt): [string, string] {
  const v: Pt = [Math.min(99, Math.max(1, via[0])), Math.min(53, Math.max(0.6, via[1]))];
  const [a, m, b] = [px(shorten(v, at, 2.6)), px(v), px(shorten(v, at))];
  const len = Math.hypot(m[0] - a[0], m[1] - a[1]) || 1;
  const [ox, oy] = [(-(m[1] - a[1]) / len) * 3.5, ((m[0] - a[0]) / len) * 3.5];
  const line = (p: Pt, q: Pt, k: number) => `M${r(p[0] + ox * k)} ${r(p[1] + oy * k)} L${r(q[0] + ox * k)} ${r(q[1] + oy * k)}`;
  return [line(a, m, 1), line(m, b, -1)];
}

/** Stop a line short of a player's circle so the arrowhead stays visible. */
export function shorten(from: Pt, to: Pt, by = 3.2): Pt {
  const d = dist(from, to);
  if (d <= by) return to;
  const t = (d - by) / d;
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

const r = (n: number) => Math.round(n * 10) / 10;
