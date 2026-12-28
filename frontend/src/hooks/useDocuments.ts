import { useCallback, useEffect, useState } from 'react';

import {
  deleteDocument as deleteDocumentApi,
  listDocuments,
  uploadDocument as uploadDocumentApi,
} from '@/services/documentService';
import type { BackendDocumentSummary } from '@/types/api';

export function useDocuments(onNotify: (message: string, tone?: 'info' | 'success') => void) {
  const [documents, setDocuments] = useState<BackendDocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  const refreshDocuments = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const list = await listDocuments(signal);
      setDocuments(list);
      setSelectedDocIds((prev) =>
        prev.filter((id) => list.some((doc) => doc.id === id && doc.status === 'ready'))
      );
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshDocuments(controller.signal);
    return () => controller.abort();
  }, [refreshDocuments]);

  const uploadFile = useCallback(
    async (file: File): Promise<BackendDocumentSummary | null> => {
      setUploading(true);
      try {
        const created = await uploadDocumentApi(file);
        setDocuments((prev) => [created, ...prev.filter((d) => d.id !== created.id)]);
        if (created.status === 'ready') {
          setSelectedDocIds((prev) =>
            prev.includes(created.id) ? prev : [...prev, created.id]
          );
          onNotify(
            `Indexed "${created.filename}" (${created.chunk_count} chunks) and attached for RAG.`,
            'success'
          );
        } else {
          onNotify(created.error_message || `Could not extract text from "${created.filename}".`);
        }
        return created;
      } catch (err) {
        onNotify((err as Error).message || 'Failed to upload document.');
        return null;
      } finally {
        setUploading(false);
      }
    },
    [onNotify]
  );

  const deleteDocument = useCallback(
    async (id: string) => {
      const prevDocs = documents;
      const prevSelected = selectedDocIds;
      setDocuments((prev) => prev.filter((doc) => doc.id !== id));
      setSelectedDocIds((prev) => prev.filter((docId) => docId !== id));
      try {
        await deleteDocumentApi(id);
        onNotify('Document deleted.', 'info');
      } catch (err) {
        setDocuments(prevDocs);
        setSelectedDocIds(prevSelected);
        onNotify((err as Error).message || 'Failed to delete document.');
      }
    },
    [documents, onNotify, selectedDocIds]
  );

  const toggleSelectDoc = useCallback((id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const clearSelectedDocs = useCallback(() => {
    setSelectedDocIds([]);
  }, []);

  return {
    documents,
    loading,
    uploading,
    selectedDocIds,
    refreshDocuments,
    uploadFile,
    deleteDocument,
    toggleSelectDoc,
    clearSelectedDocs,
  };
}
