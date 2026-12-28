import { useState, type ReactNode } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';

interface CodeBlockProps {
  language?: string;
  rawCode: string;
  children: ReactNode;
}

export function CodeBlock({ language, rawCode, children }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-xl border border-[var(--border-code)] bg-[var(--bg-code)]">
      <div className="flex items-center justify-between border-b border-[var(--border-code)] bg-[var(--bg-code-header)] px-3.5 py-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-[var(--text-code)] lowercase">
          <Terminal className="h-3.5 w-3.5 text-[var(--text-code-muted)]" />
          <span>{language || 'code'}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-code-muted)] transition-colors hover:bg-[var(--bg-code-hover)] hover:text-[var(--text-code)] cursor-pointer"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--hljs-keyword)]" />
              <span className="text-[var(--hljs-keyword)] font-semibold">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-[var(--text-code)]">
        <pre className="m-0 bg-transparent p-0">
          <code className="hljs">{children}</code>
        </pre>
      </div>
    </div>
  );
}
