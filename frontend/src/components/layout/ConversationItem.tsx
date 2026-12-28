import { useEffect, useRef, useState } from 'react';
import { Check, MessageSquare, Pencil, Pin, PinOff, Trash2, X } from 'lucide-react';

import { IconButton } from '@/components/ui/IconButton';
import type { Conversation } from '@/types/chat';
import { cn } from '@/utils/cn';

interface ConversationItemProps {
  conversation: Conversation;
  active: boolean;
  onSelect: () => void;
  onTogglePin: () => void;
  onRename: (nextTitle: string) => void;
  onRequestDelete: () => void;
}

export function ConversationItem({
  conversation,
  active,
  onSelect,
  onTogglePin,
  onRename,
  onRequestDelete,
}: ConversationItemProps) {
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(conversation.title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      setDraftTitle(conversation.title);
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing, conversation.title]);

  const commitRename = () => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== conversation.title) {
      onRename(trimmed);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1 rounded-xl border border-primary bg-surface-elevated px-2 py-1.5">
        <input
          ref={inputRef}
          type="text"
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename();
            if (e.key === 'Escape') setEditing(false);
          }}
          maxLength={120}
          aria-label="Rename conversation"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-fg focus:outline-none"
        />
        <IconButton label="Save title" size="xs" onClick={commitRename}>
          <Check className="h-3.5 w-3.5 text-fg" />
        </IconButton>
        <IconButton label="Cancel rename" size="xs" onClick={() => setEditing(false)}>
          <X className="h-3.5 w-3.5" />
        </IconButton>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'group relative flex items-center gap-2 rounded-xl px-2.5 py-2 transition-colors duration-150',
        active
          ? 'bg-highlight text-highlight-fg border border-highlight-border font-semibold'
          : 'text-fg-secondary border border-transparent hover:bg-hover hover:text-fg'
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer focus-visible:outline-none"
      >
        <MessageSquare
          className={cn(
            'h-3.5 w-3.5 shrink-0 transition-colors',
            active ? 'text-highlight-fg' : 'text-fg-muted group-hover:text-fg'
          )}
        />
        <span className="truncate text-[13px]">{conversation.title}</span>
      </button>

      <div
        className={cn(
          'shrink-0 items-center gap-0.5',
          active ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'
        )}
      >
        <IconButton
          label={conversation.isPinned ? 'Unpin conversation' : 'Pin conversation'}
          size="xs"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin();
          }}
          className={active ? 'text-highlight-fg hover:bg-black/10 hover:text-highlight-fg' : ''}
        >
          {conversation.isPinned ? (
            <PinOff className="h-3 w-3" />
          ) : (
            <Pin className="h-3 w-3" />
          )}
        </IconButton>
        <IconButton
          label="Rename conversation"
          size="xs"
          onClick={(e) => {
            e.stopPropagation();
            setEditing(true);
          }}
          className={active ? 'text-highlight-fg hover:bg-black/10 hover:text-highlight-fg' : ''}
        >
          <Pencil className="h-3 w-3" />
        </IconButton>
        <IconButton
          label="Delete conversation"
          size="xs"
          onClick={(e) => {
            e.stopPropagation();
            onRequestDelete();
          }}
          className={
            active
              ? 'text-highlight-fg hover:bg-black/10 hover:text-highlight-fg'
              : 'hover:text-[var(--status-danger-soft-fg)] hover:bg-[var(--status-danger-soft-bg)]'
          }
        >
          <Trash2 className="h-3 w-3" />
        </IconButton>
      </div>
    </div>
  );
}
