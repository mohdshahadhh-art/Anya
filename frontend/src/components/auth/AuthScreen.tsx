import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Contrast,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  Zap,
} from 'lucide-react';

import { AnyaLogo } from '@/components/brand/AnyaLogo';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { APP_CONFIG } from '@/config/constants';
import { forgotPassword, resetPassword } from '@/services/authService';
import type { AuthResponse } from '@/types/api';
import type { ThemeMode } from '@/types/settings';
import { cn } from '@/utils/cn';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface AuthScreenProps {
  theme: ThemeMode;
  resetToken: string | null;
  onClearResetToken: () => void;
  onToggleTheme: () => void;
  onSignIn: (email: string, password: string) => Promise<AuthResponse>;
  onSignUp: (email: string, displayName: string, password: string) => Promise<AuthResponse>;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

export function AuthScreen({
  theme,
  resetToken,
  onClearResetToken,
  onToggleTheme,
  onSignIn,
  onSignUp,
  onNotify,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(resetToken ? 'reset' : 'login');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const activeMode: AuthMode = resetToken && mode !== 'login' ? 'reset' : mode;

  const switchMode = (next: AuthMode) => {
    setError(null);
    setInfo(null);
    setPassword('');
    setConfirmPassword('');
    if (next !== 'reset' && resetToken) {
      onClearResetToken();
    }
    setMode(next);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setInfo(null);

    if (activeMode === 'register') {
      if (!displayName.trim()) {
        setError('Please enter your name.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    if (activeMode === 'reset') {
      if (password.length < 8) {
        setError('New password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (activeMode === 'login') {
        await onSignIn(email.trim(), password);
      } else if (activeMode === 'register') {
        const res = await onSignUp(email.trim(), displayName.trim(), password);
        if (res.message) {
          onNotify(res.message, res.email_sent ? 'success' : 'info');
        }
      } else if (activeMode === 'forgot') {
        const res = await forgotPassword(email.trim());
        setInfo(res.message);
      } else if (activeMode === 'reset' && resetToken) {
        const res = await resetPassword({ token: resetToken, new_password: password });
        onClearResetToken();
        setMode('login');
        setPassword('');
        setConfirmPassword('');
        setInfo(res.message);
      }
    } catch (err) {
      setError((err as Error).message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-10 anya-canvas-bg text-fg">
      <div className="absolute right-4 top-4">
        <IconButton
          label={theme === 'electric' ? 'Switch to Monochrome theme' : 'Switch to Electric theme'}
          size="md"
          onClick={onToggleTheme}
        >
          {theme === 'electric' ? <Contrast className="h-4 w-4" /> : <Zap className="h-4 w-4" />}
        </IconButton>
      </div>

      <div className="w-full max-w-[420px] animate-fade-up">
        <div className="mb-7 flex flex-col items-center text-center">
          <AnyaLogo size="lg" className="mb-4" />
          <h1 className="font-display text-2xl font-bold tracking-[-0.03em] text-fg">
            {activeMode === 'login'
              ? `Sign in to ${APP_CONFIG.name}`
              : activeMode === 'register'
                ? `Create your ${APP_CONFIG.name} account`
                : activeMode === 'forgot'
                  ? 'Reset your password'
                  : 'Choose a new password'}
          </h1>
          <p className="mt-1.5 text-sm text-fg-secondary">{APP_CONFIG.tagline}</p>
        </div>

        <div className="rounded-2xl border border-border-default bg-surface p-6 shadow-[var(--shadow-md)]">
          {(activeMode === 'login' || activeMode === 'register') && (
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface-muted p-1">
              {(
                [
                  { id: 'login', label: 'Sign In' },
                  { id: 'register', label: 'Create Account' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchMode(tab.id)}
                  className={cn(
                    'rounded-lg py-1.5 text-xs transition-colors cursor-pointer',
                    activeMode === tab.id
                      ? 'bg-highlight font-semibold text-highlight-fg shadow-sm'
                      : 'font-medium text-fg-muted hover:text-fg'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-[var(--status-danger-soft-border)] bg-[var(--status-danger-soft-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger-soft-fg)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-highlight-border bg-highlight-soft px-3.5 py-2.5 text-xs text-fg">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-fg" />
              <span>{info}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {activeMode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-fg-secondary">
                  Display name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={120}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Morgan"
                  className="h-10 w-full rounded-xl border border-border-default bg-surface-elevated px-3.5 text-sm text-fg placeholder:text-fg-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
              </div>
            )}

            {activeMode !== 'reset' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-fg-secondary">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={320}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-10 w-full rounded-xl border border-border-default bg-surface-elevated px-3.5 text-sm text-fg placeholder:text-fg-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
              </div>
            )}

            {activeMode !== 'forgot' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-fg-secondary"
                  >
                    {activeMode === 'reset' ? 'New password' : 'Password'}
                  </label>
                  {activeMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={activeMode === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={activeMode === 'login' ? 1 : 8}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={activeMode === 'login' ? 'Enter your password' : 'At least 8 characters'}
                    className="h-10 w-full rounded-xl border border-border-default bg-surface-elevated pl-3.5 pr-10 text-sm text-fg placeholder:text-fg-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-fg-muted hover:text-fg cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {(activeMode === 'register' || activeMode === 'reset') && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-fg-secondary"
                >
                  Confirm password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="h-10 w-full rounded-xl border border-border-default bg-surface-elevated px-3.5 text-sm text-fg placeholder:text-fg-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={submitting}
              className="w-full"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>
                    {activeMode === 'login'
                      ? 'Sign In'
                      : activeMode === 'register'
                        ? 'Create Account'
                        : activeMode === 'forgot'
                          ? 'Send Reset Link'
                          : 'Update Password'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          {(activeMode === 'forgot' || activeMode === 'reset') && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-xs font-medium text-fg-secondary hover:text-fg cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-fg-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-fg" />
          <span>Argon2id hashing · HttpOnly session cookies · Isolated per-user data</span>
        </div>
      </div>
    </div>
  );
}
