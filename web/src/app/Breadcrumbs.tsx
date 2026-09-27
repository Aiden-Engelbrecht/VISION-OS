import { Link, useLocation } from 'react-router-dom';
import { findRoute } from './routes';
import './Shell.css';

type Crumb = {
  label: string;
  to: string | null;
};

/**
 * Build a breadcrumb trail from the current URL.
 *
 * Structure:
 *   Operations          (group from routes.ts, not clickable)
 *   > Compliance        (top-level route)
 *   > Frameworks        (sub-route)
 *
 * Numeric path segments (e.g. /frameworks/10) are omitted — the
 * entity's name is shown in the page body instead. This matches
 * the pattern used by Linear, Stripe, and GitHub.
 */
function buildCrumbs(pathname: string): Crumb[] {
  const crumbs: Crumb[] = [];

  const match = findRoute(pathname);

  if (!match) return crumbs;

  if (match.group) {
    crumbs.push({ label: match.group, to: null });
  }

  crumbs.push({
    label: match.item.label,
    to: match.item.path,
  });

  // Sub-route segments under the matched item
  const subPath = pathname
    .slice(match.item.path.length)
    .replace(/^\//, '');

  if (subPath) {
    const segments = subPath.split('/');

    const labels: Record<string, string> = {
      frameworks: 'Frameworks',
      requirements: 'Requirements',
      reminders: 'Reminders',
      audit: 'Audit',
      projects: 'Projects',
      tasks: 'Tasks',
      customers: 'Customers',
      interactions: 'Interactions',
      invoices: 'Invoices',
      transactions: 'Transactions',
      time: 'Time',
      list: 'List',
      board: 'Board',
      calendar: 'Calendar',
    };

    let accumulated = match.item.path;

    for (const segment of segments) {
      // Skip numeric IDs — their name appears in the page body.
      if (/^\d+$/.test(segment)) continue;

      accumulated = `${accumulated}/${segment}`;

      const label = labels[segment] ?? capitalize(segment);

      crumbs.push({ label, to: accumulated });
    }
  }

  return crumbs;
}

function capitalize(value: string) {
  return value
    .split('-')
    .map((part) =>
      part.length > 0
        ? part.charAt(0).toUpperCase() + part.slice(1)
        : part,
    )
    .join(' ');
}

export function Breadcrumbs() {
  const { pathname } = useLocation();
  const crumbs = buildCrumbs(pathname);

  if (crumbs.length === 0) return null;

  return (
    <nav
      className="breadcrumbs"
      aria-label="Breadcrumb"
    >
      {crumbs.map((crumb, index) => {
        const isLast = index === crumbs.length - 1;

        return (
          <span className="breadcrumbs__item" key={`${crumb.label}-${index}`}>
            {index > 0 && (
              <span className="breadcrumbs__sep" aria-hidden="true">
                /
              </span>
            )}

            {isLast || !crumb.to ? (
              <span
                className="breadcrumbs__current"
                aria-current={isLast ? 'page' : undefined}
              >
                {crumb.label}
              </span>
            ) : (
              <Link
                className="breadcrumbs__link"
                to={crumb.to}
              >
                {crumb.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}