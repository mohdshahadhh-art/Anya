import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Image as ImageIcon,
  RotateCcw,
  Settings,
  Square,
  Volume2,
} from 'lucide-react';

import { AnyaLogo } from '@/components/brand/AnyaLogo';
import { AudioPlayerBar } from '@/components/chat/AudioPlayerBar';
import { MarkdownRenderer } from '@/components/chat/MarkdownRenderer';
import { TypingIndicator } from '@/components/chat/TypingIndicator';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import type { ChatMessage } from '@/types/chat';
import type { FontSize } from '@/types/settings';
import { cn } from '@/utils/cn';
import { formatFileSize, formatTime } from '@/utils/format';

interface MessageBubbleProps {
  message: ChatMessage;
  fontSize: FontSize;
  showTimestamps: boolean;
  voiceAutoRead?: boolean;
  isLatestAssistant?: boolean;
  onCopy: (content: string) => void;
  onRegenerate: (messageId: string) => void;
  onOpenSettings: () => void;
  onNotify: (message: string) => void;
}

const fontSizeClass: Record<FontSize, string> = {
  small: 'anya-text-small',
  medium: 'anya-text-medium',
  large: 'anya-text-large',
};

export function MessageBubble({
  message,
  fontSize,
  showTimestamps,
  voiceAutoRead = false,
  isLatestAssistant = false,
  onCopy,
  onRegenerate,
  onOpenSettings,
  onNotify,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [showAudioBar, setShowAudioBar] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = () => {
    onCopy(message.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (isUser) {
    return (
      <article className="flex flex-col items-end animate-fade-up">
        <div className="max-w-[88%] sm:max-w-[76%] rounded-2xl rounded-br-md border border-border-strong bg-user-bubble px-4 py-3 text-user-bubble-fg shadow-[var(--shadow-sm)]">
          {message.attachments && message.attachments.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {message.attachments.map((att) =>
                att.type.startsWith('image/') && (att.url || att.previewUrl) ? (
                  <a
                    key={att.id}
                    href={att.url || att.previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group overflow-hidden rounded-xl border border-border-default bg-surface text-fg"
                  >
                    <img
                      src={att.url || att.previewUrl}
                      alt={att.name}
                      className="max-h-48 max-w-[240px] object-cover transition-transform duration-150 group-hover:scale-[1.02]"
                    />
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1 text-[10px] text-fg-muted">
                      <span className="max-w-[160px] truncate">{att.name}</span>
                      <span>{formatFileSize(att.size)}</span>
                    </div>
                  </a>
                ) : (
                  <div
                    key={att.id}
                    className="flex items-center gap-2 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs text-fg"
                  >
                    {att.type.startsWith('image/') ? (
                      <ImageIcon className="h-3.5 w-3.5 text-primary" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 text-primary" />
                    )}
                    <div className="min-w-0">
                      <div className="max-w-[160px] truncate font-medium text-fg">{att.name}</div>
                      <div className="text-[10px] text-fg-muted">{formatFileSize(att.size)}</div>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
          <p className={cn('whitespace-pre-wrap break-words', fontSizeClass[fontSize])}>
            {message.content}
          </p>
        </div>
        <div className="mt-1 flex items-center gap-1.5 px-1 text-[11px] text-fg-muted">
          {message.intentLabel && (
            <span className="rounded-md border border-border-subtle bg-surface-muted px-1.5 py-0.5 font-mono text-[9.5px] text-fg-secondary">
              {message.intentLabel.replace(/_/g, ' ')}
            </span>
          )}
          {showTimestamps && <span>{formatTime(message.createdAt)}</span>}
          <IconButton label="Copy message" size="xs" onClick={handleCopy}>
            {copied ? (
              <Check className="h-3 w-3 text-fg" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
          </IconButton>
        </div>
      </article>
    );
  }

  const totalTokens =
    message.promptTokens != null && message.completionTokens != null
      ? message.promptTokens + message.completionTokens
      : message.completionTokens ?? null;
  const sources = message.sources ?? [];

  return (
    <article className="group flex items-start gap-3.5 animate-fade-up">
      <div className="mt-0.5 shrink-0">
        <AnyaLogo size="sm" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span className="font-display text-xs font-semibold tracking-wide text-fg">ANYA</span>
          {message.modelName && (
            <Badge tone="neutral" className="px-2 py-0 text-[10px] font-mono">
              {message.modelName}
            </Badge>
          )}
          {message.status === 'stopped' && (
            <Badge tone="warning" className="px-2 py-0 text-[10px]">
              <Square className="h-2.5 w-2.5 fill-current" />
              Stopped
            </Badge>
          )}
          {message.status === 'error' && (
            <Badge tone="danger" className="px-2 py-0 text-[10px]">
              <AlertCircle className="h-2.5 w-2.5" />
              {message.errorCode === 'AI_NOT_CONFIGURED' ? 'API Key Needed' : 'Error'}
            </Badge>
          )}
          {showTimestamps && (
            <span className="text-[11px] text-fg-muted">{formatTime(message.createdAt)}</span>
          )}
          {totalTokens != null && message.status === 'completed' && (
            <span
              className="text-[10px] font-mono text-fg-muted"
              title={`Prompt: ${message.promptTokens ?? 0} · Output: ${message.completionTokens ?? 0}`}
            >
              {totalTokens} tok
            </span>
          )}
        </div>

        <div className={fontSizeClass[fontSize]}>
          {message.status === 'streaming' && !message.content ? (
            <TypingIndicator />
          ) : message.status === 'error' ? (
            <div className="rounded-xl border border-[var(--status-danger-soft-border)] bg-[var(--status-danger-soft-bg)] p-3.5 text-sm text-[var(--status-danger-soft-fg)]">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-2.5 min-w-0">
                  <p className="leading-relaxed">{message.content}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={() => onRegenerate(message.id)}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry</span>
                    </Button>
                    {message.errorCode === 'AI_NOT_CONFIGURED' && (
                      <Button variant="ghost" size="sm" onClick={onOpenSettings}>
                        <Settings className="h-3.5 w-3.5" />
                        <span>View Setup Status</span>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              <MarkdownRenderer content={message.content} />
              {message.status === 'streaming' && (
                <span
                  className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-primary align-middle"
                  aria-hidden="true"
                />
              )}
            </>
          )}
        </div>

        {/* RAG citations */}
        {sources.length > 0 && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setSourcesOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-highlight-border bg-highlight-soft px-2.5 py-1 text-[11px] font-semibold text-fg transition-colors hover:bg-highlight hover:text-highlight-fg cursor-pointer"
              aria-expanded={sourcesOpen}
            >
              <BookOpen className="h-3 w-3" />
              <span>
                {sources.length} {sources.length === 1 ? 'source' : 'sources'} cited
              </span>
              {sourcesOpen ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>

            {sourcesOpen && (
              <div className="mt-2 space-y-2 animate-fade-up">
                {sources.map((src, idx) => (
                  <div
                    key={`${src.document_id}-${src.chunk_index}-${idx}`}
                    className="rounded-xl border border-border-subtle bg-surface-elevated px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-fg">
                        {src.filename}
                        {src.page_number != null ? ` · p. ${src.page_number}` : ''}
                      </span>
                      <span className="font-mono text-[10px] text-fg-muted">
                        score {src.score.toFixed(2)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-fg-secondary">
                      {src.excerpt}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {message.status !== 'streaming' && message.status !== 'error' && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-fg-muted transition-colors hover:bg-hover hover:text-fg cursor-pointer"
              aria-label="Copy message"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-fg" />
                  <span className="font-semibold text-fg">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onRegenerate(message.id)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-fg-muted transition-colors hover:bg-hover hover:text-fg cursor-pointer"
              aria-label="Regenerate response"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Regenerate</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAudioBar((prev) => !prev)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                showAudioBar
                  ? 'border-highlight-border bg-highlight font-semibold text-highlight-fg'
                  : 'border-transparent text-fg-muted hover:bg-hover hover:text-fg'
              )}
              aria-label="Audio playback placeholder"
              aria-expanded={showAudioBar}
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Listen</span>
            </button>
          </div>
        )}

        {showAudioBar && (
          <AudioPlayerBar
            text={message.content}
            autoPlay={voiceAutoRead && isLatestAssistant}
            onClose={() => setShowAudioBar(false)}
            onNotify={onNotify}
          />
        )}
      </div>
    </article>
  );
}
