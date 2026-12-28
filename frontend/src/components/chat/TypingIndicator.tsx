export function TypingIndicator({ label = 'Thinking…' }: { label?: string }) {
  return (
    <div className="inline-flex items-center gap-3 py-1" role="status" aria-label="Generating response">
      <div className="flex items-center gap-1.5">
        <span className="anya-typing-dot h-2 w-2 rounded-full bg-primary" />
        <span className="anya-typing-dot h-2 w-2 rounded-full bg-primary" />
        <span className="anya-typing-dot h-2 w-2 rounded-full bg-primary" />
      </div>
      <span className="text-xs text-fg-muted">{label}</span>
    </div>
  );
}
