import type { BackendDocumentSource } from '@/types/api';

export type MessageRole = 'user' | 'assistant' | 'system';

export type MessageStatus = 'pending' | 'streaming' | 'completed' | 'stopped' | 'error';

export interface AttachmentItem {
  id: string;
  name: string;
  size: number;
  type: string;
  /** Authenticated server URL (`/api/v1/attachments/{id}/content`) */
  url?: string;
  previewUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: string;
  status: MessageStatus;
  modelName?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  intentLabel?: string | null;
  errorCode?: string | null;
  attachments?: AttachmentItem[];
  sources?: BackendDocumentSource[];
}

export interface Conversation {
  id: string;
  title: string;
  modelName?: string | null;
  createdAt: string;
  updatedAt: string;
  isPinned: boolean;
  messagesLoaded: boolean;
  messages: ChatMessage[];
}

export interface SuggestedPrompt {
  id: string;
  category: string;
  title: string;
  description: string;
  prompt: string;
  icon: 'code' | 'compass' | 'file' | 'sparkles';
}

export type ActiveView = 'chat' | 'documents' | 'admin' | 'settings';
