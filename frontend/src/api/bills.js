import { apiRequest } from './client';

export const getBills = (params) => apiRequest('/bills', { params });
// Readings waiting for a bill, with their month -> { data: [...], meta: { page, limit, total } }
export const getBillable = (params) => apiRequest('/bills/billable', { params, withMeta: true });
export const getBill = (id) => apiRequest(`/bills/${id}`);
// partMonth: bill a reading that is not one full month (1st to the last day) as a part month
export const previewBill = (readingId, partMonth = false) =>
  apiRequest('/bills/preview', { method: 'POST', body: { reading_id: readingId, part_month: partMonth } });
export const generateBill = (data) => apiRequest('/bills/generate', { method: 'POST', body: data });
export const markBillPaid = (id, data = {}) => apiRequest(`/bills/${id}/mark-paid`, { method: 'POST', body: data });
export const markBillUnpaid = (id) => apiRequest(`/bills/${id}/mark-unpaid`, { method: 'POST', body: {} });
export const waiveLateFee = (id, reason) => apiRequest(`/bills/${id}/waive-late-fee`, { method: 'POST', body: { reason } });
export const confirmPayment = (billId, paymentId) =>
  apiRequest(`/bills/${billId}/payments/${paymentId}/confirm`, { method: 'POST', body: {} });
export const rejectPayment = (billId, paymentId, note) =>
  apiRequest(`/bills/${billId}/payments/${paymentId}/reject`, { method: 'POST', body: { note } });
export const sendDueReminders = () => apiRequest('/bills/send-reminders', { method: 'POST', body: {} });
