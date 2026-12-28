import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  FileText,
  MessageSquare,
  RefreshCw,
  Shield,
  Users,
} from 'lucide-react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  fetchAdminOverview,
  fetchAdminUsers,
  updateAdminUser,
} from '@/services/adminService';
import type { AdminOverviewResponse, AdminUserSummary } from '@/types/api';
import { cn } from '@/utils/cn';

interface AdminPageProps {
  currentUserId: string;
  onBackToChat: () => void;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

export function AdminPage({ currentUserId, onBackToChat, onNotify }: AdminPageProps) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, usr] = await Promise.all([fetchAdminOverview(), fetchAdminUsers()]);
      setOverview(ov);
      setUsers(usr);
    } catch (err) {
      setError((err as Error).message || 'Could not load admin analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleActive = async (target: AdminUserSummary) => {
    setBusyUserId(target.id);
    try {
      const updated = await updateAdminUser(target.id, { is_active: !target.is_active });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      onNotify(
        `${updated.email} ${updated.is_active ? 'activated' : 'deactivated'}.`,
        'success'
      );
      void loadData();
    } catch (err) {
      onNotify((err as Error).message || 'Failed to update user.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleRole = async (target: AdminUserSummary) => {
    const nextRole = target.role === 'admin' ? 'user' : 'admin';
    setBusyUserId(target.id);
    try {
      const updated = await updateAdminUser(target.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      onNotify(`${updated.email} role changed to ${updated.role}.`, 'success');
    } catch (err) {
      onNotify((err as Error).message || 'Failed to change role.');
    } finally {
      setBusyUserId(null);
    }
  };

  const maxDaily = overview
    ? Math.max(
        1,
        ...overview.daily_activity.map((d) => d.user_messages + d.assistant_messages)
      )
    : 1;
  const maxIntent = overview
    ? Math.max(1, ...overview.intent_distribution.map((i) => i.count))
    : 1;
  const maxModel = overview ? Math.max(1, ...overview.model_usage.map((m) => m.count)) : 1;
  const totalTokens = overview
    ? overview.totals.total_prompt_tokens + overview.totals.total_completion_tokens
    : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border-subtle px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBackToChat}>
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Chat</span>
          </Button>
          <span className="h-4 w-px bg-border-subtle" aria-hidden="true" />
          <h1 className="font-display text-sm font-semibold text-fg">Admin Dashboard</h1>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="accent">
            <Shield className="h-3 w-3" />
            Admin Only
          </Badge>
          <Button variant="secondary" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            <span>Refresh</span>
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto w-full max-w-[1040px] space-y-6 animate-fade-up">
          {error && (
            <div className="rounded-xl border border-[var(--status-danger-soft-border)] bg-[var(--status-danger-soft-bg)] px-4 py-3 text-xs text-[var(--status-danger-soft-fg)]">
              {error}
            </div>
          )}

          {overview && (
            <>
              {/* KPI cards */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  {
                    label: 'Users',
                    value: overview.totals.users,
                    sub: `${overview.totals.verified_users} verified · ${overview.totals.active_users} active`,
                    icon: Users,
                  },
                  {
                    label: 'Conversations',
                    value: overview.totals.conversations,
                    sub: `${overview.totals.messages} total messages`,
                    icon: MessageSquare,
                  },
                  {
                    label: 'RAG Library',
                    value: overview.totals.documents,
                    sub: `${overview.totals.document_chunks} chunks · ${overview.totals.attachments} images`,
                    icon: FileText,
                  },
                  {
                    label: 'Gemini Tokens',
                    value: totalTokens.toLocaleString(),
                    sub: `${overview.totals.total_prompt_tokens.toLocaleString()} in · ${overview.totals.total_completion_tokens.toLocaleString()} out`,
                    icon: Activity,
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.label}
                      className="rounded-2xl border border-border-subtle bg-surface p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-fg-muted">{card.label}</span>
                        <Icon className="h-4 w-4 text-primary" />
                      </div>
                      <div className="mt-2 font-display text-2xl font-bold text-fg">
                        {card.value}
                      </div>
                      <div className="mt-1 text-[11px] text-fg-muted">{card.sub}</div>
                    </div>
                  );
                })}
              </div>

              {/* 14-day activity bar chart */}
              <section className="rounded-2xl border border-border-subtle bg-surface p-5">
                <div className="flex items-center gap-2 mb-4">
                  <BarChart3 className="h-4 w-4 text-primary" />
                  <h2 className="font-display text-sm font-bold text-fg">
                    Message Activity (Last 14 Days, UTC)
                  </h2>
                </div>
                <div className="grid h-36 grid-cols-14 items-end gap-1.5 pt-4">
                  {overview.daily_activity.map((point) => {
                    const total = point.user_messages + point.assistant_messages;
                    const heightPct = total > 0 ? Math.max(8, Math.round((total / maxDaily) * 100)) : 3;
                    return (
                      <div
                        key={point.date}
                        className="group flex h-full flex-col items-center justify-end gap-1.5"
                        title={`${point.date}: ${point.user_messages} user / ${point.assistant_messages} assistant`}
                      >
                        <div className="flex w-full flex-1 items-end justify-center">
                          <div
                            className={cn(
                              'w-full max-w-[26px] rounded-t-md transition-opacity',
                              total > 0
                                ? 'bg-[var(--chart-primary)] group-hover:opacity-85'
                                : 'bg-[var(--chart-track)]'
                            )}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[9px] text-fg-muted">
                          {point.date.slice(8)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Intent & Model distributions */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3">
                  <h3 className="font-display text-sm font-semibold text-fg">
                    ML Intent Distribution
                  </h3>
                  {overview.intent_distribution.length === 0 ? (
                    <p className="text-xs text-fg-muted">No classified prompts yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {overview.intent_distribution.map((item) => (
                        <div key={item.label} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-mono text-fg-secondary">
                              {item.label.replace(/_/g, ' ')}
                            </span>
                            <span className="font-mono text-fg">{item.count}</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-[var(--chart-track)]">
                            <div
                              className="h-full rounded-full border border-border-strong/20 bg-[var(--chart-secondary)]"
                              style={{ width: `${Math.round((item.count / maxIntent) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3">
                  <h3 className="font-display text-sm font-semibold text-fg">Model Usage</h3>
                  {overview.model_usage.length === 0 ? (
                    <p className="text-xs text-fg-muted">No assistant replies recorded yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {overview.model_usage.map((item) => (
                        <div key={item.label} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-mono text-fg-secondary">{item.label}</span>
                            <span className="font-mono text-fg">{item.count}</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-[var(--chart-track)]">
                            <div
                              className="h-full rounded-full bg-[var(--chart-tertiary)]"
                              style={{ width: `${Math.round((item.count / maxModel) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}

          {/* Users directory */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-fg">Registered Accounts</h2>
              <Badge tone="neutral">{users.length} accounts</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-fg-muted">
                    <th className="pb-2.5 pr-4 font-medium">User</th>
                    <th className="pb-2.5 pr-4 font-medium">Role</th>
                    <th className="pb-2.5 pr-4 font-medium">Status</th>
                    <th className="pb-2.5 pr-4 font-medium">Usage</th>
                    <th className="pb-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/60">
                  {users.map((u) => {
                    const isSelf = u.id === currentUserId;
                    const busy = busyUserId === u.id;
                    return (
                      <tr key={u.id}>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-fg">{u.display_name}</div>
                          <div className="text-[11px] text-fg-muted">{u.email}</div>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge tone={u.role === 'admin' ? 'accent' : 'neutral'}>{u.role}</Badge>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex flex-wrap gap-1">
                            <Badge tone={u.is_active ? 'success' : 'danger'}>
                              {u.is_active ? 'active' : 'disabled'}
                            </Badge>
                            {u.email_verified && <Badge tone="success">verified</Badge>}
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-[11px] text-fg-secondary">
                          {u.conversation_count}c · {u.message_count}m · {u.document_count}d
                        </td>
                        <td className="py-3 text-right">
                          {isSelf ? (
                            <span className="text-[11px] text-fg-muted">You</span>
                          ) : (
                            <div className="inline-flex gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={busy}
                                onClick={() => void handleToggleRole(u)}
                              >
                                {u.role === 'admin' ? 'Demote' : 'Make admin'}
                              </Button>
                              <Button
                                variant={u.is_active ? 'danger' : 'secondary'}
                                size="sm"
                                disabled={busy}
                                onClick={() => void handleToggleActive(u)}
                              >
                                {u.is_active ? 'Disable' : 'Enable'}
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
