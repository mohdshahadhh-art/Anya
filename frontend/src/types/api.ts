export interface ComponentStatus {
  status: 'ok' | 'degraded' | 'not_configured' | 'unavailable';
  detail: string | null;
}

export interface AICapabilities {
  provider: string;
  configured: boolean;
  default_model: string;
  allowed_models: string[];
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  tagline: string;
  version: string;
  phase: string;
  environment: string;
  timestamp: string;
  ai: AICapabilities;
  components: Record<string, ComponentStatus>;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  request_id?: string | null;
}

export interface BackendAttachmentRead {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  url: string;
}

export interface BackendDocumentSource {
  document_id: string;
  filename: string;
  chunk_index: number;
  page_number: number | null;
  score: number;
  excerpt: string;
}

export interface BackendDocumentSummary {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  page_count: number | null;
  chunk_count: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackendDocumentSearchResponse {
  query: string;
  sources: BackendDocumentSource[];
}

export interface BackendMessageRead {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  status: 'pending' | 'streaming' | 'completed' | 'stopped' | 'error';
  model_name: string | null;
  intent_label: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  created_at: string;
  attachments: BackendAttachmentRead[];
  sources: BackendDocumentSource[];
}

export interface BackendConversationSummary {
  id: string;
  title: string;
  model_name: string | null;
  is_pinned: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface BackendConversationRead extends BackendConversationSummary {
  messages: BackendMessageRead[];
}

export interface BackendUserSettings {
  theme: 'electric' | 'monochrome';
  response_style: 'concise' | 'balanced' | 'detailed';
  font_size: 'small' | 'medium' | 'large';
  send_on_enter: boolean;
  show_timestamps: boolean;
  voice_enabled: boolean;
  system_instructions: string | null;
  updated_at: string;
}

export interface BackendUserRead {
  id: string;
  email: string;
  display_name: string;
  role: 'user' | 'admin';
  is_active: boolean;
  email_verified: boolean;
  created_at: string;
}

export interface AuthResponse {
  user: BackendUserRead;
  message?: string | null;
  email_sent?: boolean | null;
}

export interface StatusMessageResponse {
  message: string;
  email_sent?: boolean | null;
}

export interface StreamStartPayload {
  conversation_id: string;
  conversation_title: string;
  user_message: BackendMessageRead | null;
  assistant_message_id: string;
  model_name: string;
}

export interface StreamSourcesPayload {
  sources: BackendDocumentSource[];
}

export interface StreamDonePayload {
  message: BackendMessageRead | null;
}

export interface StreamErrorPayload {
  code: string;
  message: string;
  assistant_message: BackendMessageRead | null;
}

export interface AdminTotals {
  users: number;
  active_users: number;
  verified_users: number;
  conversations: number;
  messages: number;
  documents: number;
  document_chunks: number;
  attachments: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
}

export interface NamedCount {
  label: string;
  count: number;
}

export interface DailyActivityPoint {
  date: string;
  user_messages: number;
  assistant_messages: number;
}

export interface AdminOverviewResponse {
  totals: AdminTotals;
  intent_distribution: NamedCount[];
  model_usage: NamedCount[];
  daily_activity: DailyActivityPoint[];
}

export interface AdminUserSummary {
  id: string;
  email: string;
  display_name: string;
  role: 'user' | 'admin';
  is_active: boolean;
  email_verified: boolean;
  created_at: string;
  conversation_count: number;
  message_count: number;
  document_count: number;
}
