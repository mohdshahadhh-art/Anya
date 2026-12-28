import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MailWarning, X } from 'lucide-react';

import { AdminPage } from '@/components/admin/AdminPage';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { AnyaLogo } from '@/components/brand/AnyaLogo';
import { ChatView } from '@/components/chat/ChatView';
import { DocumentsPage } from '@/components/documents/DocumentsPage';
import { AppShell } from '@/components/layout/AppShell';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Sidebar } from '@/components/layout/Sidebar';
import { SettingsPage } from '@/components/settings/SettingsPage';
import { Button } from '@/components/ui/Button';
import { ToastViewport, type ToastItem } from '@/components/ui/Toast';
import { DEFAULT_SETTINGS, STORAGE_KEYS } from '@/config/constants';
import { useAuth } from '@/hooks/useAuth';
import { useBackendHealth } from '@/hooks/useBackendHealth';
import { useConversations } from '@/hooks/useConversations';
import { useDocuments } from '@/hooks/useDocuments';
import { useTheme } from '@/hooks/useTheme';
import { resendVerificationEmail } from '@/services/authService';
import { fetchUserSettings, patchUserSettings } from '@/services/chatService';
import type { BackendUserRead } from '@/types/api';
import type { ActiveView } from '@/types/chat';
import type { AppSettings, ThemeMode } from '@/types/settings';
import { createId } from '@/utils/format';
import { readStorage, writeStorage } from '@/utils/storage';

const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];

interface AuthenticatedWorkspaceProps {
  user: BackendUserRead;
  theme: ThemeMode;
  onSetTheme: (theme: ThemeMode) => void;
  onUserUpdated: (user: BackendUserRead) => void;
  onSignOut: () => void;
  onSignOutAll: () => void;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

function AuthenticatedWorkspace({
  user,
  theme,
  onSetTheme,
  onUserUpdated,
  onSignOut,
  onSignOutAll,
  onNotify,
}: AuthenticatedWorkspaceProps) {
  const health = useBackendHealth();

  const [settings, setSettings] = useState<AppSettings>({ ...DEFAULT_SETTINGS });
  const [selectedModel, setSelectedModel] = useState<string>(() =>
    readStorage<string>(STORAGE_KEYS.selectedModel, 'gemini-3.5-flash-lite')
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.sidebarCollapsed, false)
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeView, setActiveView] = useState<ActiveView>('chat');
  const [composerFocusTick, setComposerFocusTick] = useState(0);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [resending, setResending] = useState(false);
  const settingsSyncTimerRef = useRef<number | null>(null);

  const allowedModels = health.data?.ai.allowed_models?.length
    ? health.data.ai.allowed_models
    : FALLBACK_MODELS;
  const effectiveModel = allowedModels.includes(selectedModel)
    ? selectedModel
    : health.data?.ai.default_model ?? allowedModels[0];

