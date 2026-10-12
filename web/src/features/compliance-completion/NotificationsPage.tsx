import { Navigate } from 'react-router-dom';

export default function NotificationsPage({
  businessId: _businessId,
  permissions: _permissions,
  onOpenCompliance: _onOpenCompliance,
  onOpenActions: _onOpenActions,
}: {
  businessId: number;
  permissions: string[];
  onOpenCompliance?: () => void;
  onOpenActions?: () => void;
}) {
  return (
    <Navigate
      to="/dashboard"
      replace
    />
  );
}