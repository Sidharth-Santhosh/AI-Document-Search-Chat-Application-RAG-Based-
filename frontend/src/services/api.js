import axios from 'axios';
import { auth } from './firebase';

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '');

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 120000, // Allow time for PDF embedding generation on large uploads
});

// Automatically attach the current Firebase user's ID token to every API request.
api.interceptors.request.use(
  async (config) => {
    if (auth?.currentUser) {
      const token = await auth.currentUser.getIdToken();
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

/**
 * Convert Axios / HTTP errors into safe, user-friendly messages without exposing stack traces.
 */
export function extractErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;

  if (error.code === 'ECONNABORTED') {
    return 'The request timed out. Please try again or check your connection.';
  }

  if (!error.response) {
    return 'Unable to reach the server. Please verify the backend is running.';
  }

  const { status, data } = error.response;

  if (typeof data?.detail === 'string' && data.detail.trim()) {
    return data.detail;
  }

  if (Array.isArray(data?.detail) && data.detail.length > 0) {
    return data.detail.map((item) => item.msg || 'Invalid input').join(', ');
  }

  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message;
  }

  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'You do not have permission to access this resource.';
  if (status === 404) return 'The requested item could not be found.';
  if (status === 413) return 'The uploaded file exceeds the maximum allowed size.';
  if (status >= 500) return 'A server error occurred. Please try again shortly.';

  return fallback;
}

export default api;
