import { forwardRef } from 'react';
import type { SelectHTMLAttributes } from 'react';
import './Input.css';

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement>
>(function Select({ className, children, ...rest }, ref) {
  return (
    <select
      ref={ref}
      className={['select', className].filter(Boolean).join(' ')}
      {...rest}
    >
      {children}
    </select>
  );
});