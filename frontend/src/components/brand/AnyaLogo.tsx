import { cn } from '@/utils/cn';

interface AnyaLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  showTagline?: boolean;
  className?: string;
}

const sizeMap = {
  xs: 'h-6 w-6 rounded-lg',
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-12 w-12 rounded-2xl',
};

export function AnyaLogo({
  size = 'sm',
  showWordmark = false,
  showTagline = false,
  className,
}: AnyaLogoProps) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span
        className={cn(
          'relative inline-flex shrink-0 items-center justify-center border',
          sizeMap[size]
        )}
        style={{
          backgroundColor: 'var(--logo-bg)',
          borderColor: 'var(--logo-border)',
          color: 'var(--logo-fg)',
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 40 40" className="h-[64%] w-[64%]" fill="none">
          <path
            d="M20 4C21.9 13.4 26.6 18.1 36 20C26.6 21.9 21.9 26.6 20 36C18.1 26.6 13.4 21.9 4 20C13.4 18.1 18.1 13.4 20 4Z"
            fill="currentColor"
          />
          <circle cx="20" cy="20" r="2.8" fill="var(--logo-bg)" />
        </svg>
      </span>
      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-[15px] font-extrabold tracking-[0.04em] text-fg">
            ANYA
          </span>
          {showTagline && (
            <span className="mt-1 text-[11px] font-normal text-fg-muted">
              Your Intelligent AI Companion
            </span>
          )}
        </div>
      )}
    </div>
  );
}
