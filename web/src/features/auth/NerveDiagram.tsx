import { useEffect, useState } from 'react';
import { Signet } from '../../components/brand/Signet';
import { useNervePulse } from './NervePulse';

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

export function NerveDiagram({
  ignite = false,
}: {
  ignite?: boolean;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [reduced, setReduced] = useState(false);
  const { active } = useNervePulse();

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);

    const handler = () => setReduced(mq.matches);
    mq.addEventListener('change', handler);

    return () => mq.removeEventListener('change', handler);
  }, []);

  const className = [
    'nerve-diagram',
    ignite ? 'nerve-diagram--ignite' : '',
    reduced ? 'nerve-diagram--reduced' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const showIgnition = ignite && !reduced;

  return (
    <div className={className}>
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
        <g
          className="nerve-diagram__guides"
          stroke="#DDD6FE"
          strokeWidth="0.6"
          fill="none"
          opacity="0.35"
        >
          <circle cx={C} cy={C} r="74" />
          <circle cx={C} cy={C} r="52" />
          <circle cx={C} cy={C} r="30" />
        </g>

        {/* Spokes */}
        <g stroke="#8B5CF6" strokeWidth="0.8" fill="none">
          {nodes.map((n, i) => {
            const p = polar(C, C, n.radius, n.angle);
            const isActive = active === n.id;
            const isHovered = hovered === n.id;

            return (
              <line
                key={n.id}
                x1={C}
                y1={C}
                x2={p.x}
                y2={p.y}
                className={
                  'nerve-diagram__spoke' +
                  (isActive ? ' is-active' : '')
                }
                style={{
                  animationDelay: ignite ? `${i * 75}ms` : undefined,
                }}
                strokeOpacity={isActive ? 1 : isHovered ? 0.9 : 0.35}
              />
            );
          })}
        </g>

        {/* Packets — offset-path driven, only during ignition */}
        {showIgnition &&
          nodes.map((n, i) => {
            const p = polar(C, C, n.radius, n.angle);
            return (
              <circle
                key={`packet-${n.id}`}
                r="2"
                fill="#EDE9FE"
                className="nerve-diagram__packet"
                style={{
                  offsetPath: `path("M ${C} ${C} L ${p.x} ${p.y}")`,
                  animationDelay: `${350 + i * 75}ms`,
                }}
              />
            );
          })}

        {/* Module nodes */}
        <g>
          {nodes.map((n, i) => {
            const p = polar(C, C, n.radius, n.angle);
            const isHovered = hovered === n.id;
            const isActive = active === n.id;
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
                  r={isActive ? 12 : isHovered ? 9 : 0}
                  fill="#8B5CF6"
                  className="nerve-diagram__halo nerve-diagram__node-halo"
                  style={{
                    animationDelay: ignite
                      ? `${350 + i * 75 + 180}ms`
                      : undefined,
                  }}
                  opacity={isActive ? 0.28 : isHovered ? 0.15 : 0}
                />

                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r}
                  fill={n.accent ? '#8B5CF6' : '#C4B5FD'}
                  stroke="#F5F3FF"
                  className={
                    'nerve-diagram__node' +
                    (isActive ? ' is-active' : '')
                  }
                  strokeWidth={isActive ? 1.8 : isHovered ? 1.2 : 0.6}
                  style={{
                    animationDelay: ignite
                      ? `${350 + i * 75 + 180}ms`
                      : undefined,
                  }}
                />
              </g>
            );
          })}
        </g>

        {/* Signet core */}
        <g className="nerve-diagram__core-group">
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
        </g>

        {/* Ignition ring */}
        {showIgnition && (
          <circle
            cx={C}
            cy={C}
            r="1"
            fill="none"
            stroke="#DDD6FE"
            strokeWidth="0.8"
            className="nerve-diagram__ignition"
          />
        )}
      </svg>

      <div className="nerve-diagram__labels">
        {nodes.map((n, i) => {
          const p = polar(C, C, n.radius + 26, n.angle);
          const left = `${(p.x / SIZE) * 100}%`;
          const top = `${(p.y / SIZE) * 100}%`;
          const isHovered = hovered === n.id;
          const isActive = active === n.id;

          return (
            <span
              key={n.id}
              className={
                'nerve-diagram__label' +
                (isHovered ? ' is-hovered' : '') +
                (isActive ? ' is-active' : '') +
                (n.accent ? ' is-accent' : '')
              }
              style={{
                left,
                top,
                animationDelay: ignite
                  ? `${350 + i * 75 + 180}ms`
                  : undefined,
              }}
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