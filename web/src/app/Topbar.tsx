import { Menu } from
  '../components/icons';

import { Breadcrumbs } from
  './Breadcrumbs';

import { NotificationsBell } from
  '../features/notifications/NotificationsBell';

import { GuideMeButton } from
  '../features/guided-tour/GuideMeButton';

type TopbarProps = {
  onToggleSidebar: () => void;
  onStartGuide: () => void;
  showNotifications: boolean;
};

export function Topbar({
  onToggleSidebar,
  onStartGuide,
  showNotifications,
}: TopbarProps) {
  return (
    <header className="shell__topbar">
      {/* LEFT SIDE: Menu Toggle + Breadcrumbs */}
      <div className="shell__topbar-start" style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <button
          type="button"
          className="shell__toggle"
          aria-label="Toggle navigation"
          title="Toggle navigation"
          onClick={onToggleSidebar}
        >
          <Menu size={18} />
        </button>

        <Breadcrumbs />
      </div>

      {/* RIGHT SIDE: Guide + Notifications */}
      <div 
        className="shell__topbar-actions"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
        }}
      >
        <GuideMeButton
          onClick={onStartGuide}
        />

        {showNotifications ? (
          <NotificationsBell />
        ) : null}
      </div>
    </header>
  );
}