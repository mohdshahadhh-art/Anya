import { cn } from '@/utils/cn';

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Toggle({ checked, onChange, label, description, disabled = false }: ToggleProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-sm font-medium text-fg">{label}</div>
        {description && <p className="mt-0.5 text-xs text-fg-muted">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent transition-colors duration-200 cursor-pointer',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
          'disabled:opacity-45 disabled:cursor-not-allowed'
        )}
        style={{
          backgroundColor: checked ? 'var(--toggle-on-bg)' : 'var(--toggle-off-bg)',
        }}
      >
        <span
          className={cn(
            'inline-block h-4 w-4 rounded-full shadow-sm transition-transform duration-200',
            checked ? 'translate-x-5.5' : 'translate-x-1'
          )}
          style={{ backgroundColor: 'var(--toggle-knob)' }}
        />
      </button>
    </div>
  );
}
