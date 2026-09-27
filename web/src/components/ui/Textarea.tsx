import { forwardRef } from 'react';
import type { TextareaHTMLAttributes } from 'react';
import './Input.css';

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      className={['textarea', className].filter(Boolean).join(' ')}
      {...rest}
    />
  );
});