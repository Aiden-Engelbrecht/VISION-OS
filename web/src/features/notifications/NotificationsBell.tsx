import { Bell } from '../../components/icons';

export function NotificationsBell() {
  return (
    <button
      type="button"
      className="shell__toggle"
      aria-label="Notifications"
      title="Notifications"
    >
      <Bell size={18} />
    </button>
  );
}
