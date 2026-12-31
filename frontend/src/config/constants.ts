import type { SuggestedPrompt } from '@/types/chat';
import type { AppSettings, UserProfilePreview } from '@/types/settings';

export const APP_CONFIG = {
  name: import.meta.env.VITE_APP_NAME || 'ANYA',
  tagline: 'Your Intelligent AI Companion.',
  phaseLabel: 'Phase 5 — Voice, Intent & Admin',
  version: '0.5.0',
  apiBaseUrl: (
    import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')
  ).replace(/\/+$/, ''),
  maxAttachments: 5,
  maxAttachmentBytes: 15 * 1024 * 1024, // 15 MB client-side UI preview limit
} as const;

export const STORAGE_KEYS = {
  theme: 'anya.theme',
  settings: 'anya.settings',
  sidebarCollapsed: 'anya.sidebar.collapsed',
  selectedModel: 'anya.selectedModel',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'electric',
  responseStyle: 'balanced',
  fontSize: 'medium',
  sendOnEnter: true,
  showTimestamps: true,
  voiceEnabled: false,
  systemInstructions: '',
  compactSidebarByDefault: false,
};

export const LOCAL_PROFILE_PREVIEW: UserProfilePreview = {
  displayName: 'Local Workspace',
  subtitle: 'SQLite • Auth in Phase 3',
  initials: 'LW',
  authStatus: 'local_dev',
};

export const SUGGESTED_PROMPTS: SuggestedPrompt[] = [
  {
    id: 'prompt-arch',
    category: 'Architecture',
    title: 'Design a FastAPI service layout',
    description: 'Clean routers, Pydantic schemas, and isolated user models',
    prompt:
      'Outline a clean FastAPI folder structure with SQLAlchemy 2.0, Pydantic v2 schemas, centralized error handling, and user-isolated tables.',
    icon: 'compass',
  },
  {
    id: 'prompt-code',
    category: 'Code',
    title: 'Explain React streaming hooks',
    description: 'Handle AbortController cancellation cleanly in TypeScript',
    prompt:
      'Explain how to implement a cancellable SSE streaming hook in React with TypeScript using AbortController and proper cleanup.',
    icon: 'code',
  },
  {
    id: 'prompt-rag',
    category: 'Documents',
    title: 'Plan a PDF RAG pipeline',
    description: 'Chunking, metadata scoping, and grounded citations',
    prompt:
      'Walk me through designing a secure RAG pipeline for PDF uploads where every document chunk is strictly isolated per authenticated user.',
    icon: 'file',
  },
  {
    id: 'prompt-ux',
    category: 'Product UX',
    title: 'Refine chat interface ergonomics',
    description: 'Keyboard shortcuts, empty states, and visual hierarchy',
    prompt:
      'What are the highest-impact UX details that make an AI chat workspace feel calm, responsive, and effortless on both desktop and mobile?',
    icon: 'sparkles',
  },
];

export const PHASE_ROADMAP = [
  { phase: 'Phase 1', title: 'Frontend UI & FastAPI Foundation', status: 'Done' as const },
  { phase: 'Phase 2', title: 'Google Gemini Streaming & Persistent History', status: 'Done' as const },
  { phase: 'Phase 3', title: 'Authentication, Registration & User Isolation', status: 'Done' as const },
  { phase: 'Phase 4', title: 'Document Uploads, RAG & Image Understanding', status: 'Done' as const },
  { phase: 'Phase 5', title: 'Voice I/O, Intent Classifier & Admin Dashboard', status: 'Done' as const },
];
