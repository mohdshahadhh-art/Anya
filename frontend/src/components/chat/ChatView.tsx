import { useState } from 'react';
import { ChevronDown, PanelLeftOpen, Sparkles } from 'lucide-react';

import { ChatComposer } from '@/components/chat/ChatComposer';
import { MessageList } from '@/components/chat/MessageList';
import { TypingIndicator } from '@/components/chat/TypingIndicator';
import { WelcomeScreen } from '@/components/chat/WelcomeScreen';
import { Badge } from '@/components/ui/Badge';
import { IconButton } from '@/components/ui/IconButton';
import type { HealthState } from '@/hooks/useBackendHealth';
import type { BackendDocumentSummary } from '@/types/api';
import type { AttachmentItem, Conversation } from '@/types/chat';
import type { AppSettings } from '@/types/settings';

interface ChatViewProps {
  conversation: Conversation | null;
  loadingMessages: boolean;
  settings: AppSettings;
  isGenerating: boolean;
  sidebarCollapsed: boolean;
  healthState: HealthState;
  aiConfigured: boolean;
  selectedModel: string;
  allowedModels: string[];
  activeDocuments: BackendDocumentSummary[];
  composerFocusTick: number;
  onSelectModel: (model: string) => void;
  onExpandSidebar: () => void;
  onOpenDocuments: () => void;
  onRemoveDocument: (id: string) => void;
  onUploadDocument: (file: File) => Promise<BackendDocumentSummary | null>;
  onOpenSettings: () => void;
  onSend: (content: string, attachments: AttachmentItem[], documentIds: string[]) => void;
  onStop: () => void;
  onRegenerate: (messageId: string) => void;
  onCopy: (content: string) => void;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

export function ChatView({
  conversation,
  loadingMessages,
  settings,
  isGenerating,
  sidebarCollapsed,
  healthState,
  aiConfigured,
  selectedModel,
  allowedModels,
  activeDocuments,
  composerFocusTick,
  onSelectModel,
  onExpandSidebar,
  onOpenDocuments,
  onRemoveDocument,
  onUploadDocument,
  onOpenSettings,
  onSend,
  onStop,
  onRegenerate,
  onCopy,
  onNotify,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Desktop top bar */}
      <header className="hidden h-14 shrink-0 items-center justify-between border-b border-border-subtle px-5 md:flex">
        <div className="flex min-w-0 items-center gap-2.5">
          {sidebarCollapsed && (
            <IconButton label="Expand sidebar" onClick={onExpandSidebar}>
              <PanelLeftOpen className="h-4 w-4" />
            </IconButton>
          )}
          <h2 className="truncate font-display text-sm font-bold text-fg">
            {conversation ? conversation.title : 'New Conversation'}
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Model Selector */}
          <div className="relative inline-flex items-center">
            <Sparkles className="pointer-events-none absolute left-2.5 h-3 w-3 text-primary" />
            <select
              aria-label="Select Gemini model"
              value={selectedModel}
              onChange={(e) => onSelectModel(e.target.value)}
              className="h-7 appearance-none rounded-full border border-border-default bg-surface pl-7 pr-7 font-mono text-[11px] font-medium text-fg transition-colors hover:border-border-strong focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)] cursor-pointer"
            >
              {allowedModels.map((model) => (
                <option key={model} value={model} className="bg-surface text-fg">
                  {model}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 h-3 w-3 text-fg-muted" />
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="cursor-pointer focus-visible:outline-none"
            title="View backend & Gemini setup status"
          >
            {healthState === 'online' ? (
              aiConfigured ? (
                <Badge tone="success">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  Gemini Ready
                </Badge>
              ) : (
                <Badge tone="warning">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  API Key Needed
                </Badge>
              )
            ) : healthState === 'checking' ? (
              <Badge tone="neutral">Checking backend…</Badge>
            ) : (
              <Badge tone="danger">Backend Offline</Badge>
            )}
          </button>
        </div>
      </header>

      {/* Main conversation surface */}
      {loadingMessages && conversation && conversation.messages.length === 0 ? (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <TypingIndicator label="Loading conversation…" />
        </div>
      ) : conversation && conversation.messages.length > 0 ? (
        <MessageList
          messages={conversation.messages}
          fontSize={settings.fontSize}
          showTimestamps={settings.showTimestamps}
          voiceEnabled={settings.voiceEnabled}
          onCopy={onCopy}
          onRegenerate={onRegenerate}
          onOpenSettings={onOpenSettings}
          onNotify={onNotify}
        />
      ) : (
        <WelcomeScreen
          aiConfigured={aiConfigured}
          selectedModel={selectedModel}
          onSelectPrompt={(prompt) => setDraft(prompt)}
          onOpenSettings={onOpenSettings}
        />
      )}

      {/* Composer */}
      <ChatComposer
        draft={draft}
        onDraftChange={setDraft}
        sendOnEnter={settings.sendOnEnter}
        isGenerating={isGenerating}
        composerFocusTick={composerFocusTick}
        activeDocuments={activeDocuments}
        onRemoveDocument={onRemoveDocument}
        onUploadDocument={onUploadDocument}
        onOpenDocuments={onOpenDocuments}
        onSend={onSend}
        onStop={onStop}
        onNotify={onNotify}
      />
    </div>
  );
}
