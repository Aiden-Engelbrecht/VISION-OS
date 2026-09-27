import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from '../components/icons';
import { findRoute } from './routes';

export function Breadcrumbs() {
  const { pathname } = useLocation();
  const match = findRoute(pathname);

  const crumbs: Array<{ label: string; to?: string }> = [];

  if (match) {
    if (match.group) {
      crumbs.push({ label: match.group });
    }

    crumbs.push({
      label: match.item.label,
      to: match.item.path,
    });

    const rest = pathname
      .slice(match.item.path.length)
      .split('/')
      .filter(Boolean);

    let cumulative = match.item.path;

    for (const segment of rest) {
      cumulative += `/${segment}`;
      crumbs.push({
        label: prettify(segment),
        to: cumulative,
      });
    }
  } else if (pathname !== '/') {
    crumbs.push({ label: 'Not found' });
  }

  if (crumbs.length === 0) {
    return <span className="breadcrumbs__current">Dashboard</span>;
  }

  const lastIndex = crumbs.length - 1;

  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      {crumbs.map((crumb, index) => {
        const isLast = index === lastIndex;

        return (
          <span
            className="breadcrumbs__item"
            key={`${crumb.label}-${index}`}
          >
            {index > 0 && (
              <ChevronRight size={14} className="breadcrumbs__sep" />
            )}

            {isLast || !crumb.to ? (
              <span className="breadcrumbs__current">{crumb.label}</span>
            ) : (
              <Link to={crumb.to} className="breadcrumbs__link">
                {crumb.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

function prettify(segment: string): string {
  return segment
    .split('-')
    .map((part) =>
      part.length > 0 ? part[0].toUpperCase() + part.slice(1) : part,
    )
    .join(' ');
}
