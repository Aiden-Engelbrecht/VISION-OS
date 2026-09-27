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

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <>
      {open && (
        <div
          className="drawer__backdrop"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={open ? 'drawer is-open' : 'drawer'}
        role="dialog"
        aria-modal={open}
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
    </>
  );
}