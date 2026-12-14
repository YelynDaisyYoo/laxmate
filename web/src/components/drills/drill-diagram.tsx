"use client";

import { Maximize2, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { type Diagram, type DiagramStep, type Frame, type Pt, frames as replay, goals, isDiagram, lineKinds, type LineKind, loopPaths, nearestGoal, pathFor, px, shorten, VIEW } from "@/lib/diagram";

// Fixed colours: the court reads the same on light and dark screens (see the RunVisual mockup).
const C = {
  court: "#E4F1FA",
  line: "#7D8AA1",
  navy: "#14213D",
  cherry: "#E01E3C",
  ice: "#B8DDF2",
  slate: "#4A5872",
  cone: "#F08A24",
  white: "#FFFFFF",
};
const MOVE_MS = 1300;
/** how long a step's arrows show before everyone moves */
const HOLD_MS = 900;

type StepText = { title: string | null; text: string };

type Props = {
  diagram: unknown;
  steps: StepText[];
  /** "dark" for run mode (buttons on the navy background) */
  tone?: "light" | "dark";
  /** start on this step (0-based) */
  initialStep?: number;
  /** controlled step (0-based); the component reports changes with onStepChange */
  step?: number;
  onStepChange?: (i: number) => void;
  /** only the court, with a "크게 보기" button when onExpand is given (run mode) */
  compact?: boolean;
  onExpand?: () => void;
};

export function DrillDiagram({ diagram, steps, tone = "light", initialStep = 0, step: controlled, onStepChange, compact, onExpand }: Props) {
  const d = isDiagram(diagram) ? diagram : null;
  const all = useMemo(() => (d ? replay(d) : []), [d]);
  const count = all.length;
  const [inner, setInner] = useState(Math.min(initialStep, Math.max(0, count - 1)));
  const step = Math.min(controlled ?? inner, Math.max(0, count - 1));
  const setStep = (i: number) => {
    setInner(i);
    onStepChange?.(i);
  };
  const [moved, setMoved] = useState(false);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // Playback: show the step's arrows, move everyone, then go on to the next step.
  useEffect(() => {
    if (!playing) return;
    timer.current = setTimeout(
      () => {
        if (!moved) setMoved(true);
        else if (step < count - 1) {
          setMoved(false);
          setInner(step + 1);
          onStepChange?.(step + 1);
        } else setPlaying(false);
      },
      moved ? MOVE_MS + 400 : HOLD_MS,
    );
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [playing, moved, step, count, onStepChange]);

  if (!d || !count) return null;

  const go = (i: number) => {
    setPlaying(false);
    setMoved(false);
    setStep(i);
  };
  const toggle = () => {
    if (playing) return setPlaying(false);
    if (moved && step === count - 1) setStep(0);
    setMoved(false);
    setPlaying(true);
  };

  const dark = tone === "dark";
  const text = steps[step];
  const frame = all[step];
  const cur = d.steps[step];
  if (!frame || !cur) return null;
  if (compact)
    return (
      <div className="relative overflow-hidden rounded-lg border-4 border-secondary" style={{ background: C.court }}>
        <Court d={d} f={frame} s={cur} moved={false} />
        {onExpand ? (
          <button
            type="button"
            onClick={onExpand}
            className="absolute right-2 bottom-2 flex h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-bold text-[#14213D] shadow-card focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Maximize2 aria-hidden className="size-4" />
            크게 보기
          </button>
        ) : null}
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className={"overflow-hidden rounded-lg " + (dark ? "border-4 border-[#C9D3E0]" : "")} style={{ background: C.court }}>
        <Court d={d} f={frame} s={cur} moved={moved} />
      </div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `44px repeat(${count}, minmax(0, 1fr))` }}>
        <button
          type="button"
          aria-label={playing ? "멈춤" : "재생"}
          onClick={toggle}
          className={
            "flex h-11 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
            (dark ? "rounded-md bg-accent text-accent-foreground" : "rounded-full bg-primary text-primary-foreground")
          }
        >
          {playing ? <Pause aria-hidden className="size-4" fill="currentColor" /> : <Play aria-hidden className="size-4" fill="currentColor" />}
        </button>
        {all.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-current={i === step ? "step" : undefined}
            onClick={() => go(i)}
            className={
              "h-11 min-w-0 truncate rounded-md px-1 text-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
              (i === step
                ? "bg-highlight font-bold text-highlight-foreground"
                : dark
                  ? "border border-white/40 font-semibold text-white"
                  : "border border-input bg-card font-semibold text-foreground")
            }
          >
            {i + 1}단계
          </button>
        ))}
      </div>
      <Legend kinds={lineKinds(d)} dark={dark} />
      {text && !dark ? (
        <p className="text-[14px] leading-5" aria-live="polite">
          <strong>{step + 1}단계</strong> · {text.text}
        </p>
      ) : null}
    </div>
  );
}

