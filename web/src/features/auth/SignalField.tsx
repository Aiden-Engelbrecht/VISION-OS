import { useEffect, useRef } from 'react';

type Node = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hub: boolean;
  moduleId?: string;
  anchorX?: number;
  anchorY?: number;
};

type Connection = {
  a: number;
  b: number;
  born: number;
  life: number;
  strength: number;
};

type Packet = {
  from: number;
  to: number;
  progress: number;
  speed: number;
  arrived: boolean;
};

const NODE_COUNT = 55;
const HUB_COUNT = 8;
const NODE_RADIUS = 1.3;
const HUB_RADIUS = 2.0;
const DRIFT_SPEED = 0.10;
const CONNECT_RANGE = 150;
const CONNECT_LIFE_MIN = 1400;
const CONNECT_LIFE_MAX = 3000;
const PACKET_INTERVAL_MS = 900;
const PACKET_SPEED = 0.016;

const NODE_COLOR = 'rgba(122, 128, 98, 0.55)';
const HUB_COLOR = 'rgba(122, 128, 98, 0.85)';
const LINK_COLOR = 'rgba(122, 128, 98, 0.32)';
const PACKET_COLOR = 'rgba(217, 200, 180, 1)';

const MODULE_ANCHORS: Array<{
  id: string;
  xPct: number;
  yPct: number;
}> = [
  { id: 'compliance', xPct: 0.50, yPct: 0.06 },
  { id: 'projects',   xPct: 0.82, yPct: 0.18 },
  { id: 'crm',        xPct: 0.94, yPct: 0.50 },
  { id: 'finance',    xPct: 0.82, yPct: 0.82 },
  { id: 'audit',      xPct: 0.50, yPct: 0.94 },
  { id: 'actions',    xPct: 0.18, yPct: 0.82 },
  { id: 'users',      xPct: 0.06, yPct: 0.50 },
  { id: 'nerve',      xPct: 0.18, yPct: 0.18 },
];

