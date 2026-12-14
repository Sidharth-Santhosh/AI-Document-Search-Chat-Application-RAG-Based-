import api from './api';

let cachedDocs = null;
const pdfBytesCache = new Map();

export function getCachedDocuments() {
  return cachedDocs;
}

export function clearDocumentCache() {
  cachedDocs = null;
  pdfBytesCache.clear();
}

export async function uploadDocument(file, onUploadProgress) {
  const formData = new FormData();
  formData.append('file', file);

  const { data } = await api.post('/api/documents/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    onUploadProgress: (progressEvent) => {
      if (onUploadProgress && progressEvent.total) {
        const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        onUploadProgress(percent);
      }
    },
  });

  if (Array.isArray(cachedDocs)) {
    cachedDocs = [data, ...cachedDocs.filter((d) => d.id !== data.id)];
  }
  return data;
}

export async function listDocuments() {
  const { data } = await api.get('/api/documents');
  cachedDocs = Array.isArray(data) ? data : [];
  return cachedDocs;
}

export async function getDocument(documentId) {
  const { data } = await api.get(`/api/documents/${documentId}`);
  return data;
}

export async function fetchDocumentBytes(documentId) {
  if (pdfBytesCache.has(documentId)) {
    return pdfBytesCache.get(documentId);
  }
  const { data } = await api.get(`/api/documents/${documentId}/file`, {
    responseType: 'arraybuffer',
  });
  pdfBytesCache.set(documentId, data);
  return data;
}

export async function deleteDocument(documentId) {
  const { data } = await api.delete(`/api/documents/${documentId}`);
  pdfBytesCache.delete(documentId);
  if (Array.isArray(cachedDocs)) {
    cachedDocs = cachedDocs.filter((d) => d.id !== documentId);
  }
  return data;
}
