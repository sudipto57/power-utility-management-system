import { apiDownload, apiRequest } from './client';

// Public: the Support form on the first page (no login needed)
// data = { name, email, category, subject, message, attachment?: { name, type, data (base64) } }
// Answer: { ticket_number, email }. The problem goes to the office at once (no email code).
export const sendSupportProblem = (data) => apiRequest('/support', { method: 'POST', body: data });

// Admin: the Support page
export const getSupportTickets = (params) => apiRequest('/support', { params });
export const getSupportTicket = (id) => apiRequest(`/support/${id}`);
export const updateSupportTicket = (id, data) => apiRequest(`/support/${id}`, { method: 'PUT', body: data });
export const downloadSupportFile = (id) => apiDownload(`/support/${id}/attachment`);