export function SignalField({
  className,
  onPulse,
}: {
  className?: string;
  onPulse?: (moduleId: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onPulseRef = useRef(onPulse);

  useEffect(() => {
    onPulseRef.current = onPulse;
  }, [onPulse]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const nodes: Node[] = [];
    const connections: Connection[] = [];
    const packets: Packet[] = [];

    let raf = 0;
    let lastPacket = performance.now();
    let lastFrame = performance.now();
    let disposed = false;

    function resize() {
      if (!canvas || !ctx) return;

      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function seed() {
      nodes.length = 0;
      connections.length = 0;
      packets.length = 0;

      for (let i = 0; i < HUB_COUNT; i += 1) {
        const anchor = MODULE_ANCHORS[i];
        const jitterX = (Math.random() - 0.5) * 0.05;
        const jitterY = (Math.random() - 0.5) * 0.05;
        const angle = Math.random() * Math.PI * 2;
        const speed = DRIFT_SPEED * 0.5;
        const ax = (anchor.xPct + jitterX) * width;
        const ay = (anchor.yPct + jitterY) * height;

        nodes.push({
          x: ax,
          y: ay,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          hub: true,
          moduleId: anchor.id,
          anchorX: ax,
          anchorY: ay,
        });
      }

      for (let i = HUB_COUNT; i < NODE_COUNT; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = DRIFT_SPEED * (0.6 + Math.random() * 0.8);

        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          hub: false,
        });
      }
    }

    function step(dt: number) {
      for (const n of nodes) {
        n.x += n.vx * dt;
        n.y += n.vy * dt;

        if (n.hub && n.anchorX !== undefined && n.anchorY !== undefined) {
          const dx = n.x - n.anchorX;
          const dy = n.y - n.anchorY;
          if (Math.abs(dx) > 28) n.vx *= -1;
          if (Math.abs(dy) > 28) n.vy *= -1;
        } else {
          if (n.x < 0 || n.x > width) n.vx *= -1;
          if (n.y < 0 || n.y > height) n.vy *= -1;
        }

        n.x = Math.max(0, Math.min(width, n.x));
        n.y = Math.max(0, Math.min(height, n.y));
      }
    }

    function updateConnections(now: number) {
      for (let i = connections.length - 1; i >= 0; i -= 1) {
        const c = connections[i];
        if (now - c.born > c.life) {
          connections.splice(i, 1);
        }
      }

      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const a = nodes[i];
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;

          if (d2 > CONNECT_RANGE * CONNECT_RANGE) continue;

          const exists = connections.some(
            (c) =>
              (c.a === i && c.b === j) ||
              (c.a === j && c.b === i),
          );

          if (exists) continue;

          const hubBoost = (a.hub ? 0.45 : 0) + (b.hub ? 0.45 : 0);
          const probability = 0.05 + hubBoost;

          if (Math.random() < probability) {
            const life =
              CONNECT_LIFE_MIN +
              Math.random() * (CONNECT_LIFE_MAX - CONNECT_LIFE_MIN);

            connections.push({
              a: i,
              b: j,
              born: now,
              life,
              strength: 0.7 + Math.random() * 0.3,
            });
          }
        }
      }
    }

    function spawnPacket(now: number) {
      if (now - lastPacket < PACKET_INTERVAL_MS) return;
      lastPacket = now;

      if (connections.length === 0) return;

      const hubConnections = connections.filter(
        (c) => nodes[c.a].hub || nodes[c.b].hub,
      );

      const pool =
        hubConnections.length > 0 ? hubConnections : connections;
      const c = pool[Math.floor(Math.random() * pool.length)];

      const from = nodes[c.a].hub ? c.b : c.a;
      const to = nodes[c.a].hub ? c.a : c.b;

      packets.push({
        from,
        to,
        progress: 0,
        speed: PACKET_SPEED * (0.8 + Math.random() * 0.6),
        arrived: false,
      });
    }

    function updatePackets(dt: number) {
      for (let i = packets.length - 1; i >= 0; i -= 1) {
        const p = packets[i];
        p.progress += p.speed * dt;

        if (!p.arrived && p.progress >= 0.94) {
          p.arrived = true;
          const target = nodes[p.to];
          if (target.hub && target.moduleId && onPulseRef.current) {
            onPulseRef.current(target.moduleId);
          }
        }

        if (p.progress >= 1) packets.splice(i, 1);
      }
    }

    function draw(now: number) {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      for (const c of connections) {
        const a = nodes[c.a];
        const b = nodes[c.b];
        const age = now - c.born;
        const fade =
          age < 300
            ? age / 300
            : age > c.life - 400
              ? Math.max(0, (c.life - age) / 400)
              : 1;

        ctx.strokeStyle = LINK_COLOR;
        ctx.globalAlpha = fade * c.strength;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;

      for (const n of nodes) {
        ctx.fillStyle = n.hub ? HUB_COLOR : NODE_COLOR;
        ctx.beginPath();
        ctx.arc(
          n.x,
          n.y,
          n.hub ? HUB_RADIUS : NODE_RADIUS,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      for (const p of packets) {
        const a = nodes[p.from];
        const b = nodes[p.to];
        const x = a.x + (b.x - a.x) * p.progress;
        const y = a.y + (b.y - a.y) * p.progress;

        ctx.fillStyle = PACKET_COLOR;
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function loop(now: number) {
      if (disposed) return;
      const dt = Math.min(2, (now - lastFrame) / 16.667);
      lastFrame = now;
      step(dt);
      updateConnections(now);
      spawnPacket(now);
      updatePackets(dt);
      draw(now);
      raf = requestAnimationFrame(loop);
    }

    function handleResize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      resize();
      seed();
    }

    resize();
    seed();

    if (reduceMotion) {
      updateConnections(performance.now());
      draw(performance.now());
      return () => {
        disposed = true;
      };
    }

    raf = requestAnimationFrame(loop);

    const ro = new ResizeObserver(handleResize);
    ro.observe(canvas);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-hidden="true"
    />
  );
}