function Court({ d, f, s, moved }: { d: Diagram; f: Frame; s: DiagramStep; moved: boolean }) {
  const pos = moved ? f.end : f.at;
  const side = Object.fromEntries(d.players.map((p) => [p.id, p.side]));
  const balls = moved ? f.ballsEnd : f.ballsAt;
  const [w, h] = [VIEW.w, VIEW.h];
  const arrows = !moved;
  const shotFrom = s.shot ? f.end[s.shot.from] : null;
  const shotTo = s.shot && shotFrom ? (s.shot.to ?? nearestGoal(d.court, shotFrom)) : null;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label={d.alt} className="block h-auto w-full">
      <defs>
        {(["navy", "cherry", "slate"] as const).map((k) => (
          <marker key={k} id={`ah-${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill={C[k]} />
          </marker>
        ))}
      </defs>
      <CourtLines court={d.court} />
      {(d.cones ?? []).map((c, i) => {
        const [x, y] = px(c);
        return <path key={i} d={`M${x} ${y - 5} L${x + 4.5} ${y + 3.5} L${x - 4.5} ${y + 3.5} z`} fill={C.cone} />;
      })}

      <g style={{ opacity: arrows ? 1 : 0, transition: "opacity 300ms" }}>
        {(s.moves ?? []).map((m, i) => {
          const from = f.at[m.who];
          if (!from) return null;
          const red = side[m.who] === "b";
          return (
            <path
              key={`m${i}`}
              d={pathFor(from, shorten(m.via ?? from, m.to), m.via, m.kind === "dodge")}
              fill="none"
              stroke={red ? C.cherry : C.navy}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              markerEnd={`url(#ah-${red ? "cherry" : "navy"})`}
            />
          );
        })}
        {(s.passes ?? []).map((p, i) => {
          const from = f.end[p.from];
          const to = f.end[p.to];
          if (!from || !to) return null;
          const dash = { fill: "none", stroke: C.navy, strokeWidth: 2.5, strokeDasharray: "7 6", strokeLinecap: "round", markerEnd: "url(#ah-navy)" } as const;
          if (p.from === p.to && p.via) {
            const [out, back] = loopPaths(from, p.via);
            return (
              <g key={`p${i}`}>
                <path d={out} {...dash} />
                <path d={back} {...dash} />
              </g>
            );
          }
          return <path key={`p${i}`} d={pathFor(from, shorten(p.via ?? from, to), p.via)} {...dash} />;
        })}
        {s.roll && f.at[s.roll.from] ? (
          <path
            d={pathFor(f.at[s.roll.from]!, s.roll.to)}
            fill="none"
            stroke={C.slate}
            strokeWidth={3}
            strokeDasharray="0.1 6"
            strokeLinecap="round"
            markerEnd="url(#ah-slate)"
          />
        ) : null}
        {shotFrom && shotTo ? (
          <g>
            {/* a shot is a double line: a wide red stroke with a thin court-coloured core */}
            <path d={pathFor(shotFrom, shotTo)} fill="none" stroke={C.cherry} strokeWidth={6} markerEnd="url(#ah-cherry)" />
            <path d={pathFor(shotFrom, shorten(shotFrom, shotTo, 2.2))} fill="none" stroke={C.court} strokeWidth={2} />
          </g>
        ) : null}
      </g>

      {d.players.map((p) => (
        <Player key={p.id} id={p.label ?? p.id} side={p.side} at={pos[p.id] ?? p.at} />
      ))}
      {balls.map((b, i) => (
        <Ball key={i} at={b} />
      ))}
    </svg>
  );
}

