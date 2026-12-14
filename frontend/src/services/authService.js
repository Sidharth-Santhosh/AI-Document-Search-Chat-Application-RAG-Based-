import api from './api';

export async function verifyAuthToken() {
  const { data } = await api.post('/api/auth/verify');
  return data;
}

export async function checkBackendHealth() {
  const { data } = await api.get('/api/health', { timeout: 8000 });
  return data;
}
