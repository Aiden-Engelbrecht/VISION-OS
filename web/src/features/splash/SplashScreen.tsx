import { useEffect, useRef, useState } from 'react';
import './splash.css';

/* Perimeter nodes on the almond:
   M 20 50  Q 50 28 80 50  Q 50 72 20 50  Z */

type Anchor = {
  id: string;
  ex: number;
  ey: number;
  sx: number;
  sy: number;
  kind: 'corner' | 'lid' | 'iris' | 'pupil';
};

const anchors: Anchor[] = [
  // perimeter — clockwise from left corner
  { id: 'lc',   ex: 20,   ey: 50,   sx:  6, sy: 22, kind: 'corner' },
  { id: 'tl1',  ex: 32.5, ey: 38.5, sx: 22, sy:  6, kind: 'lid' },
  { id: 'tl2',  ex: 50,   ey: 35,   sx: 44, sy:  2, kind: 'lid' },
  { id: 'tl3',  ex: 67.5, ey: 38.5, sx: 70, sy:  6, kind: 'lid' },
  { id: 'rc',   ex: 80,   ey: 50,   sx: 94, sy: 24, kind: 'corner' },
  { id: 'bl1',  ex: 67.5, ey: 61.5, sx: 94, sy: 74, kind: 'lid' },
  { id: 'bl2',  ex: 50,   ey: 65,   sx: 66, sy: 94, kind: 'lid' },
  { id: 'bl3',  ex: 32.5, ey: 61.5, sx: 28, sy: 94, kind: 'lid' },

  // iris ring — four nodes on the outer iris circle (r = 9)
  { id: 'i-n',  ex: 50,   ey: 41,   sx: 50, sy: 12, kind: 'iris' },
  { id: 'i-e',  ex: 59,   ey: 50,   sx: 92, sy: 46, kind: 'iris' },
  { id: 'i-s',  ex: 50,   ey: 59,   sx: 52, sy: 92, kind: 'iris' },
  { id: 'i-w',  ex: 41,   ey: 50,   sx:  6, sy: 54, kind: 'iris' },

  // pupil — single node at the centre
  { id: 'pupil', ex: 50, ey: 50, sx: 50, sy: 50, kind: 'pupil' },
];

/* Perimeter — 8 edges closing the almond. */
const perimeterEdges: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [4, 5], [5, 6], [6, 7], [7, 0],
];

/* Pupil spokes to the four iris nodes. */
const pupilSpokes: [number, number][] = [
  [12, 8], [12, 9], [12, 10], [12, 11],
];

/* 16 radial fibres — evenly spaced around the iris.
   Each fibre: inner end at r=3.4, outer end at r=8.6,
   terminating in a tiny dot at r=9.3. */
const FIBRES = 16;
const fibreData = Array.from({ length: FIBRES }, (_, i) => {
  const angle = (i / FIBRES) * Math.PI * 2 - Math.PI / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  return {
    id: i,
    x1: 50 + cos * 3.4,
    y1: 50 + sin * 3.4,
    x2: 50 + cos * 8.6,
    y2: 50 + sin * 8.6,
    dx: 50 + cos * 9.3,
    dy: 50 + sin * 9.3,
  };
});

