import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  createConversation,
  deleteConversation as deleteConversationApi,
  getConversation,
  listConversations,
  stopGenerationRequest,
  streamConversationMessage,
  streamRegenerateMessage,
  updateConversation,
} from '@/services/chatService';
import { resolveAttachmentUrl } from '@/services/documentService';
import type {
  BackendConversationSummary,
  BackendDocumentSource,
  BackendMessageRead,
} from '@/types/api';
import type { AttachmentItem, ChatMessage, Conversation } from '@/types/chat';
import { createId, deriveTitleFromPrompt } from '@/utils/format';

function mapMessage(raw: BackendMessageRead): ChatMessage {
  return {
    id: raw.id,
    role: raw.role,
    content: raw.content,
    createdAt: raw.created_at,
    status: raw.status,
    modelName: raw.model_name,
    promptTokens: raw.prompt_tokens,
    completionTokens: raw.completion_tokens,
    intentLabel: raw.intent_label,
    sources: raw.sources ?? [],
    attachments: (raw.attachments ?? []).map((att) => ({
      id: att.id,
      name: att.filename,
      size: att.size_bytes,
      type: att.mime_type,
      url: resolveAttachmentUrl(att.url),
    })),
  };
}

function mapSummary(raw: BackendConversationSummary): Conversation {
  return {
    id: raw.id,
    title: raw.title,
    modelName: raw.model_name,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    isPinned: raw.is_pinned,
    messagesLoaded: false,
    messages: [],
  };
}

