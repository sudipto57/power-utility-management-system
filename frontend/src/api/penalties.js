import { apiRequest } from './client';

// The admin Penalty page (Bills & Payments -> Penalty)
// params: { page, limit } for the list of bills with a penalty (the answer has bills_page: { page, limit, total })
export const getPenalties = (params) => apiRequest('/penalties', { params });
export const updatePenaltySettings = (data) => apiRequest('/penalties/settings', { method: 'PUT', body: data });
export const checkPenalties = () => apiRequest('/penalties/check', { method: 'POST', body: {} });
