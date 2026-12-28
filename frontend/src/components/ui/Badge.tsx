import type { ReactNode } from 'react';

import { cn } from '@/utils/cn';

type BadgeTone = 'neutral' | 'accent' | 'primary' | 'success' | 'warning' | 'danger';

interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}

const toneStyles: Record<BadgeTone, string> = {
  neutral: 'bg-surface-muted text-fg-secondary border-border-subtle',
  accent: 'bg-highlight text-highlight-fg border-highlight-border font-semibold',
  primary: 'bg-primary text-primary-fg border-transparent font-semibold',
  success:
    'bg-[var(--status-success-bg)] text-[var(--status-success-fg)] border-[var(--status-success-border)] font-semibold',
  warning:
    'bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)] border-[var(--status-warning-border)]',
  danger:
    'bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)] border-[var(--status-danger-border)] font-semibold',
};

export function Badge({ children, tone = 'neutral', className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        toneStyles[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
