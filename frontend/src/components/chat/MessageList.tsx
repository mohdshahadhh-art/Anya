import { useEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';

import { MessageBubble } from '@/components/chat/MessageBubble';
import type { ChatMessage } from '@/types/chat';
import type { FontSize } from '@/types/settings';

interface MessageListProps {
  messages: ChatMessage[];
  fontSize: FontSize;
  showTimestamps: boolean;
  voiceEnabled?: boolean;
  onCopy: (content: string) => void;
  onRegenerate: (messageId: string) => void;
  onOpenSettings: () => void;
  onNotify: (message: string) => void;
}

export function MessageList({
  messages,
  fontSize,
  showTimestamps,
  voiceEnabled = false,
  onCopy,
  onRegenerate,
  onOpenSettings,
  onNotify,
}: MessageListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);

  const lastMessage = messages[messages.length - 1];
  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
  };

  useEffect(() => {
    scrollToBottom(lastMessage?.status === 'streaming' ? 'auto' : 'smooth');
  }, [messages.length, lastMessage?.status, lastMessage?.content.length]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollButton(distanceFromBottom > 180);
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto px-4 py-6 sm:px-6"
      >
        <div className="mx-auto flex w-full max-w-[780px] flex-col gap-7 pb-8">
          {messages.map((msg, idx) => (
            <MessageBubble
              key={msg.id}
              message={msg}
              fontSize={fontSize}
              showTimestamps={showTimestamps}
              voiceAutoRead={voiceEnabled}
              isLatestAssistant={msg.role === 'assistant' && idx === messages.length - 1}
              onCopy={onCopy}
              onRegenerate={onRegenerate}
              onOpenSettings={onOpenSettings}
              onNotify={onNotify}
            />
          ))}
          <div ref={bottomRef} />
        </div>
      </div>

      {showScrollButton && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          aria-label="Scroll to latest message"
          className="absolute bottom-4 left-1/2 -translate-x-1/2 flex h-8 w-8 items-center justify-center rounded-full border border-border-default bg-surface-elevated text-fg-secondary shadow-[var(--shadow-md)] transition-colors hover:bg-hover hover:text-fg cursor-pointer animate-fade-in"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
