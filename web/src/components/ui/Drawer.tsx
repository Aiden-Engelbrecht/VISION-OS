import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { X } from '../icons';
import { IconButton } from './IconButton';
import './Drawer.css';

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;

    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', handle);
    return () => document.removeEventListener('keydown', handle);
  }, [open, onClose]);

  return (
    <aside
      className={open ? 'drawer is-open' : 'drawer'}
      role="complementary"
      aria-hidden={!open}
    >
      <header className="drawer__header">
        <div className="drawer__heading">
          <h2 className="drawer__title">{title}</h2>
          {subtitle && (
            <div className="drawer__subtitle">{subtitle}</div>
          )}
        </div>

        <IconButton
          label="Close"
          variant="ghost"
          size="sm"
          onClick={onClose}
        >
          <X size={16} />
        </IconButton>
      </header>

      <div className="drawer__body">{children}</div>

      {footer && (
        <footer className="drawer__footer">{footer}</footer>
      )}
    </aside>
  );
}