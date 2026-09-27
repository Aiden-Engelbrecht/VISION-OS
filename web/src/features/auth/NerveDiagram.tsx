import { useState, useSyncExternalStore } from 'react';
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
  { id: 'compliance', label: 'Compliance', angle: -90, radius: 74 },
  { id: 'projects', label: 'Projects', angle: -45, radius: 74 },
  { id: 'crm', label: 'CRM', angle: 0, radius: 74 },
  { id: 'finance', label: 'Finance', angle: 45, radius: 74 },
  { id: 'audit', label: 'Audit', angle: 90, radius: 74 },
  { id: 'actions', label: 'Actions', angle: 135, radius: 74 },
  { id: 'users', label: 'Users', angle: 180, radius: 74 },
  {
    id: 'nerve',
    label: 'NERVE AI',
    angle: -135,
    radius: 74,
    accent: true,
  },
];

const SIZE = 380;
const C = SIZE / 2;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener('change', onChange);

  return () => mediaQuery.removeEventListener('change', onChange);
}

function getReducedMotionSnapshot() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

function polar(cx: number, cy: number, radius: number, degrees: number) {
  const radians = (degrees * Math.PI) / 180;

  return {
    x: cx + radius * Math.cos(radians),
    y: cy + radius * Math.sin(radians),
  };
}

export function NerveDiagram({
  ignite = false,
}: {
  ignite?: boolean;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const reduced = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
  const { active } = useNervePulse();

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

        <g stroke="#8B5CF6" strokeWidth="0.8" fill="none">
          {nodes.map((node, index) => {
            const point = polar(C, C, node.radius, node.angle);
            const isActive = active === node.id;
            const isHovered = hovered === node.id;

            return (
              <line
                key={node.id}
                x1={C}
                y1={C}
                x2={point.x}
                y2={point.y}
                className={
                  'nerve-diagram__spoke' +
                  (isActive ? ' is-active' : '')
                }
                style={{
                  animationDelay: ignite
                    ? `${index * 75}ms`
                    : undefined,
                }}
                strokeOpacity={isActive ? 1 : isHovered ? 0.9 : 0.35}
              />
            );
          })}
        </g>

        {showIgnition &&
          nodes.map((node, index) => {
            const point = polar(C, C, node.radius, node.angle);

            return (
              <circle
                key={`packet-${node.id}`}
                r="2"
                fill="#EDE9FE"
                className="nerve-diagram__packet"
                style={{
                  offsetPath: `path("M ${C} ${C} L ${point.x} ${point.y}")`,
                  animationDelay: `${350 + index * 75}ms`,
                }}
              />
            );
          })}

        <g>
          {nodes.map((node, index) => {
            const point = polar(C, C, node.radius, node.angle);
            const isHovered = hovered === node.id;
            const isActive = active === node.id;
            const radius = node.accent ? 5 : 4;

            return (
              <g
                key={node.id}
                onMouseEnter={() => setHovered(node.id)}
                onMouseLeave={() => setHovered(null)}
              >
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={16}
                  fill="transparent"
                />

                <circle
                  cx={point.x}
                  cy={point.y}
                  r={isActive ? 12 : isHovered ? 9 : 0}
                  fill="#8B5CF6"
                  className="nerve-diagram__halo nerve-diagram__node-halo"
                  style={{
                    animationDelay: ignite
                      ? `${350 + index * 75 + 180}ms`
                      : undefined,
                  }}
                  opacity={isActive ? 0.28 : isHovered ? 0.15 : 0}
                />

                <circle
                  cx={point.x}
                  cy={point.y}
                  r={radius}
                  fill={node.accent ? '#8B5CF6' : '#C4B5FD'}
                  stroke="#F5F3FF"
                  className={
                    'nerve-diagram__node' +
                    (isActive ? ' is-active' : '')
                  }
                  strokeWidth={isActive ? 1.8 : isHovered ? 1.2 : 0.6}
                  style={{
                    animationDelay: ignite
                      ? `${350 + index * 75 + 180}ms`
                      : undefined,
                  }}
                />
              </g>
            );
          })}
        </g>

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
        {nodes.map((node, index) => {
          const point = polar(C, C, node.radius + 26, node.angle);
          const left = `${(point.x / SIZE) * 100}%`;
          const top = `${(point.y / SIZE) * 100}%`;
          const isHovered = hovered === node.id;
          const isActive = active === node.id;

          return (
            <span
              key={node.id}
              className={
                'nerve-diagram__label' +
                (isHovered ? ' is-hovered' : '') +
                (isActive ? ' is-active' : '') +
                (node.accent ? ' is-accent' : '')
              }
              style={{
                left,
                top,
                animationDelay: ignite
                  ? `${350 + index * 75 + 180}ms`
                  : undefined,
              }}
              onMouseEnter={() => setHovered(node.id)}
              onMouseLeave={() => setHovered(null)}
            >
              {node.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}