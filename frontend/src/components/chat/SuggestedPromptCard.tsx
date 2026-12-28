import { ArrowUpRight, Code2, Compass, FileText, Sparkles } from 'lucide-react';

import type { SuggestedPrompt } from '@/types/chat';

interface SuggestedPromptCardProps {
  item: SuggestedPrompt;
  onSelect: (prompt: string) => void;
}

const iconMap = {
  code: Code2,
  compass: Compass,
  file: FileText,
  sparkles: Sparkles,
};

export function SuggestedPromptCard({ item, onSelect }: SuggestedPromptCardProps) {
  const Icon = iconMap[item.icon];

  return (
    <button
      type="button"
      onClick={() => onSelect(item.prompt)}
      className="group flex h-full flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-4 text-left transition-all duration-180 hover:border-border-strong hover:bg-surface-elevated hover:shadow-[var(--shadow-sm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] cursor-pointer"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-subtle bg-surface-muted text-fg transition-colors group-hover:border-highlight-border group-hover:bg-highlight group-hover:text-highlight-fg">
              <Icon className="h-3.5 w-3.5" />
            </span>
            <span className="text-[11px] font-medium text-fg-muted">{item.category}</span>
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 text-fg-muted opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary group-hover:opacity-100" />
        </div>

        <h3 className="mt-3 font-display text-[13.5px] font-bold text-fg leading-snug">
          {item.title}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-fg-secondary">{item.description}</p>
      </div>
    </button>
  );
}
