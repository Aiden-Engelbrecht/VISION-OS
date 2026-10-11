import {
  useEffect,
  useId,
  useRef,
} from 'react';

import TaskDetail from './TaskDetail';

import './projects.css';

type TaskDrawerProps = {
  taskId: number;
  revision: number;
  permissions: string[];
  currentUserId: number;
  onClose: () => void;
  onChanged: () => void;
};

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export default function TaskDrawer({
  taskId,
  revision,
  permissions,
  currentUserId,
  onClose,
  onChanged,
}: TaskDrawerProps) {
  const drawerRef =
    useRef<HTMLElement>(null);

  const closeButtonRef =
    useRef<HTMLButtonElement>(null);

  const titleId = useId();

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof
      HTMLElement
        ? document.activeElement
        : null;

    const previousBodyOverflow =
      document.body.style.overflow;

    document.body.style.overflow =
      'hidden';

    closeButtonRef.current?.focus();

    function handleKeyDown(
      event: KeyboardEvent,
    ): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const drawer = drawerRef.current;

      if (!drawer) {
        return;
      }

      const focusableElements =
        Array.from(
          drawer.querySelectorAll<HTMLElement>(
            FOCUSABLE_SELECTOR,
          ),
        ).filter(
          (element) =>
            !element.hasAttribute(
              'disabled',
            ) &&
            element.getAttribute(
              'aria-hidden',
            ) !== 'true',
        );

      if (
        focusableElements.length === 0
      ) {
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
        activeElement === firstElement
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
      handleKeyDown,
    );

    return () => {
      document.removeEventListener(
        'keydown',
        handleKeyDown,
      );

      document.body.style.overflow =
        previousBodyOverflow;

      previouslyFocused?.focus();
    };
  }, [onClose]);

  return (
    <div className="pm-drawer-layer">
      <button
        type="button"
        className="pm-drawer-backdrop"
        aria-label="Close task details"
        onClick={onClose}
      />

      <aside
        ref={drawerRef}
        className="pm-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="pm-drawer__header">
          <p
            id={titleId}
            className="pm-drawer__label"
          >
            Task
          </p>

          <button
            ref={closeButtonRef}
            type="button"
            className="pm-drawer__close"
            aria-label="Close task details"
            title="Close"
            onClick={onClose}
          >
            <span aria-hidden="true">
              ×
            </span>
          </button>
        </header>

        <div className="pm-drawer__body">
          <TaskDetail
            taskId={taskId}
            revision={revision}
            permissions={permissions}
            currentUserId={
              currentUserId
            }
            embedded
            onChanged={onChanged}
          />
        </div>
      </aside>
    </div>
  );
}