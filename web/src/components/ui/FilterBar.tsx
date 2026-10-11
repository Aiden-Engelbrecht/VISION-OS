import type {
  FormHTMLAttributes,
  HTMLAttributes,
  LabelHTMLAttributes,
  ReactNode,
} from 'react';

import './FilterBar.css';

export interface FilterBarProps
  extends Omit<FormHTMLAttributes<HTMLFormElement>, 'children'> {
  children: ReactNode;
}

export function FilterBar({
  children,
  className = '',
  ...props
}: FilterBarProps) {
  const classes = ['filter-bar', className].filter(Boolean).join(' ');

  return (
    <form className={classes} {...props}>
      {children}
    </form>
  );
}

export interface FilterFieldProps
  extends Omit<LabelHTMLAttributes<HTMLLabelElement>, 'children'> {
  label: ReactNode;
  children: ReactNode;
  wide?: boolean;
}

export function FilterField({
  label,
  children,
  wide = false,
  className = '',
  ...props
}: FilterFieldProps) {
  const classes = [
    'filter-bar__field',
    wide ? 'filter-bar__field--wide' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <label className={classes} {...props}>
      <span className="filter-bar__label">{label}</span>
      <span className="filter-bar__control">{children}</span>
    </label>
  );
}

export interface FilterActionsProps
  extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  children: ReactNode;
}

export function FilterActions({
  children,
  className = '',
  ...props
}: FilterActionsProps) {
  const classes = ['filter-bar__actions', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} {...props}>
      {children}
    </div>
  );
}

export interface FilterMessageProps
  extends Omit<HTMLAttributes<HTMLParagraphElement>, 'children'> {
  children: ReactNode;
  tone?: 'info' | 'error';
}

export function FilterMessage({
  children,
  tone = 'info',
  className = '',
  ...props
}: FilterMessageProps) {
  const classes = [
    'filter-bar__message',
    `filter-bar__message--${tone}`,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <p
      className={classes}
      role={tone === 'error' ? 'alert' : 'status'}
      {...props}
    >
      {children}
    </p>
  );
}