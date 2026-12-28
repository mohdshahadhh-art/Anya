import { useMemo, useState } from 'react';
import {
  Contrast,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Shield,
  X,
  Zap,
} from 'lucide-react';

import { AnyaLogo } from '@/components/brand/AnyaLogo';
import { ConversationItem } from '@/components/layout/ConversationItem';
import { ProfilePopover } from '@/components/profile/ProfilePopover';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Modal } from '@/components/ui/Modal';
import type { HealthState } from '@/hooks/useBackendHealth';
import type { BackendUserRead } from '@/types/api';
import type { ActiveView, Conversation } from '@/types/chat';
import type { ThemeMode } from '@/types/settings';
import { cn } from '@/utils/cn';
import { groupConversations } from '@/utils/format';

interface SidebarProps {
  user: BackendUserRead;
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: ActiveView;
  collapsed: boolean;
  mobileOpen: boolean;
  searchQuery: string;
  loadingList: boolean;
  loadError: string | null;
  theme: ThemeMode;
  healthState: HealthState;
  onSearchChange: (q: string) => void;
  onRetryLoad: () => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onTogglePin: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  activeDocCount: number;
  onOpenDocuments: () => void;
  onOpenAdmin: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onResendVerification: () => void;
  onSignOut: () => void;
}

const healthMeta: Record<HealthState, { dotStyle: string; label: string }> = {
  online: { dotStyle: 'var(--status-success-dot)', label: 'API Online' },
  degraded: { dotStyle: 'var(--status-warning-dot)', label: 'API Degraded' },
  offline: { dotStyle: 'var(--text-muted)', label: 'API Offline' },
  checking: { dotStyle: 'var(--brand-primary)', label: 'Checking API…' },
};

