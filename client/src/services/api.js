import axios from 'axios';

const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL}/api`,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('meetspace_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const authAPI = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
};

export const userAPI = {
  getProfile: () => api.get('/users/profile'),
  updateProfile: (data) => api.put('/users/profile', data),
  changePassword: (data) => api.put('/users/password', data),
};

export const meetingAPI = {
  create: (data) => api.post('/meetings', data),
  getById: (meetingId) => api.get(`/meetings/${encodeURIComponent(meetingId)}`),
  join: (meetingId, passcode = '') =>
    api.post(`/meetings/${encodeURIComponent(meetingId)}/join`, { passcode }),
  leave: (meetingId) => api.post(`/meetings/${encodeURIComponent(meetingId)}/leave`),
  end: (meetingId) => api.post(`/meetings/${encodeURIComponent(meetingId)}/end`),
  toggleLock: (meetingId) => api.patch(`/meetings/${encodeURIComponent(meetingId)}/lock`),
  getHistory: (params) => api.get('/meetings/history', { params }),
  getMessages: (meetingId) => api.get(`/meetings/${encodeURIComponent(meetingId)}/messages`),
};

export function extractMeetingIdFromInput(input) {
  if (!input || typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const parts = url.pathname.split('/').filter(Boolean);
      return (parts[parts.length - 1] || '').toLowerCase();
    }
  } catch {
    // Fallback
  }
  const parts = trimmed.split('/').filter(Boolean);
  return (parts[parts.length - 1] || '').toLowerCase();
}

export default api;
