import { useCallback, useEffect, useRef, useState } from 'react';

export function stripMarkdownForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function useSpeechSynthesis() {
  const isSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [rate, setRate] = useState<number>(1.0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>('');
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (!isSupported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (!selectedVoiceUri && list.length > 0) {
        const preferred =
          list.find((v) => v.lang.startsWith('en') && v.default) ??
          list.find((v) => v.lang.startsWith('en')) ??
          list[0];
        if (preferred) setSelectedVoiceUri(preferred.voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [isSupported, selectedVoiceUri]);

  const stop = useCallback(() => {
    if (!isSupported) return;
    window.speechSynthesis.cancel();
    utteranceRef.current = null;
    setStatus('idle');
  }, [isSupported]);

  const speak = useCallback(
    (markdownText: string) => {
      if (!isSupported) return;
      const clean = stripMarkdownForSpeech(markdownText);
      if (!clean) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = rate;
      const match = voices.find((v) => v.voiceURI === selectedVoiceUri);
      if (match) utterance.voice = match;

      utterance.onstart = () => setStatus('playing');
      utterance.onpause = () => setStatus('paused');
      utterance.onresume = () => setStatus('playing');
      utterance.onend = () => {
        utteranceRef.current = null;
        setStatus('idle');
      };
      utterance.onerror = () => {
        utteranceRef.current = null;
        setStatus('idle');
      };

      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
      setStatus('playing');
    },
    [isSupported, rate, selectedVoiceUri, voices]
  );

  const togglePauseResume = useCallback(() => {
    if (!isSupported) return;
    if (status === 'playing') {
      window.speechSynthesis.pause();
      setStatus('paused');
    } else if (status === 'paused') {
      window.speechSynthesis.resume();
      setStatus('playing');
    }
  }, [isSupported, status]);

  return {
    isSupported,
    status,
    rate,
    setRate,
    voices,
    selectedVoiceUri,
    setSelectedVoiceUri,
    speak,
    togglePauseResume,
    stop,
  };
}
