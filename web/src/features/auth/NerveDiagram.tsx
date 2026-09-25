import { useEffect, useState } from 'react';
import { Signet } from '../../components/brand/Signet';

type Node = {
  id: string;
  label: string;
  angle: number;
  radius: number;
  accent?: boolean;
};

const nodes: Node[] = [
  { id: 'compliance', label: 'Compliance', angle: -90,  radius: 74 },
  { id: 'projects',   label: 'Projects',   angle: -45,  radius: 74 },
  { id: 'crm',        label: 'CRM',        angle:   0,  radius: 74 },
  { id: 'finance',    label: 'Finance',    angle:  45,  radius: 74 },
  { id: 'audit',      label: 'Audit',      angle:  90,  radius: 74 },
  { id: 'actions',    label: 'Actions',    angle: 135,  radius: 74 },
  { id: 'users',      label: 'Users',      angle: 180,  radius: 74 },
  { id: 'nerve',      label: 'NERVE AI',   angle: -135, radius: 74, accent: true },
];

const SIZE = 380;
const C = SIZE / 2;

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export function NerveDiagram() {
  const [hovered, setHovered] = useState<string | null>(null);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);

    const handler = () => setReduced(mq.matches);
    mq.addEventListener('change', handler);

    return () => mq.removeEventListener('change', handler);
  }, []);

  return (
    <div className="nerve-diagram">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className={
          reduced
            ? 'nerve-diagram__svg nerve-diagram__svg--static'
            : 'nerve-diagram__svg'
        }
        role="img"
        aria-label="VISION-OS module map"
      >
        <g stroke="#DDD6FE" strokeWidth="0.6" fill="none" opacity="0.35">
          <circle cx={C} cy={C} r="74" />
          <circle cx={C} cy={C} r="52" />
          <circle cx={C} cy={C} r="30" />
        </g>

        <g stroke="#8B5CF6" strokeWidth="0.8" fill="none">
          {nodes.map((n) => {
            const p = polar(C, C, n.radius, n.angle);
            return (
              <line
                key={n.id}
                x1={C}
                y1={C}
                x2={p.x}
                y2={p.y}
                strokeOpacity={hovered === n.id ? 0.9 : 0.35}
              />
            );
          })}
        </g>

        <g>
          {nodes.map((n) => {
            const p = polar(C, C, n.radius, n.angle);
            const isHovered = hovered === n.id;
            const r = n.accent ? 5 : 4;

            return (
              <g
                key={n.id}
                onMouseEnter={() => setHovered(n.id)}
                onMouseLeave={() => setHovered(null)}
              >
                <circle cx={p.x} cy={p.y} r={16} fill="transparent" />

                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isHovered ? 9 : 0}
                  fill="#8B5CF6"
                  opacity={isHovered ? 0.15 : 0}
                  style={{ transition: 'r 200ms ease, opacity 200ms ease' }}
                />

                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r}
                  fill={n.accent ? '#8B5CF6' : '#C4B5FD'}
                  stroke="#F5F3FF"
                  strokeWidth={isHovered ? 1.2 : 0.6}
                  style={{ transition: 'stroke-width 180ms ease' }}
                />
              </g>
            );
          })}
        </g>

        <foreignObject
          x={C - 32}
          y={C - 32}
          width={64}
          height={64}
        >
          <div className="nerve-diagram__core">
            <Signet size={56} animate={false} />
          </div>
        </foreignObject>
      </svg>

      <div className="nerve-diagram__labels">
        {nodes.map((n) => {
          const p = polar(C, C, n.radius + 26, n.angle);
          const left = `${(p.x / SIZE) * 100}%`;
          const top = `${(p.y / SIZE) * 100}%`;
          const isHovered = hovered === n.id;

          return (
            <span
              key={n.id}
              className={
                'nerve-diagram__label' +
                (isHovered ? ' is-hovered' : '') +
                (n.accent ? ' is-accent' : '')
              }
              style={{ left, top }}
              onMouseEnter={() => setHovered(n.id)}
              onMouseLeave={() => setHovered(null)}
            >
              {n.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}