export function Sidebar({
  user,
  conversations,
  activeConversationId,
  activeView,
  collapsed,
  mobileOpen,
  searchQuery,
  loadingList,
  loadError,
  theme,
  healthState,
  onSearchChange,
  onRetryLoad,
  onToggleCollapse,
  onCloseMobile,
  onNewChat,
  onSelectConversation,
  onTogglePin,
  onRename,
  onDelete,
  activeDocCount,
  onOpenDocuments,
  onOpenAdmin,
  onOpenSettings,
  onToggleTheme,
  onResendVerification,
  onSignOut,
}: SidebarProps) {
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const groups = useMemo(() => groupConversations(conversations), [conversations]);
  const statusInfo = healthMeta[healthState];

  const navItemClass = (active: boolean) =>
    cn(
      'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-[13px] transition-colors cursor-pointer',
      active
        ? 'bg-highlight text-highlight-fg border border-highlight-border font-semibold'
        : 'text-fg-secondary border border-transparent hover:bg-hover hover:text-fg font-medium'
    );

  const renderInner = (isCollapsed: boolean, isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col bg-sidebar text-fg">
      {/* Brand header */}
      <div
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-border-subtle px-3',
          isCollapsed ? 'justify-center' : 'justify-between'
        )}
      >
        {!isCollapsed ? (
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (isMobileDrawer) onCloseMobile();
            }}
            className="focus-visible:outline-none cursor-pointer"
            aria-label="ANYA home"
          >
            <AnyaLogo size="sm" showWordmark />
          </button>
        ) : (
          <IconButton label="Expand sidebar" onClick={onToggleCollapse}>
            <PanelLeftOpen className="h-4 w-4" />
          </IconButton>
        )}

        {!isCollapsed &&
          (isMobileDrawer ? (
            <IconButton label="Close menu" onClick={onCloseMobile}>
              <X className="h-4 w-4" />
            </IconButton>
          ) : (
            <IconButton label="Collapse sidebar" onClick={onToggleCollapse}>
              <PanelLeftClose className="h-4 w-4" />
            </IconButton>
          ))}
      </div>

      {/* Primary action + Search */}
      <div className={cn('shrink-0 px-3 pt-3', isCollapsed && 'flex flex-col items-center gap-2')}>
        {isCollapsed ? (
          <>
            <IconButton
              label="New Chat"
              size="md"
              onClick={onNewChat}
              className="bg-primary text-primary-fg hover:bg-primary-hover hover:text-primary-fg shadow-sm"
            >
              <Plus className="h-4 w-4" />
            </IconButton>
            <IconButton label="Search conversations" size="md" onClick={onToggleCollapse}>
              <Search className="h-4 w-4" />
            </IconButton>
          </>
        ) : (
          <>
            <Button
              variant="primary"
              size="md"
              className="w-full px-3 rounded-xl"
              onClick={() => {
                onNewChat();
                if (isMobileDrawer) onCloseMobile();
              }}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <Plus className="h-4 w-4" />
                  <span>New Chat</span>
                </span>
                <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-primary-fg">
                  Ctrl K
                </span>
              </span>
            </Button>

            <div className="relative mt-2.5">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-muted" />
              <input
                id={isMobileDrawer ? 'anya-search-mobile' : 'anya-search-desktop'}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search conversations…"
                aria-label="Search conversations"
                className="h-9 w-full rounded-xl border border-border-default bg-surface pl-8 pr-7 text-[13px] text-fg placeholder:text-fg-muted transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-fg-muted hover:text-fg cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Conversation history list */}
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {!isCollapsed ? (
          loadError ? (
            <div className="mt-10 px-4 text-center space-y-2">
              <p className="text-xs font-medium text-fg-secondary">{loadError}</p>
              <Button variant="secondary" size="sm" onClick={onRetryLoad}>
                Retry
              </Button>
            </div>
          ) : loadingList ? (
            <div className="mt-6 space-y-2 px-2">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-8 rounded-xl bg-hover animate-pulse" />
              ))}
            </div>
          ) : groups.length > 0 ? (
            <div className="space-y-4">
              {groups.map((group) => (
                <section key={group.label}>
                  <h3 className="mb-1.5 px-2.5 text-[11px] font-bold tracking-wider text-fg-muted uppercase">
                    {group.label}
                  </h3>
                  <div className="space-y-0.5">
                    {group.items.map((conv) => (
                      <ConversationItem
                        key={conv.id}
                        conversation={conv}
                        active={activeView === 'chat' && conv.id === activeConversationId}
                        onSelect={() => {
                          onSelectConversation(conv.id);
                          if (isMobileDrawer) onCloseMobile();
                        }}
                        onTogglePin={() => onTogglePin(conv.id)}
                        onRename={(next) => onRename(conv.id, next)}
                        onRequestDelete={() => setDeleteTarget(conv)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="mt-10 px-4 text-center">
              <p className="text-xs font-semibold text-fg-secondary">No conversations yet</p>
              <p className="mt-1 text-[11px] text-fg-muted">
                {searchQuery
                  ? `Nothing matches "${searchQuery}".`
                  : 'Send a message to start your first saved chat.'}
              </p>
            </div>
          )
        ) : (
          <div className="flex flex-col items-center gap-1 pt-2">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: statusInfo.dotStyle }}
              title={`Backend: ${statusInfo.label}`}
              aria-label={`Backend: ${statusInfo.label}`}
            />
          </div>
        )}
      </div>

      {/* Footer controls */}
      <div className="shrink-0 border-t border-border-subtle p-2.5 space-y-1.5">
        {!isCollapsed ? (
          <>
            <div className="flex items-center justify-between px-2 py-1 text-[11px] text-fg-muted">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    healthState === 'checking' && 'animate-pulse'
                  )}
                  style={{ backgroundColor: statusInfo.dotStyle }}
                />
                <span>{statusInfo.label}</span>
              </span>
              <span className="rounded-md border border-border-subtle bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fg-secondary">
                {theme === 'electric' ? 'Electric' : 'Mono'}
              </span>
            </div>

            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => {
                  onOpenAdmin();
                  if (isMobileDrawer) onCloseMobile();
                }}
                className={navItemClass(activeView === 'admin')}
              >
                <Shield className="h-4 w-4 shrink-0" />
                <span>Admin Dashboard</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onOpenDocuments();
                if (isMobileDrawer) onCloseMobile();
              }}
              className={cn(navItemClass(activeView === 'documents'), 'justify-between')}
            >
              <span className="inline-flex items-center gap-2">
                <FileText className="h-4 w-4 shrink-0" />
                <span>Documents & RAG</span>
              </span>
              {activeDocCount > 0 && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[10px] font-bold',
                    activeView === 'documents'
                      ? 'bg-surface text-fg'
                      : 'bg-highlight text-highlight-fg border border-highlight-border'
                  )}
                >
                  {activeDocCount}
                </span>
              )}
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  if (isMobileDrawer) onCloseMobile();
                }}
                className={cn(navItemClass(activeView === 'settings'), 'flex-1')}
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>Settings</span>
              </button>
              <IconButton
                label={
                  theme === 'electric' ? 'Switch to Monochrome theme' : 'Switch to Electric theme'
                }
                size="md"
                onClick={onToggleTheme}
                className="border border-border-subtle bg-surface hover:border-border-strong"
              >
                {theme === 'electric' ? (
                  <Contrast className="h-4 w-4" />
                ) : (
                  <Zap className="h-4 w-4" />
                )}
              </IconButton>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            {user.role === 'admin' && (
              <IconButton
                label="Admin Dashboard"
                size="md"
                active={activeView === 'admin'}
                onClick={onOpenAdmin}
              >
                <Shield className="h-4 w-4" />
              </IconButton>
            )}
            <IconButton
              label="Documents & RAG"
              size="md"
              active={activeView === 'documents'}
              onClick={onOpenDocuments}
            >
              <FileText className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Settings"
              size="md"
              active={activeView === 'settings'}
              onClick={onOpenSettings}
            >
              <Settings className="h-4 w-4" />
            </IconButton>
            <IconButton
              label={
                theme === 'electric' ? 'Switch to Monochrome theme' : 'Switch to Electric theme'
              }
              size="md"
              onClick={onToggleTheme}
            >
              {theme === 'electric' ? (
                <Contrast className="h-4 w-4" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
            </IconButton>
          </div>
        )}

        <ProfilePopover
          user={user}
          collapsed={isCollapsed}
          onOpenSettings={() => {
            onOpenSettings();
            if (isMobileDrawer) onCloseMobile();
          }}
          onResendVerification={onResendVerification}
          onSignOut={onSignOut}
        />
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden md:block shrink-0 border-r border-border-subtle transition-[width] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]',
          collapsed ? 'w-[64px]' : 'w-[280px]'
        )}
        aria-label="Sidebar navigation"
      >
        {renderInner(collapsed, false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 backdrop-blur-xs animate-fade-in"
            style={{ backgroundColor: 'var(--backdrop-overlay)' }}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[min(85vw,300px)] border-r border-border-strong shadow-[var(--shadow-md)] animate-fade-in">
            {renderInner(false, true)}
          </aside>
        </div>
      )}

      <Modal
        open={deleteTarget !== null}
        title="Delete conversation?"
        description={
          deleteTarget
            ? `“${deleteTarget.title}” and all its messages will be permanently deleted from SQLite.`
            : undefined
        }
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (deleteTarget) onDelete(deleteTarget.id);
                setDeleteTarget(null);
              }}
            >
              Delete
            </Button>
          </>
        }
      />
    </>
  );
}
