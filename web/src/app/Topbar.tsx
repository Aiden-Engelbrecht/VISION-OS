import { Menu as MenuIcon } from '../components/icons';
import { Breadcrumbs } from './Breadcrumbs';
import { NotificationsBell } from '../features/notifications/NotificationsBell';

export function Topbar({
  onToggleSidebar,
  showNotifications,
}: {
  onToggleSidebar: () => void;
  showNotifications: boolean;
}) {
  return (
    <header className="shell__topbar">
      <div className="shell__topbar-left">
        <button
          type="button"
          className="shell__toggle"
          aria-label="Toggle sidebar"
          onClick={onToggleSidebar}
        >
          <MenuIcon size={18} />
        </button>

        <Breadcrumbs />
      </div>

      <div className="shell__topbar-right">
        {showNotifications && <NotificationsBell />}
      </div>
    </header>
  );
}
