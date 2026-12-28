import type { ButtonHTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: 'xs' | 'sm' | 'md';
  active?: boolean;
}

const sizeMap = {
  xs: 'h-6 w-6 rounded-md',
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-9 w-9 rounded-lg',
};

export function IconButton({
  label,
  size = 'sm',
  active = false,
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={props.title ?? label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center transition-colors duration-150 cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
        'disabled:opacity-40 disabled:cursor-not-allowed',
        active
          ? 'bg-highlight text-highlight-fg border border-highlight-border'
          : 'text-fg-secondary border border-transparent hover:bg-hover hover:text-fg',
        sizeMap[size],
        className
      )}
      {...props}
    />
  );
}