const move = (p: Pt) => {
  const [x, y] = px(p);
  return { transform: `translate(${x}px, ${y}px)`, transition: `transform ${MOVE_MS}ms ease-in-out` };
};

function Player({ id, side, at }: { id: string; side: "a" | "b" | "c"; at: Pt }) {
  const fill = side === "a" ? C.navy : side === "b" ? C.white : C.ice;
  const ink = side === "a" ? C.white : C.navy;
  return (
    <g style={move(at)}>
      <circle r={9} fill={fill} stroke={side === "b" ? C.cherry : side === "c" ? C.navy : "none"} strokeWidth={side === "a" ? 0 : 2} />
      <text y={3.2} textAnchor="middle" fontFamily="DM Sans, Pretendard, sans-serif" fontSize={id.length > 2 ? 7.5 : 9} fontWeight={700} fill={ink}>
        {id}
      </text>
    </g>
  );
}

function Ball({ at }: { at: Pt }) {
  return (
    <g style={move(at)}>
      <circle r={3.4} fill={C.white} stroke={C.cherry} strokeWidth={1.6} />
    </g>
  );
}

function CourtLines({ court }: { court: Diagram["court"] }) {
  const { w, h } = VIEW;
  const line = { fill: "none", stroke: C.line, strokeWidth: 1.5 } as const;
  return (
    <g>
      <rect x={6} y={6} width={w - 12} height={h - 12} rx={6} fill="none" stroke={C.line} strokeWidth={2} />
      {court === "half" ? <line x1={6} y1={h / 2} x2={w - 6} y2={h / 2} {...line} strokeDasharray="6 6" /> : null}
      {court === "full" ? <line x1={w / 2} y1={6} x2={w / 2} y2={h - 6} {...line} strokeDasharray="6 6" /> : null}
      {court === "wall" ? (
        <>
          <rect x={6} y={6} width={w - 12} height={8} rx={2} fill={C.line} />
          <text x={w / 2} y={26} textAnchor="middle" fontFamily="Pretendard, sans-serif" fontSize={10} fontWeight={600} fill={C.line}>
            벽
          </text>
        </>
      ) : null}
      {goals(court).map((g, i) => {
        const [x, y] = px(g);
        // The goal sits in the middle of the crease: the mouth faces the field, the net's point
        // faces the end line (down on a half court, outwards on a full court).
        const out: Pt = court === "half" ? [0, 1] : g[0] < 50 ? [-1, 0] : [1, 0];
        const side: Pt = [-out[1], out[0]];
        const mouth = 7.5;
        const depth = 11;
        const goal = `M${x + side[0] * mouth} ${y + side[1] * mouth} L${x - side[0] * mouth} ${y - side[1] * mouth} L${x + out[0] * depth} ${y + out[1] * depth} z`;
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={24} {...line} />
            <path d={goal} fill={C.white} stroke={C.navy} strokeWidth={1.5} strokeLinejoin="round" />
          </g>
        );
      })}
    </g>
  );
}

const LEGEND: Record<LineKind, string> = { run: "이동", dodge: "돌파(닷지)", pass: "패스", shot: "슈팅", roll: "공 굴리기" };

/** The line kinds this diagram uses, drawn the same way as on the court. */
function Legend({ kinds, dark }: { kinds: LineKind[]; dark: boolean }) {
  if (!kinds.length) return null;
  return (
    <ul aria-label="선 표시" className={"flex flex-wrap gap-x-4 gap-y-1 text-caption " + (dark ? "text-white/80" : "text-muted-foreground")}>
      {kinds.map((k) => (
        <li key={k} className="flex items-center gap-1.5">
          <svg aria-hidden viewBox="0 0 34 12" width="34" height="12">
            <LegendLine kind={k} />
          </svg>
          {LEGEND[k]}
        </li>
      ))}
    </ul>
  );
}

