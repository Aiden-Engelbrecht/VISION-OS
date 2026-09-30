import { Link } from 'react-router-dom';
import type { ComponentType } from 'react';
import './HealthTiles.css';

export type HealthTone =
  | 'healthy'
  | 'attention'
  | 'critical'
  | 'inactive';

export type HealthTile = {
  to: string;
  label: string;
  status: string;
  description: string;
  tone: HealthTone;
  icon: ComponentType<{ size?: number }>;
};

export function HealthTiles({ tiles }: { tiles: HealthTile[] }) {
  return (
    <div className="health-tiles">
      {tiles.map((tile) => {
        const Icon = tile.icon;

        return (
          <Link key={tile.label} to={tile.to} className="health-tile">
            <div className="health-tile__head">
              <span className="health-tile__icon">
                <Icon size={16} />
              </span>
              <span
                className={`health-tile__dot health-tile__dot--${tile.tone}`}
                aria-hidden="true"
              />
            </div>

            <span className="health-tile__label">{tile.label}</span>
            <span
              className={`health-tile__status health-tile__status--${tile.tone}`}
            >
              {tile.status}
            </span>
            <span className="health-tile__description">
              {tile.description}
            </span>
          </Link>
        );
      })}
    </div>
  );
}