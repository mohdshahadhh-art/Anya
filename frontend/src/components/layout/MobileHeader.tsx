import { Contrast, Menu, Plus, Zap } from 'lucide-react';

import { AnyaLogo } from '@/components/brand/AnyaLogo';
import { IconButton } from '@/components/ui/IconButton';
import type { ActiveView } from '@/types/chat';
import type { ThemeMode } from '@/types/settings';

interface MobileHeaderProps {
  title: string;
  activeView: ActiveView;
  theme: ThemeMode;
  onOpenMenu: () => void;
  onNewChat: () => void;
  onToggleTheme: () => void;
}

export function MobileHeader({
  title,
  activeView,
  theme,
  onOpenMenu,
  onNewChat,
  onToggleTheme,
}: MobileHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border-subtle bg-sidebar px-3 md:hidden">
      <div className="flex min-w-0 items-center gap-2">
        <IconButton label="Open navigation menu" size="md" onClick={onOpenMenu}>
          <Menu className="h-5 w-5" />
        </IconButton>
        <AnyaLogo size="xs" />
        <span className="truncate font-display text-sm font-bold text-fg">
          {activeView === 'settings'
            ? 'Settings'
            : activeView === 'documents'
              ? 'Documents'
              : activeView === 'admin'
                ? 'Admin'
                : title}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <IconButton
          label={theme === 'electric' ? 'Switch to Monochrome theme' : 'Switch to Electric theme'}
          size="md"
          onClick={onToggleTheme}
        >
          {theme === 'electric' ? <Contrast className="h-4 w-4" /> : <Zap className="h-4 w-4" />}
        </IconButton>
        <IconButton label="New Chat" size="md" onClick={onNewChat}>
          <Plus className="h-5 w-5" />
        </IconButton>
      </div>
    </header>
  );
}