function LegendLine({ kind }: { kind: LineKind }) {
  const head = (fill: string) => <path d="M24 1 L33 6 L24 11 z" fill={fill} />;
  if (kind === "run")
    return (
      <>
        <path d="M1 6 L25 6" stroke={C.navy} strokeWidth={2.5} />
        {head(C.navy)}
      </>
    );
  if (kind === "dodge")
    return (
      <>
        <path d="M1 6 L5 2 L9 10 L13 2 L17 10 L21 6 L25 6" fill="none" stroke={C.navy} strokeWidth={2} strokeLinejoin="round" />
        {head(C.navy)}
      </>
    );
  if (kind === "pass")
    return (
      <>
        <path d="M1 6 L25 6" stroke={C.navy} strokeWidth={2.5} strokeDasharray="5 4" />
        {head(C.navy)}
      </>
    );
  if (kind === "roll")
    return (
      <>
        <path d="M2 6 L24 6" stroke={C.slate} strokeWidth={3} strokeDasharray="0.1 5" strokeLinecap="round" />
        {head(C.slate)}
      </>
    );
  return (
    <>
      <path d="M1 6 L25 6" stroke={C.cherry} strokeWidth={6} />
      <path d="M1 6 L24 6" stroke={C.court} strokeWidth={2} />
      {head(C.cherry)}
    </>
  );
}

/** A small picture for drill lists: the court, everyone as a dot, and the busiest step's lines. */
export function DiagramThumb({ diagram, className = "" }: { diagram: unknown; className?: string }) {
  const d = isDiagram(diagram) ? diagram : null;
  const pic = useMemo(() => {
    if (!d) return null;
    const all = replay(d);
    const weight = (s: DiagramStep) => (s.moves?.length ?? 0) + (s.passes?.length ?? 0) * 1.2 + (s.shot ? 1.5 : 0) + (s.roll ? 1 : 0);
    let best = 0;
    d.steps.forEach((s, i) => {
      if (weight(s) > weight(d.steps[best]!)) best = i;
    });
    return { f: all[best]!, s: d.steps[best]! };
  }, [d]);
  if (!d || !pic) return <span aria-hidden className={"block rounded-md bg-secondary " + className} />;
  const { f, s } = pic;
  const line = (a: Pt, b: Pt) => {
    const [p, q] = [px(a), px(b)];
    return `M${p[0]} ${p[1]} L${q[0]} ${q[1]}`;
  };
  return (
    <svg viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} aria-hidden className={"block rounded-md " + className} style={{ background: C.court }}>
      <rect x={6} y={6} width={VIEW.w - 12} height={VIEW.h - 12} rx={8} fill="none" stroke={C.line} strokeWidth={6} />
      {goals(d.court).map((g, i) => {
        const [x, y] = px(g);
        return <circle key={i} cx={x} cy={y} r={24} fill="none" stroke={C.line} strokeWidth={5} />;
      })}
      {(s.moves ?? []).map((m, i) => (f.at[m.who] ? <path key={`m${i}`} d={line(f.at[m.who]!, m.to)} stroke={C.navy} strokeWidth={9} strokeLinecap="round" /> : null))}
      {(s.passes ?? []).map((p, i) =>
        f.end[p.from] && f.end[p.to] && p.from !== p.to ? (
          <path key={`p${i}`} d={line(f.end[p.from]!, f.end[p.to]!)} stroke={C.navy} strokeWidth={8} strokeDasharray="18 14" strokeLinecap="round" />
        ) : null,
      )}
      {s.shot && f.end[s.shot.from] ? (
        <path d={line(f.end[s.shot.from]!, s.shot.to ?? nearestGoal(d.court, f.end[s.shot.from]!) ?? f.end[s.shot.from]!)} stroke={C.cherry} strokeWidth={9} strokeLinecap="round" />
      ) : null}
      {d.players.map((p) => {
        const [x, y] = px(f.at[p.id] ?? p.at);
        return <circle key={p.id} cx={x} cy={y} r={15} fill={p.side === "b" ? C.white : p.side === "c" ? C.ice : C.navy} stroke={p.side === "b" ? C.cherry : C.navy} strokeWidth={p.side === "a" ? 0 : 6} />;
      })}
    </svg>
  );
}