export function useConversations(
  selectedModel: string,
  onNotify: (msg: string, tone?: 'info' | 'success') => void
) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [generatingConversationId, setGeneratingConversationId] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);
  const activeStreamRef = useRef<{
    conversationId: string;
    assistantMessageId: string;
    partialContent: string;
  } | null>(null);

  const refreshConversations = useCallback(async (signal?: AbortSignal) => {
    setLoadingList(true);
    setLoadError(null);
    try {
      const summaries = await listConversations(undefined, signal);
      setConversations((prev) => {
        const prevMap = new Map(prev.map((c) => [c.id, c]));
        return summaries.map((raw) => {
          const existing = prevMap.get(raw.id);
          if (existing && existing.messagesLoaded) {
            return {
              ...existing,
              title: raw.title,
              modelName: raw.model_name,
              updatedAt: raw.updated_at,
              isPinned: raw.is_pinned,
            };
          }
          return mapSummary(raw);
        });
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setLoadError('Unable to reach backend API to load conversation history.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshConversations(controller.signal);
    return () => controller.abort();
  }, [refreshConversations]);

  useEffect(() => {
    if (!activeConversationId) return;
    const target = conversations.find((c) => c.id === activeConversationId);
    if (!target || target.messagesLoaded) return;

    const controller = new AbortController();
    setLoadingMessages(true);
    getConversation(activeConversationId, controller.signal)
      .then((detail) => {
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === detail.id
              ? {
                  ...conv,
                  title: detail.title,
                  modelName: detail.model_name,
                  isPinned: detail.is_pinned,
                  updatedAt: detail.updated_at,
                  messagesLoaded: true,
                  messages: detail.messages.map(mapMessage),
                }
              : conv
          )
        );
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        onNotify('Could not load messages for this conversation.');
      })
      .finally(() => {
        setLoadingMessages(false);
      });

    return () => controller.abort();
  }, [activeConversationId, conversations, onNotify]);

  useEffect(() => () => streamAbortRef.current?.abort(), []);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const filteredConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return conversations;
    return conversations.filter((conv) => {
      if (conv.title.toLowerCase().includes(query)) return true;
      return conv.messages.some((msg) => msg.content.toLowerCase().includes(query));
    });
  }, [conversations, searchQuery]);

  const isGenerating =
    generatingConversationId !== null && generatingConversationId === activeConversationId;

  const stopGeneration = useCallback(() => {
    const current = activeStreamRef.current;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    activeStreamRef.current = null;
    setGeneratingConversationId(null);

    if (!current) return;

    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== current.conversationId) return conv;
        return {
          ...conv,
          messages: conv.messages.map((msg) =>
            msg.id === current.assistantMessageId
              ? {
                  ...msg,
                  status: 'stopped',
                  content: msg.content || 'Generation stopped before any text was returned.',
                }
              : msg
          ),
        };
      })
    );

    if (!current.assistantMessageId.startsWith('temp-')) {
      void stopGenerationRequest(
        current.conversationId,
        current.assistantMessageId,
        current.partialContent
      ).catch(() => {});
    }
  }, []);

  const startNewChat = useCallback(() => {
    if (generatingConversationId !== null) {
      stopGeneration();
    }
    setActiveConversationId(null);
  }, [generatingConversationId, stopGeneration]);

  const selectConversation = useCallback((id: string) => {
    setActiveConversationId(id);
  }, []);

  const runStreamHandlers = useCallback(
    (conversationId: string, tempAssistantId: string, isRegenerate: boolean) => ({
      onStart: (payload: {
        conversation_id: string;
        conversation_title: string;
        user_message: BackendMessageRead | null;
        assistant_message_id: string;
        model_name: string;
      }) => {
        activeStreamRef.current = {
          conversationId: payload.conversation_id,
          assistantMessageId: payload.assistant_message_id,
          partialContent: '',
        };
        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== conversationId) return conv;
            const nextMessages = conv.messages.map((msg) => {
              if (payload.user_message && msg.id.startsWith('temp-user-')) {
                return mapMessage(payload.user_message);
              }
              if (msg.id === tempAssistantId) {
                return {
                  ...msg,
                  id: payload.assistant_message_id,
                  modelName: payload.model_name,
                  status: 'streaming' as const,
                  content: isRegenerate ? '' : msg.content,
                  errorCode: null,
                };
              }
              return msg;
            });
            return {
              ...conv,
              title: payload.conversation_title,
              modelName: payload.model_name,
              updatedAt: new Date().toISOString(),
              messages: nextMessages,
            };
          })
        );
      },
      onSources: (payload: { sources: BackendDocumentSource[] }) => {
        const active = activeStreamRef.current;
        if (!active) return;
        const targetId = active.assistantMessageId;
        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== conversationId) return conv;
            return {
              ...conv,
              messages: conv.messages.map((msg) =>
                msg.id === targetId ? { ...msg, sources: payload.sources } : msg
              ),
            };
          })
        );
      },
      onDelta: (text: string) => {
        const active = activeStreamRef.current;
        if (!active) return;
        active.partialContent += text;
        const targetId = active.assistantMessageId;

        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== conversationId) return conv;
            return {
              ...conv,
              messages: conv.messages.map((msg) =>
                msg.id === targetId
                  ? { ...msg, content: active.partialContent, status: 'streaming' as const }
                  : msg
              ),
            };
          })
        );
      },
      onDone: (payload: { message: BackendMessageRead | null }) => {
        const active = activeStreamRef.current;
        activeStreamRef.current = null;
        streamAbortRef.current = null;
        setGeneratingConversationId(null);

        if (!payload.message) return;
        const finalMsg = mapMessage(payload.message);
        const matchId = active?.assistantMessageId ?? finalMsg.id;

        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== conversationId) return conv;
            return {
              ...conv,
              updatedAt: new Date().toISOString(),
              messages: conv.messages.map((msg) =>
                msg.id === matchId || msg.id === finalMsg.id ? finalMsg : msg
              ),
            };
          })
        );
      },
      onError: (payload: {
        code: string;
        message: string;
        assistant_message: BackendMessageRead | null;
      }) => {
        const active = activeStreamRef.current;
        activeStreamRef.current = null;
        streamAbortRef.current = null;
        setGeneratingConversationId(null);
        const matchId = active?.assistantMessageId ?? tempAssistantId;

        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== conversationId) return conv;
            return {
              ...conv,
              messages: conv.messages.map((msg) => {
                if (msg.id !== matchId && msg.id !== tempAssistantId) return msg;
                if (payload.assistant_message) {
                  return {
                    ...mapMessage(payload.assistant_message),
                    errorCode: payload.code,
                  };
                }
                return {
                  ...msg,
                  status: 'error' as const,
                  content: msg.content || payload.message,
                  errorCode: payload.code,
                };
              }),
            };
          })
        );
      },
    }),
    []
  );

  const sendMessage = useCallback(
    async (
      content: string,
      attachments: AttachmentItem[] = [],
      documentIds: string[] = []
    ) => {
      const trimmed = content.trim();
      if (!trimmed && attachments.length === 0) return;

      if (generatingConversationId !== null) {
        stopGeneration();
      }

      const effectivePrompt = trimmed || 'Please describe and analyze the attached image(s).';
      let targetConversationId = activeConversationId;

      try {
        if (!targetConversationId) {
          const created = await createConversation({
            title: deriveTitleFromPrompt(effectivePrompt),
            model_name: selectedModel,
          });
          const newConv: Conversation = {
            ...mapSummary(created),
            messagesLoaded: true,
            messages: [],
          };
          targetConversationId = created.id;
          setConversations((prev) => [newConv, ...prev]);
          setActiveConversationId(created.id);
        }
      } catch (err) {
        onNotify((err as Error).message || 'Could not create conversation. Check backend status.');
        return;
      }

      const now = new Date().toISOString();
      const tempUserId = createId('temp-user');
      const tempAssistantId = createId('temp-assistant');

      const optimisticUser: ChatMessage = {
        id: tempUserId,
        role: 'user',
        content: effectivePrompt,
        createdAt: now,
        status: 'completed',
        attachments: attachments.length > 0 ? attachments : undefined,
      };
      const optimisticAssistant: ChatMessage = {
        id: tempAssistantId,
        role: 'assistant',
        content: '',
        createdAt: now,
        status: 'streaming',
        modelName: selectedModel,
      };

      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === targetConversationId
            ? {
                ...conv,
                updatedAt: now,
                messagesLoaded: true,
                messages: [...conv.messages, optimisticUser, optimisticAssistant],
              }
            : conv
        )
      );

      const controller = new AbortController();
      streamAbortRef.current = controller;
      activeStreamRef.current = {
        conversationId: targetConversationId,
        assistantMessageId: tempAssistantId,
        partialContent: '',
      };
      setGeneratingConversationId(targetConversationId);

      try {
        await streamConversationMessage(
          targetConversationId,
          {
            content: effectivePrompt,
            model_name: selectedModel,
            attachment_ids: attachments.map((a) => a.id),
            document_ids: documentIds,
            use_documents: documentIds.length > 0,
          },
          controller.signal,
          runStreamHandlers(targetConversationId, tempAssistantId, false)
        );
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        activeStreamRef.current = null;
        streamAbortRef.current = null;
        setGeneratingConversationId(null);

        const message = (err as Error).message || 'Failed to stream response from backend.';
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === targetConversationId
              ? {
                  ...conv,
                  messages: conv.messages.map((msg) =>
                    msg.id === tempAssistantId || msg.status === 'streaming'
                      ? { ...msg, status: 'error' as const, content: msg.content || message }
                      : msg
                  ),
                }
              : conv
          )
        );
      }
    },
    [
      activeConversationId,
      generatingConversationId,
      onNotify,
      runStreamHandlers,
      selectedModel,
      stopGeneration,
    ]
  );

  const regenerateMessage = useCallback(
    async (messageId: string) => {
      if (!activeConversation) return;
      if (messageId.startsWith('temp-')) {
        onNotify('Wait for the message to finish syncing before regenerating.');
        return;
      }

      if (generatingConversationId !== null) {
        stopGeneration();
      }

      const convId = activeConversation.id;
      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === convId
            ? {
                ...conv,
                messages: conv.messages.map((msg) =>
                  msg.id === messageId
                    ? {
                        ...msg,
                        content: '',
                        status: 'streaming' as const,
                        modelName: selectedModel,
                        errorCode: null,
                      }
                    : msg
                ),
              }
            : conv
        )
      );

      const controller = new AbortController();
      streamAbortRef.current = controller;
      activeStreamRef.current = {
        conversationId: convId,
        assistantMessageId: messageId,
        partialContent: '',
      };
      setGeneratingConversationId(convId);

      try {
        await streamRegenerateMessage(
          convId,
          messageId,
          { model_name: selectedModel },
          controller.signal,
          runStreamHandlers(convId, messageId, true)
        );
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        activeStreamRef.current = null;
        streamAbortRef.current = null;
        setGeneratingConversationId(null);

        const message = (err as Error).message || 'Failed to regenerate response.';
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === convId
              ? {
                  ...conv,
                  messages: conv.messages.map((msg) =>
                    msg.id === messageId
                      ? { ...msg, status: 'error' as const, content: msg.content || message }
                      : msg
                  ),
                }
              : conv
          )
        );
      }
    },
    [
      activeConversation,
      generatingConversationId,
      onNotify,
      runStreamHandlers,
      selectedModel,
      stopGeneration,
    ]
  );

  const togglePinConversation = useCallback(
    async (id: string) => {
      const target = conversations.find((c) => c.id === id);
      if (!target) return;
      const nextPinned = !target.isPinned;

      setConversations((prev) =>
        prev.map((conv) => (conv.id === id ? { ...conv, isPinned: nextPinned } : conv))
      );
      try {
        await updateConversation(id, { is_pinned: nextPinned });
      } catch {
        setConversations((prev) =>
          prev.map((conv) => (conv.id === id ? { ...conv, isPinned: target.isPinned } : conv))
        );
        onNotify('Failed to update pin state.');
      }
    },
    [conversations, onNotify]
  );

  const renameConversation = useCallback(
    async (id: string, nextTitle: string) => {
      const cleaned = nextTitle.trim();
      if (!cleaned) return;
      const target = conversations.find((c) => c.id === id);
      if (!target) return;

      setConversations((prev) =>
        prev.map((conv) => (conv.id === id ? { ...conv, title: cleaned.slice(0, 120) } : conv))
      );
      try {
        const updated = await updateConversation(id, { title: cleaned.slice(0, 120) });
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === id ? { ...conv, title: updated.title, updatedAt: updated.updated_at } : conv
          )
        );
      } catch {
        setConversations((prev) =>
          prev.map((conv) => (conv.id === id ? { ...conv, title: target.title } : conv))
        );
        onNotify('Failed to rename conversation.');
      }
    },
    [conversations, onNotify]
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      if (generatingConversationId === id) {
        stopGeneration();
      }
      const previous = conversations;
      setConversations((prev) => prev.filter((conv) => conv.id !== id));
      if (activeConversationId === id) {
        setActiveConversationId(null);
      }
      try {
        await deleteConversationApi(id);
      } catch {
        setConversations(previous);
        onNotify('Failed to delete conversation from backend.');
      }
    },
    [activeConversationId, conversations, generatingConversationId, onNotify, stopGeneration]
  );

  return {
    conversations,
    filteredConversations,
    activeConversation,
    activeConversationId,
    searchQuery,
    setSearchQuery,
    loadingList,
    loadingMessages,
    loadError,
    isGenerating,
    refreshConversations,
    startNewChat,
    selectConversation,
    sendMessage,
    stopGeneration,
    regenerateMessage,
    togglePinConversation,
    renameConversation,
    deleteConversation,
  };
}
