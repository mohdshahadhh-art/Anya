import { CheckCircle2, Info, X } from 'lucide-react';

import { cn } from '@/utils/cn';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'info' | 'success';
}

interface ToastViewportProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-[calc(100vw-2.5rem)]"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            'pointer-events-auto flex items-center gap-2.5 rounded-xl border border-border-default bg-surface-elevated px-3.5 py-2.5 text-xs font-medium text-fg shadow-[var(--shadow-md)] animate-fade-up'
          )}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-fg" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-primary" />
          )}
          <span className="leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="ml-1 rounded p-0.5 text-fg-muted hover:text-fg cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
