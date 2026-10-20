import {
  useState,
} from 'react';

import {
  NavLink,
} from 'react-router-dom';

import { Signet } from
  '../components/brand/Signet';

import {
  ChevronDown,
  FileText,
  LogOut,
} from '../components/icons';

import { Tooltip } from
  '../components/ui';

import {
  bottomRoutes,
  visibleGroups,
} from './routes';

export function Sidebar({
  businessName,
  userName,
  userRole,
  permissions,
  collapsed,
  onSignOut,
}: {
  businessName: string;
  userName: string;
  userRole: string;
  permissions: string[];
  collapsed: boolean;
  onSignOut:
    () => void | Promise<void>;
}) {
  const groups =
    visibleGroups(permissions);

  const [
    userMenuOpen,
    setUserMenuOpen,
  ] = useState(false);

  const canOpenReviewerConsole =
    permissions.includes(
      'verification_hub.review',
    );

  const initials = userName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <aside className="shell__sidebar">
      <div
        className="shell__brand"
        data-tour="workspace-brand"
      >
        <span className="shell__brand-mark">
          <Signet
            size={20}
            animate={false}
          />
        </span>

        <div className="shell__brand-text">
          <span className="shell__brand-name">
            VISION-OS
          </span>

          <span
            className="shell__brand-business"
            title={businessName}
          >
            {businessName}
          </span>
        </div>
      </div>

      <nav
        className="shell__nav"
        aria-label="Main"
      >
        {groups.map(
          (group, index) => (
            <div
              className="shell__group"
              key={
                group.group ??
                `g-${index}`
              }
            >
              {group.group ? (
                <div className="shell__group-label">
                  {group.group}
                </div>
              ) : null}

              {group.items.map(
                (item) => {
                  const Icon =
                    item.icon;

                  const link = (
                    <NavLink
                      to={item.path}
                      data-tour={
                        item.tourId
                      }
                      className={({
                        isActive,
                      }) =>
                        isActive
                          ? 'shell__item is-active'
                          : 'shell__item'
                      }
                    >
                      {Icon ? (
                        <Icon
                          size={18}
                        />
                      ) : null}

                      <span className="shell__item-label">
                        {item.label}
                      </span>
                    </NavLink>
                  );

                  return (
                    <div
                      className="shell__item-wrap"
                      key={item.path}
                    >
                      {collapsed ? (
                        <Tooltip
                          label={
                            item.label
                          }
                        >
                          {link}
                        </Tooltip>
                      ) : (
                        link
                      )}
                    </div>
                  );
                },
              )}
            </div>
          ),
        )}
      </nav>

      <div className="shell__footer">
        {bottomRoutes.map(
          (item) => {
            const Icon = item.icon;

            const link = (
              <NavLink
                to={item.path}
                data-tour={
                  item.tourId
                }
                className={({
                  isActive,
                }) =>
                  isActive
                    ? 'shell__item is-active'
                    : 'shell__item'
                }
              >
                {Icon ? (
                  <Icon size={18} />
                ) : null}

                <span className="shell__item-label">
                  {item.label}
                </span>
              </NavLink>
            );

            return (
              <div
                className="shell__item-wrap"
                key={item.path}
              >
                {collapsed ? (
                  <Tooltip
                    label={item.label}
                  >
                    {link}
                  </Tooltip>
                ) : (
                  link
                )}
              </div>
            );
          },
        )}

        <div className="user-menu">
          <button
            type="button"
            className="shell__user"
            aria-haspopup="menu"
            aria-expanded={
              userMenuOpen
            }
            onClick={() =>
              setUserMenuOpen(
                (open) => !open,
              )
            }
          >
            <span className="shell__user-avatar">
              {initials}
            </span>

            <span className="shell__user-text">
              <span className="shell__user-name">
                {userName}
              </span>

              <span className="shell__user-role">
                {userRole}
              </span>
            </span>

            <ChevronDown size={14} />
          </button>

          {userMenuOpen ? (
            <div
              className="user-menu__panel"
              role="menu"
            >
              <div className="user-menu__identity">
                <strong>
                  {userName}
                </strong>

                <span>
                  {userRole}
                </span>
              </div>

              {canOpenReviewerConsole ? (
                <>
                  <div className="user-menu__section-label">
                    Simulation mode
                  </div>

                  <NavLink
                    to="/verification-reviewer"
                    className="user-menu__reviewer"
                    role="menuitem"
                    onClick={() =>
                      setUserMenuOpen(
                        false,
                      )
                    }
                  >
                    <FileText
                      size={16}
                    />

                    <span>
                      Open Reviewer
                      Console
                    </span>
                  </NavLink>

                  <div className="user-menu__divider" />
                </>
              ) : null}

              <button
                type="button"
                className="user-menu__signout"
                role="menuitem"
                onClick={() => {
                  setUserMenuOpen(
                    false,
                  );

                  void onSignOut();
                }}
              >
                <LogOut size={16} />

                <span>
                  Sign out
                </span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </aside>
  );
}