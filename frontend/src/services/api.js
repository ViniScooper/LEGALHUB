const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export const TOKEN_KEY = 'legalhub_token';

function toQueryString(params) {
  if (!params || typeof params !== 'object') return '';
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      sp.append(key, String(value));
    }
  });
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export async function request(path, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    skipAuth = false,
  } = options;

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const finalHeaders = { ...headers };

  if (!isFormData && body !== undefined && !finalHeaders['Content-Type']) {
    finalHeaders['Content-Type'] = 'application/json';
  }

  if (!skipAuth) {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
      finalHeaders.Authorization = `Bearer ${token}`;
    }
  }

  const url = `${API_BASE}${path}`;
  let response;

  try {
    response = await fetch(url, {
      method,
      headers: finalHeaders,
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const netErr = new Error('Não foi possível conectar ao servidor. Verifique se o backend está online.');
    netErr.status = 0;
    throw netErr;
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : await response.text().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && !skipAuth) {
      window.dispatchEvent(new CustomEvent('legalhub:unauthorized', { detail: { path } }));
    }
    const message =
      (data && typeof data === 'object' && (data.error || data.message)) ||
      (typeof data === 'string' && data.trim()) ||
      `Erro na requisição (${response.status})`;
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  // Health
  health: () => request('/api/health', { skipAuth: true }),

  // Auth
  login: (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuth: true,
    }),
  register: (payload) =>
    request('/api/auth/register', {
      method: 'POST',
      body: payload,
      skipAuth: true,
    }),
  me: () => request('/api/auth/me'),

  // Dashboard & Activity & Search
  getDashboard: () => request('/api/dashboard'),
  getActivity: () => request('/api/activity'),
  search: (q) => request(`/api/search${toQueryString({ q })}`),

  // Clients (CRM)
  getClients: (params) => request(`/api/clients${toQueryString(params)}`),
  getClient: (id) => request(`/api/clients/${encodeURIComponent(id)}`),
  createClient: (data) =>
    request('/api/clients', { method: 'POST', body: data }),
  updateClient: (id, data) =>
    request(`/api/clients/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  deleteClient: (id) =>
    request(`/api/clients/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Cases (Processos)
  getCases: (params) => request(`/api/cases${toQueryString(params)}`),
  lookupCnj: (cnj) => request(`/api/cases/lookup-cnj${toQueryString({ cnj })}`),
  syncCaseCnj: (id) =>
    request(`/api/cases/${encodeURIComponent(id)}/sync-cnj`, { method: 'POST' }),
  createCase: (data) =>
    request('/api/cases', { method: 'POST', body: data }),
  updateCase: (id, data) =>
    request(`/api/cases/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  deleteCase: (id) =>
    request(`/api/cases/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addCaseTimeline: (id, data) =>
    request(`/api/cases/${encodeURIComponent(id)}/timeline`, { method: 'POST', body: data }),
  generateCaseShareToken: (id) =>
    request(`/api/cases/${encodeURIComponent(id)}/share-token`, { method: 'POST' }),

  // Public Case Track (Portal do Cliente)
  getPublicCaseTrack: (token) =>
    request(`/api/track/${encodeURIComponent(token)}`, { skipAuth: true }),

  // Publications (DJEN / OAB)
  searchDjen: (params) => request(`/api/publications/djen${toQueryString(params)}`),

  // Deadlines (Prazos)
  getDeadlines: (params) => request(`/api/deadlines${toQueryString(params)}`),
  createDeadline: (data) =>
    request('/api/deadlines', { method: 'POST', body: data }),
  updateDeadline: (id, data) =>
    request(`/api/deadlines/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  toggleDeadline: (id) =>
    request(`/api/deadlines/${encodeURIComponent(id)}/toggle`, { method: 'PATCH' }),
  deleteDeadline: (id) =>
    request(`/api/deadlines/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Documents (GED)
  getDocuments: (params) => request(`/api/documents${toQueryString(params)}`),
  createDocument: (data) =>
    request('/api/documents', { method: 'POST', body: data }),
  uploadDocument: (formData) =>
    request('/api/documents/upload', { method: 'POST', body: formData }),
  deleteDocument: (id) =>
    request(`/api/documents/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Public Collect Portal (DocCollect)
  getCollectRequest: (token) =>
    request(`/api/collect/${encodeURIComponent(token)}`, { skipAuth: true }),
  uploadCollectFile: (token, formData) =>
    request(`/api/collect/${encodeURIComponent(token)}/upload`, {
      method: 'POST',
      body: formData,
      skipAuth: true,
    }),

  // Finance
  getFinance: (params) => request(`/api/finance${toQueryString(params)}`),
  createFinance: (data) =>
    request('/api/finance', { method: 'POST', body: data }),
  updateFinance: (id, data) =>
    request(`/api/finance/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  deleteFinance: (id) =>
    request(`/api/finance/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Calculations
  getCalculations: () => request('/api/calculations'),
  createCalculation: (data) =>
    request('/api/calculations', { method: 'POST', body: data }),
  deleteCalculation: (id) =>
    request(`/api/calculations/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Jurisprudence
  getJurisprudence: (params) => request(`/api/jurisprudence${toQueryString(params)}`),
  createJurisprudence: (data) =>
    request('/api/jurisprudence', { method: 'POST', body: data }),
  updateJurisprudence: (id, data) =>
    request(`/api/jurisprudence/${encodeURIComponent(id)}`, { method: 'PATCH', body: data }),
  deleteJurisprudence: (id) =>
    request(`/api/jurisprudence/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Automations
  getAutomations: () => request('/api/automations'),
  createAutomation: (data) =>
    request('/api/automations', { method: 'POST', body: data }),
  updateAutomation: (id, data) =>
    request(`/api/automations/${encodeURIComponent(id)}`, { method: 'PATCH', body: data }),
  deleteAutomation: (id) =>
    request(`/api/automations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  runAutomation: (id) =>
    request(`/api/automations/${encodeURIComponent(id)}/run`, { method: 'POST' }),
  getDailyDigest: () => request('/api/automations/daily-digest'),
  sendDailyDigest: () =>
    request('/api/automations/daily-digest/send', { method: 'POST' }),

  // Team
  getTeam: () => request('/api/team'),
  createTeamMember: (data) =>
    request('/api/team', { method: 'POST', body: data }),
  updateTeamMember: (id, data) =>
    request(`/api/team/${encodeURIComponent(id)}`, { method: 'PATCH', body: data }),

  // Analytics
  getAnalytics: () => request('/api/analytics'),

  // Legal AI
  getAiHistory: () => request('/api/ai/history'),
  runAiAssist: (data) =>
    request('/api/ai/assist', { method: 'POST', body: data }),
  runAiAssistFile: (formData) =>
    request('/api/ai/assist-file', { method: 'POST', body: formData }),

  // Platform Admin (Aprovação & Gestão de Escritórios)
  getAdminRequests: (params) => request(`/api/admin/requests${toQueryString(params)}`),
  approveAdminRequest: (id, data = {}) =>
    request(`/api/admin/requests/${encodeURIComponent(id)}/approve`, { method: 'POST', body: data }),
  rejectAdminRequest: (id, data = {}) =>
    request(`/api/admin/requests/${encodeURIComponent(id)}/reject`, { method: 'POST', body: data }),
  createAdminFirm: (data) =>
    request('/api/admin/firms', { method: 'POST', body: data }),
  updateAdminFirm: (id, data) =>
    request(`/api/admin/firms/${encodeURIComponent(id)}`, { method: 'PATCH', body: data }),
};

/* ==========================================================================
   Helpers & Domain Constants
   ========================================================================== */
export const CRM_STAGES = [
  'lead',
  'triagem',
  'proposta',
  'contrato',
  'ativo',
  'inativo',
];

export const STAGE_LABELS = {
  lead: 'Lead',
  triagem: 'Triagem',
  proposta: 'Proposta',
  contrato: 'Contrato',
  ativo: 'Cliente Ativo',
  inativo: 'Inativo',
  // Case / workflow aliases
  novo: 'Novo',
  em_andamento: 'Em andamento',
  aguardando: 'Aguardando',
  recurso: 'Em recurso',
  concluido: 'Concluído',
  arquivado: 'Arquivado',
};

export const ROLE_LABELS = {
  socio: 'Sócio',
  admin: 'Sócio',
  advogado: 'Advogado(a)',
  estagiario: 'Estagiário(a)',
  financeiro: 'Financeiro',
};

export function formatCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 'R$ 0,00';
  return num.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function parseDateSafe(input) {
  if (!input) return null;
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input;
  const str = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(dateInput) {
  const dt = parseDateSafe(dateInput);
  if (!dt) return '—';
  return dt.toLocaleDateString('pt-BR');
}

export function formatDateTime(dateInput) {
  const dt = parseDateSafe(dateInput);
  if (!dt) return '—';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getDaysLabel(dateStr) {
  const target = parseDateSafe(dateStr);
  if (!target) return 'Sem data';

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Amanhã';
  if (diffDays === -1) return 'Ontem';
  if (diffDays > 1) return `Em ${diffDays} dias`;
  return `Atrasado há ${Math.abs(diffDays)} dias`;
}

export default api;
