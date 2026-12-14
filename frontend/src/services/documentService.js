import api from './api';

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

  return data;
}

export async function listDocuments() {
  const { data } = await api.get('/api/documents');
  return data;
}

export async function getDocument(documentId) {
  const { data } = await api.get(`/api/documents/${documentId}`);
  return data;
}

export async function fetchDocumentBytes(documentId) {
  const { data } = await api.get(`/api/documents/${documentId}/file`, {
    responseType: 'arraybuffer',
  });
  return data;
}

export async function deleteDocument(documentId) {
  const { data } = await api.delete(`/api/documents/${documentId}`);
  return data;
}