  const chat = useConversations(effectiveModel, onNotify);
  const docs = useDocuments(onNotify);
  const activeDocuments = docs.documents.filter(
    (doc) => docs.selectedDocIds.includes(doc.id) && doc.status === 'ready'
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchUserSettings(controller.signal)
      .then((remote) => {
        onSetTheme(remote.theme === 'monochrome' ? 'monochrome' : 'electric');
        setSettings((prev) => ({
          ...prev,
          responseStyle: remote.response_style,
          fontSize: remote.font_size,
          sendOnEnter: remote.send_on_enter,
          showTimestamps: remote.show_timestamps,
          voiceEnabled: remote.voice_enabled,
          systemInstructions: remote.system_instructions ?? '',
        }));
      })
      .catch(() => {
        // Keep defaults quietly if temporarily offline
      });
    return () => controller.abort();
  }, [user.id, onSetTheme]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.selectedModel, effectiveModel);
  }, [effectiveModel]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.sidebarCollapsed, sidebarCollapsed);
  }, [sidebarCollapsed]);

  useEffect(() => {
    return () => {
      if (settingsSyncTimerRef.current !== null) {
        window.clearTimeout(settingsSyncTimerRef.current);
      }
    };
  }, []);

  const persistSettingsDebounced = useCallback(
    (patch: Parameters<typeof patchUserSettings>[0]) => {
      if (settingsSyncTimerRef.current !== null) {
        window.clearTimeout(settingsSyncTimerRef.current);
      }
      settingsSyncTimerRef.current = window.setTimeout(() => {
        void patchUserSettings(patch).catch(() => {});
      }, 300);
    },
    []
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        persistSettingsDebounced({
          response_style: next.responseStyle,
          font_size: next.fontSize,
          send_on_enter: next.sendOnEnter,
          show_timestamps: next.showTimestamps,
          voice_enabled: next.voiceEnabled,
          system_instructions: next.systemInstructions,
        });
        return next;
      });
    },
    [persistSettingsDebounced]
  );

  const handleSetTheme = useCallback(
    (nextTheme: ThemeMode) => {
      onSetTheme(nextTheme);
      persistSettingsDebounced({ theme: nextTheme });
    },
    [onSetTheme, persistSettingsDebounced]
  );

  const handleToggleTheme = useCallback(() => {
    const next: ThemeMode = theme === 'electric' ? 'monochrome' : 'electric';
    handleSetTheme(next);
  }, [handleSetTheme, theme]);

  const handleNewChat = useCallback(() => {
    chat.startNewChat();
    setActiveView('chat');
    setComposerFocusTick((tick) => tick + 1);
  }, [chat]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      chat.selectConversation(id);
      setActiveView('chat');
    },
    [chat]
  );

  const handleCopy = useCallback(
    async (content: string) => {
      try {
        await navigator.clipboard.writeText(content);
        onNotify('Copied to clipboard', 'success');
      } catch {
        onNotify('Clipboard access unavailable in this browser context.');
      }
    },
    [onNotify]
  );

  const handleResendVerification = useCallback(async () => {
    setResending(true);
    try {
      const res = await resendVerificationEmail();
      onNotify(res.message, res.email_sent ? 'success' : 'info');
    } catch (err) {
      onNotify((err as Error).message || 'Could not send verification email.');
    } finally {
      setResending(false);
    }
  }, [onNotify]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNewChat]);

  return (
    <AppShell
      sidebar={
        <Sidebar
          user={user}
          conversations={chat.filteredConversations}
          activeConversationId={chat.activeConversationId}
          activeView={activeView}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          searchQuery={chat.searchQuery}
          loadingList={chat.loadingList}
          loadError={chat.loadError}
          theme={theme}
          healthState={health.state}
          onSearchChange={chat.setSearchQuery}
          onRetryLoad={() => void chat.refreshConversations()}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onNewChat={handleNewChat}
          onSelectConversation={handleSelectConversation}
          onTogglePin={chat.togglePinConversation}
          onRename={chat.renameConversation}
          onDelete={chat.deleteConversation}
          activeDocCount={activeDocuments.length}
          onOpenDocuments={() => setActiveView('documents')}
          onOpenAdmin={() => setActiveView('admin')}
          onOpenSettings={() => setActiveView('settings')}
          onToggleTheme={handleToggleTheme}
          onResendVerification={() => void handleResendVerification()}
          onSignOut={onSignOut}
        />
      }
      mobileHeader={
        <MobileHeader
          title={chat.activeConversation?.title ?? 'ANYA'}
          activeView={activeView}
          theme={theme}
          onOpenMenu={() => setMobileMenuOpen(true)}
          onNewChat={handleNewChat}
          onToggleTheme={handleToggleTheme}
        />
      }
    >
      {!user.email_verified && !bannerDismissed && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-2 text-xs text-[var(--status-warning-fg)]">
          <div className="flex items-center gap-2 min-w-0">
            <MailWarning className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning-dot)]" />
            <span className="truncate">
              Please verify <strong className="font-medium">{user.email}</strong> using the link sent to your inbox.
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={resending}
              onClick={() => void handleResendVerification()}
            >
              {resending ? 'Sending…' : 'Resend'}
            </Button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss verification notice"
              className="rounded p-1 text-fg-muted hover:text-fg cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {activeView === 'chat' ? (
        <ChatView
          conversation={chat.activeConversation}
          loadingMessages={chat.loadingMessages}
          settings={settings}
          isGenerating={chat.isGenerating}
          sidebarCollapsed={sidebarCollapsed}
          healthState={health.state}
          aiConfigured={health.data?.ai.configured ?? false}
          selectedModel={effectiveModel}
          allowedModels={allowedModels}
          activeDocuments={activeDocuments}
          composerFocusTick={composerFocusTick}
          onSelectModel={setSelectedModel}
          onExpandSidebar={() => setSidebarCollapsed(false)}
          onOpenDocuments={() => setActiveView('documents')}
          onRemoveDocument={docs.toggleSelectDoc}
          onUploadDocument={docs.uploadFile}
          onOpenSettings={() => setActiveView('settings')}
          onSend={chat.sendMessage}
          onStop={chat.stopGeneration}
          onRegenerate={chat.regenerateMessage}
          onCopy={handleCopy}
          onNotify={onNotify}
        />
      ) : activeView === 'documents' ? (
        <DocumentsPage
          documents={docs.documents}
          loading={docs.loading}
          uploading={docs.uploading}
          selectedDocIds={docs.selectedDocIds}
          onUpload={docs.uploadFile}
          onDelete={docs.deleteDocument}
          onToggleSelect={docs.toggleSelectDoc}
          onBackToChat={() => setActiveView('chat')}
        />
      ) : activeView === 'admin' && user.role === 'admin' ? (
        <AdminPage
          currentUserId={user.id}
          onBackToChat={() => setActiveView('chat')}
          onNotify={onNotify}
        />
      ) : (
        <SettingsPage
          user={user}
          settings={settings}
          theme={theme}
          selectedModel={effectiveModel}
          allowedModels={allowedModels}
          healthState={health.state}
          healthData={health.data}
          healthError={health.error}
          lastCheckedAt={health.lastCheckedAt}
          onUserUpdated={onUserUpdated}
          onUpdateSettings={handleUpdateSettings}
          onSetTheme={handleSetTheme}
          onSelectModel={setSelectedModel}
          onRefreshHealth={() => void health.checkHealth()}
          onResendVerification={() => void handleResendVerification()}
          onSignOut={onSignOut}
          onSignOutAll={onSignOutAll}
          onBackToChat={() => setActiveView('chat')}
          onNotify={onNotify}
        />
      )}
    </AppShell>
  );
}

