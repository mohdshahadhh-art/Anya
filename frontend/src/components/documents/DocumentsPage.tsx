import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  FileText,
  Loader2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Modal } from '@/components/ui/Modal';
import { searchDocuments } from '@/services/documentService';
import type { BackendDocumentSource, BackendDocumentSummary } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatFileSize } from '@/utils/format';

interface DocumentsPageProps {
  documents: BackendDocumentSummary[];
  loading: boolean;
  uploading: boolean;
  selectedDocIds: string[];
  onUpload: (file: File) => Promise<BackendDocumentSummary | null>;
  onDelete: (id: string) => Promise<void>;
  onToggleSelect: (id: string) => void;
  onBackToChat: () => void;
}

export function DocumentsPage({
  documents,
  loading,
  uploading,
  selectedDocIds,
  onUpload,
  onDelete,
  onToggleSelect,
  onBackToChat,
}: DocumentsPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BackendDocumentSummary | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<BackendDocumentSource[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      await onUpload(file);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    void handleFiles(event.dataTransfer.files);
  };

  const handleSearch = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = searchQuery.trim();
    if (!cleaned) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await searchDocuments({
        query: cleaned,
        document_ids: selectedDocIds.length > 0 ? selectedDocIds : undefined,
        top_k: 4,
      });
      setSearchResults(res.sources);
    } catch (err) {
      setSearchError((err as Error).message || 'Search failed.');
    } finally {
      setSearching(false);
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
          <h1 className="font-display text-sm font-semibold text-fg">Documents & RAG</h1>
        </div>
        <Badge tone={selectedDocIds.length > 0 ? 'accent' : 'neutral'}>
          {selectedDocIds.length} active in chat
        </Badge>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto w-full max-w-[860px] space-y-6 animate-fade-up">
          {/* Upload dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={cn(
              'flex flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center transition-colors',
              dragging
                ? 'border-border-strong bg-highlight-soft'
                : 'border-border-default bg-surface hover:border-border-strong'
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.txt,.md,.csv,.json"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-highlight-border bg-highlight text-highlight-fg">
              {uploading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Upload className="h-5 w-5" />
              )}
            </div>
            <h2 className="font-display text-sm font-semibold text-fg">
              {uploading ? 'Extracting & indexing document…' : 'Upload documents for private RAG'}
            </h2>
            <p className="mt-1 max-w-md text-xs text-fg-muted">
              Supports PDF, TXT, Markdown, CSV, and JSON (max 15 MB). Stored strictly under your account and chunked for grounded citations.
            </p>
            <Button
              variant="primary"
              size="sm"
              className="mt-4"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Choose files</span>
            </Button>
          </div>

          {/* Document list */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-fg">Your Library</h2>
                <p className="mt-0.5 text-xs text-fg-muted">
                  Toggle documents on to automatically attach them as RAG context in chat.
                </p>
              </div>
              <Badge tone="neutral">{documents.length} files</Badge>
            </div>

            {loading ? (
              <div className="space-y-2">
                {[0, 1].map((i) => (
                  <div key={i} className="h-14 rounded-xl bg-surface-muted/60 animate-pulse" />
                ))}
              </div>
            ) : documents.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-surface-elevated px-4 py-8 text-center">
                <p className="text-xs font-medium text-fg-secondary">No documents uploaded yet</p>
                <p className="mt-1 text-[11px] text-fg-muted">
                  Upload a PDF or note above, or attach one directly in the chat composer.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {documents.map((doc) => {
                  const selected = selectedDocIds.includes(doc.id);
                  const isReady = doc.status === 'ready';
                  return (
                    <div
                      key={doc.id}
                      className={cn(
                        'flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition-colors',
                        selected
                          ? 'border-border-strong bg-highlight-soft'
                          : 'border-border-subtle bg-surface-elevated'
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-muted text-fg">
                          <FileText className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-fg">{doc.filename}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-fg-muted">
                            <span>{formatFileSize(doc.size_bytes)}</span>
                            {doc.page_count != null && <span>· {doc.page_count} pages</span>}
                            {isReady && (
                              <span>
                                · {doc.chunk_count} {doc.chunk_count === 1 ? 'chunk' : 'chunks'}
                              </span>
                            )}
                            {doc.error_message && (
                              <span className="text-[var(--status-danger-soft-fg)]">
                                · {doc.error_message}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Badge
                          tone={
                            isReady
                              ? 'success'
                              : doc.status === 'failed'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {doc.status}
                        </Badge>
                        {isReady && (
                          <Button
                            variant={selected ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => onToggleSelect(doc.id)}
                          >
                            {selected && <Check className="h-3.5 w-3.5" />}
                            <span>{selected ? 'Active' : 'Use in chat'}</span>
                          </Button>
                        )}
                        <IconButton
                          label={`Delete ${doc.filename}`}
                          size="sm"
                          onClick={() => setDeleteTarget(doc)}
                          className="hover:text-[var(--status-danger-soft-fg)] hover:bg-[var(--status-danger-soft-bg)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </IconButton>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* RAG retrieval preview */}
          {documents.some((d) => d.status === 'ready') && (
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-fg">Test RAG Retrieval</h3>
                <p className="mt-0.5 text-xs text-fg-muted">
                  Inspect the exact passages ANYA retrieves before sending them to Gemini.
                </p>
              </div>
              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-muted" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ask a keyword or question…"
                    className="h-9 w-full rounded-xl border border-border-default bg-surface-elevated pl-9 pr-3 text-xs text-fg placeholder:text-fg-muted focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                </div>
                <Button type="submit" variant="secondary" size="md" disabled={searching}>
                  {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Search'}
                </Button>
              </form>

              {searchError && (
                <p className="text-xs text-[var(--status-danger-soft-fg)]">{searchError}</p>
              )}

              {searchResults && (
                <div className="space-y-2.5">
                  {searchResults.length === 0 ? (
                    <p className="text-xs text-fg-muted">No matching chunks found for that query.</p>
                  ) : (
                    searchResults.map((hit, idx) => (
                      <div
                        key={`${hit.document_id}-${hit.chunk_index}-${idx}`}
                        className="rounded-xl border border-border-subtle bg-surface-elevated p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-fg">
                            {hit.filename}
                            {hit.page_number != null ? ` · p. ${hit.page_number}` : ''}
                          </span>
                          <span className="font-mono text-[10px] text-fg-muted">
                            score {hit.score.toFixed(2)}
                          </span>
                        </div>
                        <p className="mt-1.5 leading-relaxed text-fg-secondary">{hit.excerpt}</p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      <Modal
        open={deleteTarget !== null}
        title="Delete document?"
        description={
          deleteTarget
            ? `“${deleteTarget.filename}” and its ${deleteTarget.chunk_count} indexed chunks will be permanently removed.`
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
                if (deleteTarget) void onDelete(deleteTarget.id);
                setDeleteTarget(null);
              }}
            >
              Delete
            </Button>
          </>
        }
      />
    </div>
  );
}
