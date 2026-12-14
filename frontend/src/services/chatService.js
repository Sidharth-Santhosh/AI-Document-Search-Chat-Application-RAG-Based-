import api, { API_BASE_URL } from './api';
import { auth } from './firebase';

let cachedChats = null;
const cachedChatDetails = new Map();

export function getCachedChats() {
  return cachedChats;
}

export function getCachedChatDetail(chatId) {
  return cachedChatDetails.get(chatId) || null;
}

export function clearChatCache() {
  cachedChats = null;
  cachedChatDetails.clear();
}

export async function sendChatMessage({ chatId = null, message, documentIds = [] }) {
  const { data } = await api.post('/api/chat', {
    chat_id: chatId,
    message,
    document_ids: documentIds,
    stream: false,
  });
  return data;
}

/**
 * Stream chat response from the backend using Server-Sent Events (SSE).
 * Falls back cleanly if streaming events arrive out of order or fail.
 */
export async function streamChatMessage(
  { chatId = null, message, documentIds = [] },
  { onMeta, onToken, onSources, onDone, onError, signal } = {}
) {
  const headers = {
    'Content-Type': 'application/json',
  };

  if (auth?.currentUser) {
    const token = await auth.currentUser.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}/api/chat`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      chat_id: chatId,
      message,
      document_ids: documentIds,
      stream: true,
    }),
  });

  if (!response.ok) {
    let errorMsg = 'Failed to generate a response. Please try again.';
    try {
      const errorData = await response.json();
      if (typeof errorData?.detail === 'string') {
        errorMsg = errorData.detail;
      }
    } catch {
      // Ignore JSON parse errors on error bodies
    }
    throw new Error(errorMsg);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream') || !response.body) {
    const data = await response.json();
    onMeta?.({ chat_id: data.chat_id, title: data.title });
    onToken?.(data.answer);
    onSources?.(data.sources || []);
    onDone?.(data);
    return data;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalPayload = null;

  const processLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const jsonStr = line.slice(5).trim();
    if (!jsonStr) return;

    let event;
    try {
      event = JSON.parse(jsonStr);
    } catch {
      return;
    }

    if (event.type === 'meta') {
      onMeta?.(event);
    } else if (event.type === 'token') {
      onToken?.(event.content || '');
    } else if (event.type === 'sources') {
      onSources?.(event.sources || []);
    } else if (event.type === 'done') {
      finalPayload = event;
      onDone?.(event);
    } else if (event.type === 'error') {
      const err = new Error(event.message || 'An error occurred during generation.');
      onError?.(err);
      throw err;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      processLine(line);
    }
  }

  if (buffer.trim()) {
    processLine(buffer);
  }

  return finalPayload;
}

export async function listChats() {
  const { data } = await api.get('/api/chats');
  cachedChats = Array.isArray(data) ? data : [];
  return cachedChats;
}

export async function getChat(chatId) {
  const { data } = await api.get(`/api/chats/${chatId}`);
  if (data?.id) {
    cachedChatDetails.set(data.id, data);
  }
  return data;
}

export async function renameChat(chatId, title) {
  const { data } = await api.patch(`/api/chats/${chatId}`, { title });
  if (Array.isArray(cachedChats)) {
    cachedChats = cachedChats.map((c) => (c.id === chatId ? { ...c, title } : c));
  }
  const detail = cachedChatDetails.get(chatId);
  if (detail) {
    cachedChatDetails.set(chatId, { ...detail, title });
  }
  return data;
}

export async function deleteChat(chatId) {
  const { data } = await api.delete(`/api/chats/${chatId}`);
  cachedChatDetails.delete(chatId);
  if (Array.isArray(cachedChats)) {
    cachedChats = cachedChats.filter((c) => c.id !== chatId);
  }
  return data;
}
