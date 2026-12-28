import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Contrast,
  Cpu,
  KeyRound,
  LogOut,
  MailWarning,
  MessageSquare,
  Mic,
  RefreshCw,
  Shield,
  XCircle,
  Zap,
} from 'lucide-react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Toggle } from '@/components/ui/Toggle';
import { APP_CONFIG, PHASE_ROADMAP } from '@/config/constants';
import type { HealthState } from '@/hooks/useBackendHealth';
import { changePassword, updateProfile } from '@/services/authService';
import type { BackendUserRead, HealthResponse } from '@/types/api';
import type { AppSettings, FontSize, ResponseStyle, ThemeMode } from '@/types/settings';
import { cn } from '@/utils/cn';
import { formatTime } from '@/utils/format';

type SettingsTab = 'appearance' | 'chat' | 'voice' | 'account' | 'system';

interface SettingsPageProps {
  user: BackendUserRead;
  settings: AppSettings;
  theme: ThemeMode;
  selectedModel: string;
  allowedModels: string[];
  healthState: HealthState;
  healthData: HealthResponse | null;
  healthError: string | null;
  lastCheckedAt: string | null;
  onUserUpdated: (user: BackendUserRead) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSetTheme: (theme: ThemeMode) => void;
  onSelectModel: (model: string) => void;
  onRefreshHealth: () => void;
  onResendVerification: () => void;
  onSignOut: () => void;
  onSignOutAll: () => void;
  onBackToChat: () => void;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof Zap }> = [
  { id: 'appearance', label: 'Appearance', icon: Zap },
  { id: 'chat', label: 'Chat & AI', icon: MessageSquare },
  { id: 'voice', label: 'Voice & Media', icon: Mic },
  { id: 'account', label: 'Account & Privacy', icon: Shield },
  { id: 'system', label: 'System Status', icon: Cpu },
];

const THEME_OPTIONS: ReadonlyArray<{
  id: ThemeMode;
  label: string;
  desc: string;
  icon: typeof Zap;
  swatches: string[];
  badge?: string;
}> = [
  {
    id: 'electric',
    label: 'Electric',
    desc: 'Electric Lime highlights & Bright Blue actions on crisp white and black',
    icon: Zap,
    swatches: ['#B5F800', '#0036FF', '#000000', '#FFFFFF'],
    badge: 'Default',
  },
  {
    id: 'monochrome',
    label: 'Monochrome',
    desc: 'Minimal black, white, and neutral greys with zero color accents',
    icon: Contrast,
    swatches: ['#000000', '#333333', '#777777', '#E5E5E5', '#FFFFFF'],
  },
];