export default function SplashScreen({
  onDone,
}: {
  onDone: () => void;
}) {
  const [phase, setPhase] = useState<
    | 'idle'
    | 'scatter'
    | 'converge'
    | 'frame'
    | 'outline'
    | 'iris'
    | 'wordmark'
    | 'hold'
    | 'scan'
    | 'blink'
    | 'fade'
  >('idle');

  const timers = useRef<number[]>([]);
  const doneRef = useRef(false);

  useEffect(() => {
    const at = (ms: number, fn: () => void) => {
      timers.current.push(window.setTimeout(fn, ms));
    };

    at(200,  () => setPhase('scatter'));
    at(1000, () => setPhase('converge'));
    at(1900, () => setPhase('frame'));
    at(2000, () => setPhase('outline'));
    at(2450, () => setPhase('iris'));
    at(3000, () => setPhase('wordmark'));
    at(3000, () => setPhase('hold'));
    at(4000, () => setPhase('scan'));
    at(4600, () => setPhase('hold'));
    at(6000, () => setPhase('blink'));
    at(6400, () => setPhase('fade'));
    at(6800, () => {
      if (!doneRef.current) {
        doneRef.current = true;
        onDone();
      }
    });

    return () => {
      timers.current.forEach(window.clearTimeout);
      timers.current = [];
    };
  }, [onDone]);

  useEffect(() => {
    const skip = () => {
      if (doneRef.current) return;
      doneRef.current = true;

      timers.current.forEach(window.clearTimeout);
      timers.current = [];
      onDone();
    };

    const opts: AddEventListenerOptions = { once: true };

    window.addEventListener('keydown', skip, opts);
    window.addEventListener('pointerdown', skip, opts);

    return () => {
      window.removeEventListener('keydown', skip);
      window.removeEventListener('pointerdown', skip);
    };
  }, [onDone]);

  const radiusFor = (kind: Anchor['kind']) => {
    if (kind === 'pupil')  return 0.9;
    if (kind === 'corner') return 0.65;
    if (kind === 'iris')   return 0.5;
    return 0.6;
  };

  const fillFor = (kind: Anchor['kind']) => {
    if (kind === 'pupil')  return '#DDD6FE';
    if (kind === 'corner') return '#C4B5FD';
    if (kind === 'iris')   return '#A78BFA';
    return '#C4B5FD';
  };

  const showEye =
    phase === 'iris' ||
    phase === 'wordmark' ||
    phase === 'hold' ||
    phase === 'scan' ||
    phase === 'blink' ||
    phase === 'fade';

  return (
    <div className={`splash splash--${phase}`} aria-hidden="true">
      <div className="splash__vignette" />

      <svg
        className="splash__canvas"
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <filter
            id="soft"
            x="-50%"
            y="-50%"
            width="200%"
            height="200%"
          >
            <feGaussianBlur stdDeviation="0.28" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter
            id="pupil-rim"
            x="-300%"
            y="-300%"
            width="700%"
            height="700%"
          >
            <feGaussianBlur stdDeviation="0.55" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <radialGradient id="iris-wash">
            <stop offset="0%"   stopColor="#8B5CF6" stopOpacity="0.14" />
            <stop offset="65%"  stopColor="#6D28D9" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#6D28D9" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* ── Corner brackets (HUD frame) ──────────────────────── */}
        <g
          className="splash__frame"
          stroke="#6D28D9"
          strokeWidth="0.22"
          strokeLinecap="square"
          fill="none"
        >
          <path d="M 4 9 L 4 4 L 9 4" />
          <path d="M 91 4 L 96 4 L 96 9" />
          <path d="M 96 91 L 96 96 L 91 96" />
          <path d="M 9 96 L 4 96 L 4 91" />
        </g>

        {/* ── The eye ──────────────────────────────────────────── */}
        <g className="splash__eye">
          {/* Iris wash — barely visible */}
          <circle
            cx="50"
            cy="50"
            r="13"
            fill="url(#iris-wash)"
            className="splash__iris-wash"
          />

          {/* Outer iris ring (r = 9) — dashed, blueprint feel */}
          <circle
            cx="50"
            cy="50"
            r="9"
            fill="none"
            stroke="#A78BFA"
            strokeWidth="0.22"
            strokeDasharray="0.8 0.9"
            className="splash__iris-ring splash__iris-ring--outer"
          />

          {/* Middle iris ring (r = 6) — solid */}
          <circle
            cx="50"
            cy="50"
            r="6"
            fill="none"
            stroke="#A78BFA"
            strokeWidth="0.2"
            className="splash__iris-ring splash__iris-ring--mid"
          />

          {/* Inner iris ring (r = 3.8) — solid, thin */}
          <circle
            cx="50"
            cy="50"
            r="3.8"
            fill="none"
            stroke="#C4B5FD"
            strokeWidth="0.16"
            className="splash__iris-ring splash__iris-ring--inner"
          />

          {/* 16 radial fibres with terminal dots */}
          <g className="splash__fibres">
            {fibreData.map((f) => (
              <g key={f.id}>
                <line
                  x1={f.x1}
                  y1={f.y1}
                  x2={f.x2}
                  y2={f.y2}
                  stroke="#8B5CF6"
                  strokeWidth="0.11"
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray={1}
                  strokeDashoffset={1}
                  style={{ animationDelay: `${f.id * 28}ms` }}
                />
                <circle
                  cx={f.dx}
                  cy={f.dy}
                  r="0.32"
                  fill="#8B5CF6"
                  className="splash__fibre-dot"
                  style={{ animationDelay: `${f.id * 28 + 220}ms` }}
                />
              </g>
            ))}
          </g>

          {/* Pupil — deep near-black core with soft violet rim */}
          <circle
            cx="50"
            cy="50"
            r="2.4"
            fill="none"
            stroke="#8B5CF6"
            strokeWidth="0.4"
            opacity="0.55"
            filter="url(#pupil-rim)"
            className="splash__pupil-rim"
          />
          <circle
            cx="50"
            cy="50"
            r="1.9"
            fill="#0A0611"
            className="splash__pupil"
          />

          {/* Catch-light — small, upper-left */}
          <circle
            cx="49.35"
            cy="49.35"
            r="0.42"
            fill="#EDE9FE"
            opacity="0.9"
            className="splash__catch-light"
          />
        </g>

        {/* ── Perimeter outline ────────────────────────────────── */}
        <g
          className="splash__outline"
          stroke="#C4B5FD"
          strokeWidth="0.26"
          strokeLinecap="round"
          fill="none"
        >
          {perimeterEdges.map(([a, b], i) => (
            <line
              key={`o-${i}`}
              x1={anchors[a].ex}
              y1={anchors[a].ey}
              x2={anchors[b].ex}
              y2={anchors[b].ey}
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={1}
              style={{ animationDelay: `${i * 55}ms` }}
            />
          ))}
        </g>

        {/* ── Pupil spokes ─────────────────────────────────────── */}
        <g
          className="splash__spokes"
          stroke="#8B5CF6"
          strokeWidth="0.13"
          strokeLinecap="round"
          fill="none"
        >
          {pupilSpokes.map(([a, b], i) => (
            <line
              key={`s-${i}`}
              x1={anchors[a].ex}
              y1={anchors[a].ey}
              x2={anchors[b].ex}
              y2={anchors[b].ey}
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={1}
              style={{ animationDelay: `${i * 70}ms` }}
            />
          ))}
        </g>

        {/* ── Scattering nodes ─────────────────────────────────── */}
        <g className="splash__nodes" filter="url(#soft)">
          {anchors.map((a, i) => (
            <circle
              key={a.id}
              cx={a.sx}
              cy={a.sy}
              r={radiusFor(a.kind)}
              fill={fillFor(a.kind)}
              className={`splash__node splash__node--${a.kind}`}
              style={{
                animationDelay: `${i * 35}ms`,
                ['--ex' as string]: `${a.ex - a.sx}px`,
                ['--ey' as string]: `${a.ey - a.sy}px`,
              }}
            />
          ))}
        </g>

        {/* ── Scanline (single sweep during hold) ──────────────── */}
        {showEye && (
          <rect
            x="0"
            y="0"
            width="100"
            height="0.35"
            fill="#A78BFA"
            opacity="0.35"
            className="splash__scan"
          />
        )}
      </svg>

      <div className="splash__wordmark">VISION-OS</div>

      <div className="splash__tag">
        Integrated compliance &amp; business operations
      </div>
    </div>
  );
}