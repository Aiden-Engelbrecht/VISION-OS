import { useNavigate } from 'react-router-dom';
import { Bell } from '../../components/icons';

export function NotificationsBell() {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      className="shell__toggle"
      aria-label="Open notifications"
      title="Notifications"
      onClick={() => navigate('/notifications')}
    >
      <Bell size={18} />
    </button>
  );
}