export function App() {
  const { theme, setTheme, toggleTheme } = useTheme();
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: 'info' | 'success' = 'info') => {
      const id = createId('toast');
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => dismissToast(id), 3600);
    },
    [dismissToast]
  );

  const auth = useAuth(notify);

  const handleSignOut = useCallback(async () => {
    await auth.signOut();
    notify('Signed out.', 'info');
  }, [auth, notify]);

  const handleSignOutAll = useCallback(async () => {
    try {
      await auth.signOutAll();
      notify('Signed out of all devices.', 'info');
    } catch (err) {
      notify((err as Error).message || 'Could not revoke all sessions.');
    }
  }, [auth, notify]);

  return (
    <>
      {auth.checkingSession ? (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-4 anya-canvas-bg text-fg">
          <AnyaLogo size="md" />
          <div className="inline-flex items-center gap-2 text-xs text-fg-muted">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
            <span>Checking session…</span>
          </div>
        </div>
      ) : auth.user ? (
        <AuthenticatedWorkspace
          key={auth.user.id}
          user={auth.user}
          theme={theme}
          onSetTheme={setTheme}
          onUserUpdated={auth.setUser}
          onSignOut={() => void handleSignOut()}
          onSignOutAll={() => void handleSignOutAll()}
          onNotify={notify}
        />
      ) : (
        <AuthScreen
          theme={theme}
          resetToken={auth.resetToken}
          onClearResetToken={auth.clearResetToken}
          onToggleTheme={toggleTheme}
          onSignIn={auth.signIn}
          onSignUp={auth.signUp}
          onNotify={notify}
        />
      )}

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default App;
