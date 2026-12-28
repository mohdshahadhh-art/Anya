import type { ButtonHTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

type ButtonVariant = 'primary' | 'highlight' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-primary-fg hover:bg-primary-hover border border-transparent shadow-sm disabled:opacity-45',
  highlight:
    'bg-highlight text-highlight-fg hover:bg-highlight-hover border border-highlight-border shadow-sm disabled:opacity-45',
  secondary:
    'bg-surface-elevated text-fg border border-border-default hover:bg-hover hover:border-border-strong disabled:opacity-45',
  ghost:
    'bg-transparent text-fg-secondary border border-transparent hover:bg-hover hover:text-fg disabled:opacity-45',
  danger:
    'bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-soft-fg)] border border-[var(--status-danger-soft-border)] hover:opacity-85 disabled:opacity-45',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-9 px-3.5 text-sm rounded-lg gap-2',
  lg: 'h-10 px-4.5 text-sm rounded-xl gap-2',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed cursor-pointer',
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      {...props}
    />
  );
}