export function SettingsPage({
  user,
  settings,
  theme,
  selectedModel,
  allowedModels,
  healthState,
  healthData,
  healthError,
  lastCheckedAt,
  onUserUpdated,
  onUpdateSettings,
  onSetTheme,
  onSelectModel,
  onRefreshHealth,
  onResendVerification,
  onSignOut,
  onSignOutAll,
  onBackToChat,
  onNotify,
}: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [displayNameDraft, setDisplayNameDraft] = useState(user.display_name);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = displayNameDraft.trim();
    if (!cleaned) return;
    setSavingProfile(true);
    try {
      const updated = await updateProfile(cleaned);
      onUserUpdated(updated);
      onNotify('Display name updated.', 'success');
    } catch (err) {
      onNotify((err as Error).message || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onNotify(res.message, 'success');
    } catch (err) {
      setPasswordError((err as Error).message || 'Failed to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border-subtle px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBackToChat}>
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Chat</span>
          </Button>
          <span className="h-4 w-px bg-border-subtle" aria-hidden="true" />
          <h1 className="font-display text-sm font-semibold text-fg">Settings</h1>
        </div>
        <Badge tone="neutral">{APP_CONFIG.phaseLabel}</Badge>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto grid w-full max-w-[920px] grid-cols-1 gap-6 md:grid-cols-[210px_1fr]">
          <nav
            className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:overflow-visible"
            aria-label="Settings sections"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition-colors cursor-pointer whitespace-nowrap',
                    isActive
                      ? 'bg-highlight font-semibold text-highlight-fg border border-highlight-border'
                      : 'font-medium text-fg-secondary border border-transparent hover:bg-hover hover:text-fg'
                  )}
                >
                  <Icon
                    className={cn(
                      'h-4 w-4',
                      isActive ? 'text-highlight-fg' : 'text-fg-muted'
                    )}
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="space-y-5 animate-fade-up">
            {activeTab === 'appearance' && (
              <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-6">
                <div>
                  <h2 className="font-display text-base font-semibold text-fg">Appearance</h2>
                  <p className="mt-1 text-xs text-fg-muted">
                    Synced with your private account settings.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <label className="block text-xs font-medium text-fg-secondary">Theme</label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {THEME_OPTIONS.map((option) => {
                      const Icon = option.icon;
                      const selected = theme === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => onSetTheme(option.id)}
                          aria-pressed={selected}
                          className={cn(
                            'flex flex-col items-start rounded-xl border p-4 text-left transition-colors cursor-pointer',
                            selected
                              ? 'border-border-strong bg-highlight-soft'
                              : 'border-border-subtle bg-surface-elevated hover:border-border-default'
                          )}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className={cn(
                                  'flex h-7 w-7 items-center justify-center rounded-lg border',
                                  selected
                                    ? 'border-highlight-border bg-highlight text-highlight-fg'
                                    : 'border-border-subtle bg-surface-muted text-fg-muted'
                                )}
                              >
                                <Icon className="h-3.5 w-3.5" />
                              </span>
                              <span className="font-display text-sm font-bold text-fg">
                                {option.label}
                              </span>
                              {option.badge && (
                                <span className="rounded-full border border-border-default bg-surface px-2 py-0.5 text-[10px] font-medium text-fg-secondary">
                                  {option.badge}
                                </span>
                              )}
                            </span>
                            {selected && (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-fg">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                          <span className="mt-2.5 text-[11px] leading-relaxed text-fg-secondary">
                            {option.desc}
                          </span>
                          <div className="mt-3 flex items-center gap-1.5" aria-hidden="true">
                            {option.swatches.map((hex) => (
                              <span
                                key={hex}
                                className="h-5 w-5 rounded-md border border-border-default"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5 border-t border-border-subtle pt-5">
                  <label className="block text-xs font-medium text-fg-secondary">
                    Message Font Size
                  </label>
                  <div className="inline-flex gap-1 rounded-xl border border-border-subtle bg-surface-muted p-1">
                    {(['small', 'medium', 'large'] as FontSize[]).map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => onUpdateSettings({ fontSize: size })}
                        className={cn(
                          'rounded-lg px-4 py-1.5 text-xs capitalize transition-colors cursor-pointer',
                          settings.fontSize === size
                            ? 'bg-highlight font-semibold text-highlight-fg shadow-sm'
                            : 'font-medium text-fg-muted hover:text-fg'
                        )}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'chat' && (
              <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-6">
                <div>
                  <h2 className="font-display text-base font-semibold text-fg">
                    Chat & AI Preferences
                  </h2>
                  <p className="mt-1 text-xs text-fg-muted">
                    Persisted per account and applied live to Google Gemini requests.
                  </p>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="anya-default-model"
                    className="block text-xs font-medium text-fg-secondary"
                  >
                    Active Gemini Model
                  </label>
                  <select
                    id="anya-default-model"
                    value={selectedModel}
                    onChange={(e) => onSelectModel(e.target.value)}
                    className="block h-9 w-full max-w-xs rounded-xl border border-border-default bg-surface-elevated px-3 font-mono text-xs text-fg focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)] cursor-pointer"
                  >
                    {allowedModels.map((model) => (
                      <option key={model} value={model} className="bg-surface text-fg">
                        {model}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-4 border-t border-border-subtle pt-5">
                  <Toggle
                    label="Send message on Enter"
                    description="Press Shift + Enter to insert a new line."
                    checked={settings.sendOnEnter}
                    onChange={(checked) => onUpdateSettings({ sendOnEnter: checked })}
                  />
                  <div className="border-t border-border-subtle pt-4">
                    <Toggle
                      label="Show message timestamps"
                      description="Display local message time under bubbles."
                      checked={settings.showTimestamps}
                      onChange={(checked) => onUpdateSettings({ showTimestamps: checked })}
                    />
                  </div>
                </div>

                <div className="space-y-2.5 border-t border-border-subtle pt-5">
                  <label className="block text-xs font-medium text-fg-secondary">
                    Response Style
                  </label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {(
                      [
                        { id: 'concise', label: 'Concise', desc: 'Short, direct answers' },
                        { id: 'balanced', label: 'Balanced', desc: 'Clear depth & pace' },
                        { id: 'detailed', label: 'Detailed', desc: 'Thorough explanations' },
                      ] as Array<{ id: ResponseStyle; label: string; desc: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ responseStyle: opt.id })}
                        className={cn(
                          'rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer',
                          settings.responseStyle === opt.id
                            ? 'border-border-strong bg-highlight-soft'
                            : 'border-border-subtle bg-surface-elevated hover:border-border-default'
                        )}
                      >
                        <div className="text-xs font-semibold text-fg">{opt.label}</div>
                        <div className="mt-0.5 text-[11px] text-fg-muted">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t border-border-subtle pt-5">
                  <label
                    htmlFor="anya-system-instructions"
                    className="block text-xs font-medium text-fg-secondary"
                  >
                    Custom System Instructions
                  </label>
                  <textarea
                    id="anya-system-instructions"
                    rows={4}
                    maxLength={4000}
                    value={settings.systemInstructions}
                    onChange={(e) => onUpdateSettings({ systemInstructions: e.target.value })}
                    placeholder="Optional guidance passed to Gemini (e.g., preferred stack, tone, formatting rules)…"
                    className="w-full rounded-xl border border-border-default bg-surface-elevated p-3 text-xs leading-relaxed text-fg placeholder:text-fg-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                  <div className="flex justify-end text-[11px] text-fg-muted">
                    {settings.systemInstructions.length} / 4000
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'voice' && (
              <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-fg">Voice & Media</h2>
                    <p className="mt-1 text-xs text-fg-muted">
                      Voice input records locally via <code className="font-mono">MediaRecorder</code> and transcribes in memory with Google Gemini (works across Chrome, Brave, Edge, and Firefox without Web Speech network errors). Playback uses your browser&apos;s Web Speech API.
                    </p>
                  </div>
                  <Badge tone="success">Active</Badge>
                </div>

                <div className="space-y-4 rounded-xl border border-border-subtle bg-surface-elevated p-4">
                  <Toggle
                    label="Prefer voice playback (TTS)"
                    description="Enables quick autoplay when you open the Listen bar on the latest assistant reply."
                    checked={settings.voiceEnabled}
                    onChange={(checked) => onUpdateSettings({ voiceEnabled: checked })}
                  />
                </div>

                <p className="text-xs text-fg-muted">
                  Click the microphone icon in the chat composer to dictate prompts, or click <strong>Listen</strong> on any ANYA reply to hear it read aloud with adjustable playback speed (0.85x–1.5x).
                </p>
              </section>
            )}

            {activeTab === 'account' && (
              <section className="space-y-5">
                {/* Profile details */}
                <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-fg">Your Account</h2>
                      <p className="mt-1 text-xs text-fg-muted">{user.email}</p>
                    </div>
                    <Badge tone={user.email_verified ? 'success' : 'warning'}>
                      {user.email_verified ? 'Email verified' : 'Email unverified'}
                    </Badge>
                  </div>

                  {!user.email_verified && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3.5 text-xs text-[var(--status-warning-fg)]">
                      <div className="flex items-center gap-2">
                        <MailWarning className="h-4 w-4 shrink-0 text-[var(--status-warning-dot)]" />
                        <span>Verify your email address to complete account setup.</span>
                      </div>
                      <Button variant="secondary" size="sm" onClick={onResendVerification}>
                        Resend email
                      </Button>
                    </div>
                  )}

                  <form onSubmit={handleSaveProfile} className="flex flex-wrap items-end gap-3">
                    <div className="min-w-[220px] flex-1 space-y-1.5">
                      <label
                        htmlFor="settings-display-name"
                        className="block text-xs font-medium text-fg-secondary"
                      >
                        Display name
                      </label>
                      <input
                        id="settings-display-name"
                        type="text"
                        required
                        maxLength={120}
                        value={displayNameDraft}
                        onChange={(e) => setDisplayNameDraft(e.target.value)}
                        className="h-9 w-full rounded-xl border border-border-default bg-surface-elevated px-3 text-sm text-fg focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                      />
                    </div>
                    <Button type="submit" variant="primary" size="md" disabled={savingProfile}>
                      {savingProfile ? 'Saving…' : 'Save name'}
                    </Button>
                  </form>
                </div>

                {/* Change password */}
                <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-primary" />
                    <h3 className="font-display text-sm font-semibold text-fg">Change Password</h3>
                  </div>
                  <p className="text-xs text-fg-muted">
                    Updating your password automatically signs out all other active devices.
                  </p>

                  {passwordError && (
                    <div className="rounded-xl border border-[var(--status-danger-soft-border)] bg-[var(--status-danger-soft-bg)] px-3.5 py-2 text-xs text-[var(--status-danger-soft-fg)]">
                      {passwordError}
                    </div>
                  )}

                  <form onSubmit={handleChangePassword} className="space-y-3 max-w-md">
                    <input
                      type="password"
                      autoComplete="current-password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      aria-label="Current password"
                      className="h-9 w-full rounded-xl border border-border-default bg-surface-elevated px-3 text-xs text-fg placeholder:text-fg-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 8 characters)"
                      aria-label="New password"
                      className="h-9 w-full rounded-xl border border-border-default bg-surface-elevated px-3 text-xs text-fg placeholder:text-fg-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Confirm new password"
                      aria-label="Confirm new password"
                      className="h-9 w-full rounded-xl border border-border-default bg-surface-elevated px-3 text-xs text-fg placeholder:text-fg-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    />
                    <Button type="submit" variant="secondary" size="sm" disabled={savingPassword}>
                      {savingPassword ? 'Updating…' : 'Update password'}
                    </Button>
                  </form>
                </div>

                {/* Sessions & Privacy */}
                <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
                  <h3 className="font-display text-sm font-semibold text-fg">
                    Sessions & Isolation
                  </h3>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-fg-muted">
                    <li>Passwords hashed with Argon2id; refresh tokens stored solely as SHA-256 hashes.</li>
                    <li>Sessions use HttpOnly, SameSite=Lax cookies with automatic refresh rotation.</li>
                    <li>Every conversation, message, and setting query is strictly scoped to your verified user ID.</li>
                  </ul>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <Button variant="secondary" size="sm" onClick={onSignOut}>
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign out</span>
                    </Button>
                    <Button variant="danger" size="sm" onClick={onSignOutAll}>
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign out all devices</span>
                    </Button>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'system' && (
              <section className="space-y-5">
                <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-fg">System Status</h2>
                      <p className="mt-1 text-xs text-fg-muted">
                        Live status from{' '}
                        <code className="font-mono">{APP_CONFIG.apiBaseUrl}/api/v1/health</code>
                      </p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={onRefreshHealth}>
                      <RefreshCw
                        className={cn('h-3.5 w-3.5', healthState === 'checking' && 'animate-spin')}
                      />
                      <span>Refresh</span>
                    </Button>
                  </div>

                  <div className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-surface-elevated px-4 py-3 text-sm">
                    {healthState === 'online' ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-fg" />
                        <span className="font-medium text-fg">Backend API online</span>
                        <span className="text-xs text-fg-muted">
                          v{healthData?.version} · {healthData?.environment}
                        </span>
                      </>
                    ) : healthState === 'checking' ? (
                      <span className="text-xs text-fg-secondary">Checking FastAPI server…</span>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4 text-fg-muted" />
                        <span className="text-xs text-fg-secondary">
                          {healthError || 'Backend unreachable.'}
                        </span>
                      </>
                    )}
                    {lastCheckedAt && (
                      <span className="ml-auto text-[11px] text-fg-muted">
                        {formatTime(lastCheckedAt)}
                      </span>
                    )}
                  </div>

                  {healthData && (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {Object.entries(healthData.components).map(([name, info]) => {
                        const labels: Record<string, string> = {
                          api: 'API',
                          database: 'Database',
                          ai_provider: 'AI Provider',
                          authentication: 'Authentication',
                          email_provider: 'Email Provider',
                        };
                        return (
                          <div
                            key={name}
                            className="rounded-xl border border-border-subtle bg-surface-elevated p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-fg">
                                {labels[name] ?? name.replace(/_/g, ' ')}
                              </span>
                              <Badge
                                tone={
                                  info.status === 'ok'
                                    ? 'success'
                                    : info.status === 'not_configured'
                                      ? 'warning'
                                      : 'danger'
                                }
                              >
                                {info.status.replace(/_/g, ' ')}
                              </Badge>
                            </div>
                            {info.detail && (
                              <p className="mt-1.5 text-[11px] text-fg-muted">{info.detail}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3">
                  <h3 className="font-display text-sm font-semibold text-fg">Project Roadmap</h3>
                  <div className="space-y-2">
                    {PHASE_ROADMAP.map((entry) => (
                      <div
                        key={entry.phase}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-elevated px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-[11px] font-semibold text-primary">
                            {entry.phase}
                          </span>
                          <span className="truncate text-fg">{entry.title}</span>
                        </div>
                        <Badge
                          tone={
                            entry.status === 'Done'
                              ? 'success'
                              : entry.status === 'Current'
                                ? 'accent'
                                : 'neutral'
                          }
                        >
                          {entry.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
