import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

import { IconButton } from '@/components/ui/IconButton';

interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
}

export function Modal({ open, title, description, onClose, children, footer }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="anya-modal-title"
    >
      <div
        className="absolute inset-0 backdrop-blur-xs"
        style={{ backgroundColor: 'var(--backdrop-overlay)' }}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="relative z-10 w-full max-w-md rounded-2xl border border-border-default bg-surface-elevated p-5 shadow-[var(--shadow-md)] animate-fade-up"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="anya-modal-title" className="font-display text-base font-semibold text-fg">
              {title}
            </h3>
            {description && <p className="mt-1.5 text-sm text-fg-secondary">{description}</p>}
          </div>
          <IconButton label="Close dialog" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconButton>
        </div>
        {children && <div className="mt-4">{children}</div>}
        {footer && <div className="mt-5 flex items-center justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}
