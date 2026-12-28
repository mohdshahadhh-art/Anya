import { useEffect, useRef } from 'react';
import { Pause, Play, Square, Volume2, X } from 'lucide-react';

import { IconButton } from '@/components/ui/IconButton';
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis';
import { cn } from '@/utils/cn';

interface AudioPlayerBarProps {
  text: string;
  autoPlay?: boolean;
  onClose: () => void;
  onNotify: (message: string) => void;
}

const WAVEFORM_BARS = [28, 52, 74, 42, 86, 60, 34, 68, 92, 50, 38, 72, 46, 80, 32, 58, 40, 24];
const RATES = [0.85, 1, 1.25, 1.5];

export function AudioPlayerBar({
  text,
  autoPlay = false,
  onClose,
  onNotify,
}: AudioPlayerBarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const tts = useSpeechSynthesis();
  const autoPlayedRef = useRef(false);

  useEffect(() => {
    barRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  useEffect(() => {
    if (autoPlay && tts.isSupported && !autoPlayedRef.current) {
      autoPlayedRef.current = true;
      tts.speak(text);
    }
  }, [autoPlay, text, tts]);

  const handlePlayPause = () => {
    if (!tts.isSupported) {
      onNotify('Text-to-speech is not supported in this browser.');
      return;
    }
    if (tts.status === 'idle') {
      tts.speak(text);
    } else {
      tts.togglePauseResume();
    }
  };

  return (
    <div
      ref={barRef}
      className="mt-2.5 flex flex-wrap items-center gap-3 rounded-xl border border-border-subtle bg-surface-elevated px-3 py-2 animate-fade-up"
    >
      <button
        type="button"
        onClick={handlePlayPause}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-highlight-border bg-highlight text-highlight-fg transition-colors hover:bg-highlight-hover cursor-pointer"
        aria-label={tts.status === 'playing' ? 'Pause speech' : 'Play response audio'}
      >
        {tts.status === 'playing' ? (
          <Pause className="h-3.5 w-3.5" />
        ) : (
          <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
        )}
      </button>

      {tts.status !== 'idle' && (
        <IconButton label="Stop speech" size="xs" onClick={tts.stop}>
          <Square className="h-3 w-3 fill-current" />
        </IconButton>
      )}

      <div className="flex items-center gap-1" aria-hidden="true">
        {WAVEFORM_BARS.map((height, index) => (
          <span
            key={index}
            className={cn(
              'w-[2.5px] rounded-full transition-colors duration-200',
              tts.status === 'playing'
                ? 'bg-primary animate-pulse'
                : tts.status === 'paused'
                  ? 'bg-fg-muted'
                  : 'bg-border-default'
            )}
            style={{
              height: `${Math.round((height / 100) * 18) + 4}px`,
              animationDelay: tts.status === 'playing' ? `${(index % 5) * 90}ms` : undefined,
            }}
          />
        ))}
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-fg-muted">
        <Volume2 className="h-3.5 w-3.5 shrink-0 text-fg" />
        <span className="truncate">
          {!tts.isSupported
            ? 'Speech synthesis unavailable in this browser'
            : tts.status === 'playing'
              ? 'Speaking response…'
              : tts.status === 'paused'
                ? 'Paused'
                : 'Ready to read aloud (Web Speech API)'}
        </span>
      </div>

      {tts.isSupported && (
        <select
          aria-label="Playback speed"
          value={tts.rate}
          onChange={(e) => {
            const nextRate = Number(e.target.value);
            tts.setRate(nextRate);
            if (tts.status === 'playing') {
              tts.stop();
            }
          }}
          className="h-6 rounded-md border border-border-subtle bg-surface px-1.5 font-mono text-[10px] text-fg cursor-pointer focus:outline-none"
        >
          {RATES.map((r) => (
            <option key={r} value={r}>
              {r}x
            </option>
          ))}
        </select>
      )}

      <IconButton
        label="Close audio player"
        size="xs"
        onClick={() => {
          tts.stop();
          onClose();
        }}
      >
        <X className="h-3.5 w-3.5" />
      </IconButton>
    </div>
  );
}
