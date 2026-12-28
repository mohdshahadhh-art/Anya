import { useRef, useState } from 'react';
import { Check, LogOut, MailWarning, Settings, ShieldCheck } from 'lucide-react';

import { Badge } from '@/components/ui/Badge';
import { useClickOutside } from '@/hooks/useClickOutside';
import type { BackendUserRead } from '@/types/api';
import { cn } from '@/utils/cn';

interface ProfilePopoverProps {
  user: BackendUserRead;
  collapsed: boolean;
  onOpenSettings: () => void;
  onResendVerification: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ProfilePopover({
  user,
  collapsed,
  onOpenSettings,
  onResendVerification,
  onSignOut,
}: ProfilePopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useClickOutside(containerRef, () => setOpen(false), open);

  const initials = getInitials(user.display_name);

  return (
    <div ref={containerRef} className="relative">
      {open && (
        <div
          className={cn(
            'absolute bottom-full z-40 mb-2 w-64 rounded-2xl border border-border-strong bg-surface-elevated p-2 shadow-[var(--shadow-md)] animate-fade-up',
            collapsed ? 'left-0' : 'left-0 right-0 w-auto'
          )}
          role="menu"
        >
          <div className="px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-display text-sm font-bold text-fg">
                {user.display_name}
              </span>
              <Badge tone={user.email_verified ? 'success' : 'warning'}>
                {user.email_verified ? 'Verified' : 'Unverified'}
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-xs text-fg-muted">{user.email}</p>
          </div>

          <div className="my-1.5 border-t border-border-subtle" />

          {!user.email_verified && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onResendVerification();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-medium text-fg transition-colors hover:bg-hover cursor-pointer"
              role="menuitem"
            >
              <MailWarning className="h-4 w-4 shrink-0" />
              <span>Resend verification email</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenSettings();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-medium text-fg-secondary transition-colors hover:bg-hover hover:text-fg cursor-pointer"
            role="menuitem"
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span>Settings & Account</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-medium text-[var(--status-danger-soft-fg)] transition-colors hover:bg-[var(--status-danger-soft-bg)] cursor-pointer"
            role="menuitem"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Sign out</span>
          </button>

          <div className="my-1.5 border-t border-border-subtle" />

          <div className="flex items-center gap-2 px-2.5 py-1 text-[11px] text-fg-muted">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-fg" />
            <span className="truncate">Isolated private workspace</span>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Open profile menu"
        title={collapsed ? `${user.display_name} (${user.email})` : undefined}
        className={cn(
          'flex w-full items-center rounded-xl border border-transparent transition-colors duration-150 cursor-pointer',
          'hover:bg-hover hover:border-border-subtle',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
          open && 'bg-hover border-border-strong',
          collapsed ? 'justify-center p-1.5' : 'gap-2.5 px-2 py-2'
        )}
      >
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-highlight text-xs font-bold text-highlight-fg">
          {initials}
          {user.email_verified && (
            <span
              className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-sidebar bg-primary text-primary-fg"
              aria-hidden="true"
            >
              <Check className="h-2 w-2" />
            </span>
          )}
        </span>
        {!collapsed && (
          <div className="min-w-0 flex-1 text-left">
            <div className="truncate text-[13px] font-semibold text-fg">{user.display_name}</div>
            <div className="truncate text-[11px] text-fg-muted">{user.email}</div>
          </div>
        )}
      </button>
    </div>
  );
}
