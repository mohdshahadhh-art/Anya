import { AnyaLogo } from '@/components/brand/AnyaLogo';
import { SuggestedPromptCard } from '@/components/chat/SuggestedPromptCard';
import { Badge } from '@/components/ui/Badge';
import { APP_CONFIG, SUGGESTED_PROMPTS } from '@/config/constants';

interface WelcomeScreenProps {
  aiConfigured: boolean;
  selectedModel: string;
  onSelectPrompt: (prompt: string) => void;
  onOpenSettings: () => void;
}

export function WelcomeScreen({
  aiConfigured,
  selectedModel,
  onSelectPrompt,
  onOpenSettings,
}: WelcomeScreenProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
      <div className="my-auto flex w-full max-w-[740px] flex-col items-center text-center animate-fade-up">
        <AnyaLogo size="lg" className="mb-5" />

        {aiConfigured ? (
          <Badge tone="success" className="mb-4">
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            Google Gemini ready • {selectedModel}
          </Badge>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            className="mb-4 cursor-pointer focus-visible:outline-none"
          >
            <Badge tone="warning">
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              Add GEMINI_API_KEY in .env to enable live responses
            </Badge>
          </button>
        )}

        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em] text-fg sm:text-[2.6rem] sm:leading-[1.12]">
          Meet{' '}
          <span className="inline-block rounded-xl border border-border-strong bg-highlight px-3 py-0.5 text-highlight-fg">
            {APP_CONFIG.name}
          </span>
        </h1>

        <p className="mt-2.5 max-w-md text-sm text-fg-secondary sm:text-[15px]">
          {APP_CONFIG.tagline} Conversations persist locally in SQLite and stream via Google Gemini.
        </p>

        <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
          {SUGGESTED_PROMPTS.map((item) => (
            <SuggestedPromptCard key={item.id} item={item} onSelect={onSelectPrompt} />
          ))}
        </div>
      </div>
    </div>
  );
}
