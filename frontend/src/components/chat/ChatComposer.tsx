import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  ArrowUp,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Square,
  X,
} from 'lucide-react';

import { IconButton } from '@/components/ui/IconButton';
import { APP_CONFIG } from '@/config/constants';
import { useVoiceInput } from '@/hooks/useVoiceInput';
import {
  deleteAttachment,
  resolveAttachmentUrl,
  uploadImageAttachment,
} from '@/services/documentService';
import type { BackendDocumentSummary } from '@/types/api';
import type { AttachmentItem } from '@/types/chat';
import { cn } from '@/utils/cn';
import { formatFileSize } from '@/utils/format';

interface ChatComposerProps {
  draft: string;
  onDraftChange: (value: string) => void;
  sendOnEnter: boolean;
  isGenerating: boolean;
  composerFocusTick: number;
  activeDocuments: BackendDocumentSummary[];
  onRemoveDocument: (id: string) => void;
  onUploadDocument: (file: File) => Promise<BackendDocumentSummary | null>;
  onOpenDocuments: () => void;
  onSend: (content: string, attachments: AttachmentItem[], documentIds: string[]) => void;
  onStop: () => void;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

export function ChatComposer({
  draft,
  onDraftChange,
  sendOnEnter,
  isGenerating,
  composerFocusTick,
  activeDocuments,
  onRemoveDocument,
  onUploadDocument,
  onOpenDocuments,
  onSend,
  onStop,
  onNotify,
}: ChatComposerProps) {
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const voice = useVoiceInput({
    onFinalTranscript: (transcript) => {
      const separator = draft.trim().length > 0 ? ' ' : '';
      onDraftChange(`${draft}${separator}${transcript}`);
    },
    onError: (msg) => onNotify(msg, 'info'),
  });

  useEffect(() => {
    textareaRef.current?.focus();
  }, [composerFocusTick]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  const canSend =
    !isGenerating && !uploading && (draft.trim().length > 0 || attachments.length > 0);

  const handleSubmit = () => {
    if (!canSend) return;
    if (voice.isListening) voice.stop();
    const docIds = activeDocuments.map((d) => d.id);
    onSend(draft, attachments, docIds);
    onDraftChange('');
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && sendOnEnter && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const handleFilesSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (selected.length === 0) return;

    setUploading(true);
    try {
      for (const file of selected) {
        const dotIdx = file.name.lastIndexOf('.');
        const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
        const isImage = file.type.startsWith('image/') || IMAGE_EXTENSIONS.has(ext);

        if (isImage) {
          if (attachments.length >= APP_CONFIG.maxAttachments) {
            onNotify(`Up to ${APP_CONFIG.maxAttachments} image attachments per message.`);
            continue;
          }
          try {
            const uploaded = await uploadImageAttachment(file);
            setAttachments((prev) => [
              ...prev,
              {
                id: uploaded.id,
                name: uploaded.filename,
                size: uploaded.size_bytes,
                type: uploaded.mime_type,
                url: resolveAttachmentUrl(uploaded.url),
              },
            ]);
            onNotify(`Image "${uploaded.filename}" ready for Gemini vision.`, 'success');
          } catch (err) {
            onNotify((err as Error).message || `Failed to upload "${file.name}".`);
          }
        } else {
          await onUploadDocument(file);
        }
      }
    } finally {
      setUploading(false);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
    void deleteAttachment(id).catch(() => {});
  };

  return (
    <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6 sm:pb-5">
      <div className="mx-auto w-full max-w-[780px]">
        {(voice.isListening || voice.isTranscribing) && (
          <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-highlight-border bg-highlight-soft px-3.5 py-2 text-xs text-fg animate-fade-up">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg',
                  voice.isListening && 'animate-pulse'
                )}
              >
                {voice.isTranscribing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mic className="h-3.5 w-3.5" />
                )}
              </span>
              <span className="truncate text-fg-secondary">
                {voice.isTranscribing ? (
                  <>
                    <strong className="font-medium text-fg">Transcribing with Gemini…</strong>
                  </>
                ) : (
                  <>
                    <strong className="font-medium text-fg">
                      Recording {Math.floor(voice.elapsedSeconds / 60)}:
                      {String(voice.elapsedSeconds % 60).padStart(2, '0')}
                    </strong>{' '}
                    · Click stop to transcribe
                  </>
                )}
              </span>
            </div>
            {voice.isListening && (
              <div className="flex shrink-0 items-center gap-1">
                <IconButton label="Cancel recording" size="xs" onClick={voice.cancel}>
                  <X className="h-3.5 w-3.5" />
                </IconButton>
                <IconButton label="Stop and transcribe" size="xs" onClick={voice.stop}>
                  <Square className="h-3 w-3 fill-current" />
                </IconButton>
              </div>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-border-default bg-surface-elevated shadow-[var(--shadow-composer)] transition-colors focus-within:border-border-strong focus-within:ring-1 focus-within:ring-[var(--focus-ring)]">
          {/* Active RAG documents & uploaded image chips */}
          {(attachments.length > 0 || activeDocuments.length > 0) && (
            <div className="flex flex-wrap gap-2 border-b border-border-subtle px-3.5 pt-3 pb-2.5">
              {activeDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center gap-2 rounded-xl border border-highlight-border bg-highlight px-2.5 py-1.5 text-xs text-highlight-fg"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-highlight-fg" />
                  <div className="min-w-0">
                    <div className="max-w-[160px] truncate font-semibold text-highlight-fg">
                      {doc.filename}
                    </div>
                    <div className="text-[10px] opacity-80">
                      RAG · {doc.chunk_count} {doc.chunk_count === 1 ? 'chunk' : 'chunks'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveDocument(doc.id)}
                    aria-label={`Detach ${doc.filename}`}
                    className="ml-0.5 rounded-md p-0.5 text-highlight-fg opacity-75 transition-opacity hover:opacity-100 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}

              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-xl border border-border-default bg-surface px-2.5 py-1.5 text-xs"
                >
                  {att.url ? (
                    <img
                      src={att.url}
                      alt={att.name}
                      className="h-7 w-7 rounded-md object-cover border border-border-subtle"
                    />
                  ) : (
                    <ImageIcon className="h-4 w-4 text-primary" />
                  )}
                  <div className="min-w-0">
                    <div className="max-w-[150px] truncate font-medium text-fg">{att.name}</div>
                    <div className="text-[10px] text-fg-muted">{formatFileSize(att.size)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="ml-0.5 rounded-md p-0.5 text-fg-muted hover:bg-hover hover:text-fg cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Input */}
          <div className="px-4 pt-3.5 pb-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                activeDocuments.length > 0
                  ? 'Ask a question about your attached documents…'
                  : 'Message ANYA…'
              }
              aria-label="Message input"
              className="max-h-[180px] min-h-[26px] w-full resize-none bg-transparent text-[14.5px] leading-relaxed text-fg placeholder:text-fg-muted focus:outline-none"
            />
          </div>

          {/* Toolbar */}
          <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.txt,.md,.csv,.json,image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleFilesSelected(e)}
                className="hidden"
                aria-hidden="true"
              />
              <IconButton
                label="Upload PDF, document, or image"
                size="sm"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <Paperclip className="h-4 w-4" />
                )}
              </IconButton>

              <IconButton
                label="Manage RAG documents"
                size="sm"
                active={activeDocuments.length > 0}
                onClick={onOpenDocuments}
              >
                <FileText className="h-4 w-4" />
              </IconButton>

              <IconButton
                label={
                  voice.isTranscribing
                    ? 'Transcribing voice…'
                    : voice.isListening
                      ? 'Stop and transcribe voice'
                      : 'Start voice input'
                }
                size="sm"
                disabled={voice.isTranscribing}
                active={voice.isListening}
                onClick={voice.toggle}
              >
                {voice.isTranscribing ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : voice.isListening ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </IconButton>

              <span className="ml-1 hidden text-[11px] text-fg-muted sm:inline">
                {uploading
                  ? 'Uploading…'
                  : sendOnEnter
                    ? 'Enter to send · Attach PDF, TXT, or image'
                    : 'Click Send to submit'}
              </span>
            </div>

            {isGenerating ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generation"
                title="Stop streaming"
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border-strong bg-primary-soft px-3 text-xs font-semibold text-primary transition-colors hover:bg-hover cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canSend}
                aria-label="Send message"
                title="Send message"
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-150',
                  canSend
                    ? 'bg-primary text-primary-fg hover:bg-primary-hover shadow-sm cursor-pointer'
                    : 'bg-surface-muted text-fg-muted cursor-not-allowed'
                )}
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <p className="mt-2 text-center text-[11px] text-fg-muted">
          Powered by Google Gemini • Private per-user RAG documents, images, and history.
        </p>
      </div>
    </div>
  );
}
