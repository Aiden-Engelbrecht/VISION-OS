import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';

import { IconButton } from './IconButton';
import './Drawer.css';

export type DrawerSize = 'default' | 'wide';

export interface DrawerProps {
  open: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: DrawerSize;
  locked?: boolean;
  className?: string;
  onClose: () => void;
}

const FOCUSABLE_ELEMENTS = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function Drawer({
  open,
  title,
  subtitle,
  children,
  footer,
  size = 'default',
  locked = false,
  className = '',
  onClose,
}: DrawerProps) {
  const drawerRef = useRef<HTMLElement>(null);

  const previouslyFocusedRef =
    useRef<HTMLElement | null>(null);

  const onCloseRef = useRef(onClose);
  const lockedRef = useRef(locked);

  const titleId = useId();
  const subtitleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
    lockedRef.current = locked;
  }, [onClose, locked]);

  useEffect(() => {
    if (!open) {
      return;
    }

    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow = 'hidden';

    const focusFrame =
      window.requestAnimationFrame(() => {
        drawerRef.current?.focus();
      });

    function handleDocumentKeyDown(
      event: KeyboardEvent,
    ) {
      if (event.key === 'Escape') {
        if (!lockedRef.current) {
          event.preventDefault();
          onCloseRef.current();
        }

        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const drawer = drawerRef.current;

      if (!drawer) {
        return;
      }

      const focusableElements = Array.from(
        drawer.querySelectorAll<HTMLElement>(
          FOCUSABLE_ELEMENTS,
        ),
      ).filter(
        (element) =>
          !element.hasAttribute('disabled') &&
          element.getAttribute('aria-hidden') !==
            'true' &&
          element.offsetParent !== null,
      );

      if (focusableElements.length === 0) {
        event.preventDefault();
        drawer.focus();
        return;
      }

      const firstElement =
        focusableElements[0];

      const lastElement =
        focusableElements[
          focusableElements.length - 1
        ];

      const activeElement =
        document.activeElement;

      if (
        event.shiftKey &&
        (activeElement === firstElement ||
          activeElement === drawer)
      ) {
        event.preventDefault();
        lastElement.focus();
        return;
      }

      if (
        !event.shiftKey &&
        activeElement === lastElement
      ) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    document.addEventListener(
      'keydown',
      handleDocumentKeyDown,
    );

    return () => {
      window.cancelAnimationFrame(focusFrame);

      document.removeEventListener(
        'keydown',
        handleDocumentKeyDown,
      );

      document.body.style.overflow =
        previousOverflow;

      const previouslyFocused =
        previouslyFocusedRef.current;

      if (
        previouslyFocused &&
        document.contains(previouslyFocused)
      ) {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  function handleClose() {
    if (!locked) {
      onClose();
    }
  }

  function handleBackdropKeyDown(
    event: ReactKeyboardEvent<HTMLDivElement>,
  ) {
    if (
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault();
      handleClose();
    }
  }

  const drawerClasses = [
    'drawer',
    `drawer--${size}`,
    open ? 'is-open' : '',
    locked ? 'is-locked' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      {open ? (
        <div
          className="drawer-backdrop"
          role="button"
          tabIndex={locked ? -1 : 0}
          aria-label="Close drawer"
          aria-disabled={locked}
          onClick={handleClose}
          onKeyDown={handleBackdropKeyDown}
        />
      ) : null}

      <aside
        ref={drawerRef}
        className={drawerClasses}
        role="dialog"
        aria-modal={open ? true : undefined}
        aria-hidden={!open}
        aria-labelledby={titleId}
        aria-describedby={
          subtitle ? subtitleId : undefined
        }
        inert={!open}
        tabIndex={-1}
      >
        <header className="drawer__header">
          <div className="drawer__heading">
            <h2
              id={titleId}
              className="drawer__title"
            >
              {title}
            </h2>

            {subtitle ? (
              <p
                id={subtitleId}
                className="drawer__subtitle"
              >
                {subtitle}
              </p>
            ) : null}
          </div>

          <IconButton
            label={
              locked
                ? 'Please wait'
                : 'Close drawer'
            }
            disabled={locked}
            onClick={handleClose}
          >
            <svg
              aria-hidden="true"
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M18 6L6 18M6 6L18 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </IconButton>
        </header>

        <div className="drawer__body">
          {children}
        </div>

        {footer ? (
          <footer className="drawer__footer">
            {footer}
          </footer>
        ) : null}
      </aside>
    </>
  );
}