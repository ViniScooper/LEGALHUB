import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, formatCurrency, formatDate, formatDateTime, STAGE_LABELS } from '../services/api';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const CLIENT_STAGES = [
  { key: 'lead', label: 'Lead', badge: 'badge-blue' },
  { key: 'proposta', label: 'Proposta', badge: 'badge-amber' },
  { key: 'contrato', label: 'Contrato', badge: 'badge-purple' },
  { key: 'ativo', label: 'Cliente Ativo', badge: 'badge-green' },
];

const AREAS = ['Trabalhista', 'Cível', 'Previdenciário', 'Empresarial', 'Tributário', 'Família'];

const ORIGINS = ['Indicação', 'Google / Busca', 'Instagram / Social', 'Site / Landing Page', 'Evento / Networking', 'Parceria', 'Outro'];

const CASE_STAGE_BADGE = {
  distribuicao: { label: 'Distribuição', cls: 'badge-blue' },
  citacao: { label: 'Citação', cls: 'badge-purple' },
  instrucao: { label: 'Instrução', cls: 'badge-indigo' },
  sentenca: { label: 'Sentença', cls: 'badge-amber' },
  recurso: { label: 'Recurso', cls: 'badge-red' },
  arquivado: { label: 'Arquivado', cls: 'badge-green' },
};

const EMPTY_CLIENT_FORM = {
  name: '',
  type: 'PF',
  document: '',
  email: '',
  phone: '',
  stage: 'lead',
  area: 'Cível',
  origin: 'Indicação',
  notes: '',
};

function toArray(res) {
  return Array.isArray(res) ? res : res?.items || [];
}

function getStageMeta(stageKey) {
  return CLIENT_STAGES.find((s) => s.key === stageKey) || {
    key: stageKey,
    label: STAGE_LABELS[stageKey] || stageKey || '—',
    badge: 'badge-gray',
  };
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function buildWhatsAppUrl(phone, name) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  const fullNumber = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  const greeting = name ? `Olá, ${name}! Entro em contato pelo escritório.` : 'Olá! Entro em contato pelo escritório.';
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(greeting)}`;
}

function isSafeUrl(url) {
  if (!url) return false;
  const trimmed = String(url).trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export default function ClientsModule() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewMode, setViewMode] = useState('kanban');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [form, setForm] = useState(EMPTY_CLIENT_FORM);
  const [saving, setSaving] = useState(false);
  const [movingId, setMovingId] = useState(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerTab, setDrawerTab] = useState('visao');
  const [dossier, setDossier] = useState(null);

  const loadClients = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await api.getClients();
      setClients(toArray(res));
    } catch (err) {
      const msg = err?.message || 'Erro ao carregar clientes.';
      setError(msg);
      if (silent) toast.error(msg);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  // Abre modal automaticamente com ?novo=1
  useEffect(() => {
    if (searchParams.get('novo') === '1') {
      setEditingClient(null);
      setForm(EMPTY_CLIENT_FORM);
      setModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('novo');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Fecha modal/drawer com Escape
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (modalOpen) setModalOpen(false);
        else if (drawerOpen) setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, drawerOpen]);

  const filteredClients = useMemo(() => {
    const q = normalizeText(search);
    return clients.filter((cl) => {
      if (stageFilter && cl.stage !== stageFilter) return false;
      if (areaFilter && normalizeText(cl.area) !== normalizeText(areaFilter)) return false;
      if (q) {
        const hay = [cl.name, cl.document, cl.email, cl.phone, cl.area, cl.origin]
          .map(normalizeText)
          .join(' ');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [clients, search, stageFilter, areaFilter]);

  const openCreateModal = () => {
    setEditingClient(null);
    setForm(EMPTY_CLIENT_FORM);
    setModalOpen(true);
  };

  const openEditModal = (client) => {
    setEditingClient(client);
    setForm({
      name: client.name || '',
      type: client.type === 'PJ' ? 'PJ' : 'PF',
      document: client.document || '',
      email: client.email || '',
      phone: client.phone || '',
      stage: CLIENT_STAGES.some((s) => s.key === client.stage) ? client.stage : 'lead',
      area: client.area || 'Cível',
      origin: client.origin || '',
      notes: client.notes || '',
    });
    setModalOpen(true);
  };

  const openDossier = async (client) => {
    if (!client?.id) return;
    setDrawerOpen(true);
    setDrawerTab('visao');
    setDrawerLoading(true);
    setDossier({
      client,
      cases: [],
      documents: [],
      finance: [],
      financeRestricted: false,
    });
    try {
      const res = await api.getClient(client.id);
      setDossier({
        client: res?.client || client,
        cases: Array.isArray(res?.cases) ? res.cases : [],
        documents: Array.isArray(res?.documents) ? res.documents : [],
        finance: Array.isArray(res?.finance) ? res.finance : [],
        financeRestricted: Boolean(res?.financeRestricted),
      });
    } catch (err) {
      toast.error(err?.message || 'Erro ao carregar visão 360° do cliente.');
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleSaveClient = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      toast.error('Informe o nome do cliente.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name,
        type: form.type === 'PJ' ? 'PJ' : 'PF',
        document: form.document.trim() || null,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        stage: form.stage || 'lead',
        area: form.area || null,
        origin: form.origin.trim() || null,
        notes: form.notes.trim(),
      };

      if (editingClient) {
        const updated = await api.updateClient(editingClient.id, payload);
        setClients((prev) =>
          prev.map((c) =>
            c.id === editingClient.id
              ? { ...c, ...updated, casesCount: c.casesCount ?? 0, docsCount: c.docsCount ?? 0 }
              : c
          )
        );
        if (dossier?.client?.id === editingClient.id) {
          setDossier((prev) => (prev ? { ...prev, client: { ...prev.client, ...updated } } : prev));
        }
        toast.success('Cliente atualizado com sucesso!');
      } else {
        const created = await api.createClient(payload);
        setClients((prev) => [created, ...prev]);
        toast.success('Cliente cadastrado com sucesso!');
      }
      setModalOpen(false);
    } catch (err) {
      toast.error(err?.message || 'Erro ao salvar cliente.');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStage = async (client, targetStage) => {
    if (!client || client.stage === targetStage || movingId === client.id) return;
    setMovingId(client.id);
    try {
      const updated = await api.updateClient(client.id, { stage: targetStage });
      setClients((prev) =>
        prev.map((c) =>
          c.id === client.id
            ? { ...c, ...updated, casesCount: c.casesCount ?? 0, docsCount: c.docsCount ?? 0 }
            : c
        )
      );
      if (dossier?.client?.id === client.id) {
        setDossier((prev) => (prev ? { ...prev, client: { ...prev.client, ...updated } } : prev));
      }
      toast.success(`Cliente movido para "${getStageMeta(targetStage).label}".`);
    } catch (err) {
      toast.error(err?.message || 'Erro ao alterar estágio do cliente.');
    } finally {
      setMovingId(null);
    }
  };

  const handleDeleteClient = async (client) => {
    if (!client?.id) return;
    const confirmed = window.confirm(`Deseja realmente excluir o cliente "${client.name}"?`);
    if (!confirmed) return;

    try {
      await api.deleteClient(client.id);
      setClients((prev) => prev.filter((c) => c.id !== client.id));
      if (dossier?.client?.id === client.id) {
        setDrawerOpen(false);
        setDossier(null);
      }
      toast.success('Cliente excluído.');
    } catch (err) {
      toast.error(err?.message || 'Erro ao excluir cliente.');
    }
  };

  const handlePrintDossier = () => {
    window.print();
  };

  const financeTotals = useMemo(() => {
    const items = dossier?.finance || [];
    let received = 0;
    let pending = 0;
    let expenses = 0;
    for (const tx of items) {
      const amount = Number(tx.amount || 0);
      if (tx.txType === 'receita') {
        if (tx.status === 'pago') received += amount;
        else pending += amount;
      } else {
        expenses += amount;
      }
    }
    return { received, pending, expenses };
  }, [dossier?.finance]);

  const activeClient = dossier?.client || null;
  const activeWaUrl = activeClient ? buildWhatsAppUrl(activeClient.phone, activeClient.name) : null;

  return (
    <div>
      <style>{`
        .client-print-report {
          display: none;
        }
        @media print {
          body * {
            visibility: hidden !important;
          }
          .no-print,
          .no-print * {
            display: none !important;
          }
          .client-print-report,
          .client-print-report * {
            visibility: visible !important;
          }
          .client-print-report {
            display: block !important;
            position: fixed;
            inset: 0;
            width: 100%;
            background: #ffffff !important;
            color: #111827 !important;
            padding: 24px 28px;
            font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
            font-size: 12px;
            line-height: 1.45;
          }
          .client-print-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #1f2937;
            padding-bottom: 12px;
            margin-bottom: 18px;
          }
          .client-print-section {
            margin-bottom: 18px;
            page-break-inside: avoid;
          }
          .client-print-section h3 {
            font-size: 13px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: #1f2937;
            border-bottom: 1px solid #d1d5db;
            padding-bottom: 4px;
            margin: 0 0 10px 0;
          }
          .client-print-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px 18px;
          }
          .client-print-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 6px;
          }
          .client-print-table th,
          .client-print-table td {
            border: 1px solid #d1d5db;
            padding: 6px 8px;
            text-align: left;
            font-size: 11px;
            color: #111827;
          }
          .client-print-table th {
            background: #f3f4f6 !important;
            font-weight: 700;
          }
        }
      `}</style>

      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Clientes &amp; CRM</h1>
          <p className="page-subtitle">
            {filteredClients.length} de {clients.length} cliente{clients.length === 1 ? '' : 's'} no funil
          </p>
        </div>
        <div className="page-actions" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadClients(true)}>
            Atualizar
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
            + Novo Cliente
          </button>
        </div>
      </div>

      {error && (
        <div className="card mb-4 no-print" style={{ borderColor: 'rgba(239, 68, 68, 0.35)', background: 'var(--red-soft)' }}>
          <span className="text-sm text-red" style={{ fontWeight: 600 }}>{error}</span>
        </div>
      )}

      {/* Toolbar de Filtros */}
      <div className="toolbar no-print">
        <div className="toolbar-left">
          <div className="search-box" style={{ flex: '1 1 200px', minWidth: 0, maxWidth: '100%' }}>
            <span className="search-box-icon">
              <Icon name="search" size={15} />
            </span>
            <input
              type="search"
              className="input"
              placeholder="Buscar nome, CPF/CNPJ ou e-mail..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="select"
            style={{ flex: '1 1 140px', maxWidth: '100%', minWidth: 0 }}
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label="Filtrar por estágio"
          >
            <option value="">Todos os estágios</option>
            {CLIENT_STAGES.map((st) => (
              <option key={st.key} value={st.key}>{st.label}</option>
            ))}
          </select>

          <select
            className="select"
            style={{ flex: '1 1 140px', maxWidth: '100%', minWidth: 0 }}
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            aria-label="Filtrar por área"
          >
            <option value="">Todas as áreas</option>
            {AREAS.map((area) => (
              <option key={area} value={area}>{area}</option>
            ))}
          </select>
        </div>

        <div className="toolbar-right">
          <div className="segmented" role="group" aria-label="Modo de visualização">
            <button
              type="button"
              className={`segmented-btn ${viewMode === 'kanban' ? 'active' : ''}`}
              onClick={() => setViewMode('kanban')}
            >
              Funil Kanban
            </button>
            <button
              type="button"
              className={`segmented-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => setViewMode('table')}
            >
              Tabela
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="loading-state no-print">
          <span className="spinner" />
          <span>Carregando clientes...</span>
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="card no-print">
          <div className="empty-state">
            <strong>Nenhum cliente encontrado</strong>
            <p>Ajuste os filtros ou cadastre um novo cliente ou lead no funil CRM.</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
              + Novo Cliente
            </button>
          </div>
        </div>
      ) : viewMode === 'table' ? (
        <div className="table-wrap no-print">
          <table className="table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Tipo / Doc.</th>
                <th>Contato</th>
                <th>Estágio</th>
                <th>Área / Origem</th>
                <th>Vínculos</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredClients.map((cl) => {
                const waUrl = buildWhatsAppUrl(cl.phone, cl.name);
                return (
                  <tr key={cl.id} style={{ cursor: 'pointer' }} onClick={() => openDossier(cl)}>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--text)' }}>{cl.name}</div>
                    </td>
                    <td>
                      <span className={`badge ${cl.type === 'PJ' ? 'badge-indigo' : 'badge-teal'}`}>
                        {cl.type || 'PF'}
                      </span>
                      {cl.document && (
                        <div className="text-xs text-muted font-mono" style={{ marginTop: 2 }}>{cl.document}</div>
                      )}
                    </td>
                    <td>
                      <div className="text-sm">{cl.email || '—'}</div>
                      <div className="text-xs text-muted">{cl.phone || ''}</div>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <select
                        className="select"
                        style={{ padding: '5px 8px', fontSize: '0.8rem', minWidth: 130 }}
                        value={cl.stage}
                        disabled={movingId === cl.id}
                        onChange={(e) => handleMoveStage(cl, e.target.value)}
                      >
                        {CLIENT_STAGES.map((st) => (
                          <option key={st.key} value={st.key}>{st.label}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div>{cl.area || '—'}</div>
                      <div className="text-xs text-muted">{cl.origin || ''}</div>
                    </td>
                    <td>
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className="badge badge-gray">{cl.casesCount || 0} proc.</span>
                        <span className="badge badge-gray">{cl.docsCount || 0} doc.</span>
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <div className="table-actions">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-success btn-sm"
                            title="Conversar no WhatsApp"
                          >
                            WhatsApp
                          </a>
                        )}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openDossier(cl)}>
                          360°
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditModal(cl)}>
                          Editar
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteClient(cl)}>
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="kanban-board no-print">
          {CLIENT_STAGES.map((stage, stageIdx) => {
            const itemsInStage = filteredClients.filter((c) => c.stage === stage.key);
            return (
              <div className="kanban-col" key={stage.key} style={{ flex: '1 0 260px' }}>
                <div className="kanban-col-header">
                  <span className={`badge ${stage.badge}`}>{stage.label}</span>
                  <span className="kanban-col-count">{itemsInStage.length}</span>
                </div>
                <div className="kanban-cards">
                  {itemsInStage.length === 0 ? (
                    <div className="text-xs text-muted" style={{ textAlign: 'center', padding: '18px 8px' }}>
                      Nenhum cliente neste estágio
                    </div>
                  ) : (
                    itemsInStage.map((cl) => {
                      const waUrl = buildWhatsAppUrl(cl.phone, cl.name);
                      return (
                        <div key={cl.id} className="kanban-card" onClick={() => openDossier(cl)}>
                          <div className="flex items-center justify-between gap-2">
                            <span className={`badge ${cl.type === 'PJ' ? 'badge-indigo' : 'badge-teal'}`}>
                              {cl.type || 'PF'}
                            </span>
                            {cl.area && <span className="text-xs text-muted">{cl.area}</span>}
                          </div>
                          <div className="kanban-card-title">{cl.name}</div>
                          {cl.document && (
                            <div className="text-xs text-muted font-mono">{cl.document}</div>
                          )}
                          <div className="text-xs text-muted truncate">{cl.email || cl.phone || 'Sem contato'}</div>
                          <div className="kanban-card-meta">
                            <span>{cl.casesCount || 0} proc. · {cl.docsCount || 0} doc.</span>
                            {cl.origin && <span className="truncate" style={{ minWidth: 0 }}>{cl.origin}</span>}
                          </div>
                          <div
                            className="flex items-center justify-between gap-1 kanban-card-actions"
                            style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              title="Estágio anterior"
                              disabled={stageIdx === 0 || movingId === cl.id}
                              onClick={() => handleMoveStage(cl, CLIENT_STAGES[stageIdx - 1].key)}
                            >
                              <Icon name="arrowRight" size={15} style={{ transform: 'rotate(180deg)' }} />
                            </button>
                            {waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-success btn-sm"
                                style={{ flex: 1, padding: '4px 8px', fontSize: '0.74rem' }}
                              >
                                WhatsApp
                              </a>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ flex: 1, padding: '4px 8px', fontSize: '0.74rem' }}
                                onClick={() => openDossier(cl)}
                              >
                                Ver 360°
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              title="Avançar estágio"
                              disabled={stageIdx === CLIENT_STAGES.length - 1 || movingId === cl.id}
                              onClick={() => handleMoveStage(cl, CLIENT_STAGES[stageIdx + 1].key)}
                            >
                              <Icon name="arrowRight" size={15} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-out Drawer 360° */}
      {drawerOpen && activeClient && (
        <div
          className="drawer-backdrop no-print"
          onClick={(e) => e.target === e.currentTarget && setDrawerOpen(false)}
        >
          <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="client-drawer-title">
            <div className="drawer-header">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="flex items-center gap-2 flex-wrap" style={{ marginBottom: 4 }}>
                  <span className={`badge ${activeClient.type === 'PJ' ? 'badge-indigo' : 'badge-teal'}`}>
                    {activeClient.type || 'PF'}
                  </span>
                  <span className={`badge ${getStageMeta(activeClient.stage).badge}`}>
                    {getStageMeta(activeClient.stage).label}
                  </span>
                </div>
                <h2 className="modal-title" id="client-drawer-title" style={{ wordBreak: 'break-word' }}>
                  {activeClient.name}
                </h2>
                <div className="text-xs text-muted font-mono">
                  {activeClient.document || 'Documento não informado'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm no-print"
                aria-label="Fechar ficha 360°"
                onClick={() => setDrawerOpen(false)}
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            <div className="drawer-body">
              {/* Ações rápidas do dossiê */}
              <div className="flex items-center gap-2 flex-wrap mb-4 no-print">
                {activeWaUrl ? (
                  <a
                    href={activeWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-success btn-sm"
                  >
                    Conversar no WhatsApp
                  </a>
                ) : (
                  <span className="badge badge-gray">Sem telefone p/ WhatsApp</span>
                )}
                {activeClient.email && (
                  <a href={`mailto:${activeClient.email}`} className="btn btn-secondary btn-sm">
                    Enviar E-mail
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={drawerLoading}
                  onClick={handlePrintDossier}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <Icon name="printer" size={14} />
                  Relatório PDF
                </button>
              </div>

              <div className="tabs no-print" style={{ marginBottom: 16 }}>
                <button
                  type="button"
                  className={`tab ${drawerTab === 'visao' ? 'active' : ''}`}
                  onClick={() => setDrawerTab('visao')}
                >
                  Visão Geral
                </button>
                <button
                  type="button"
                  className={`tab ${drawerTab === 'processos' ? 'active' : ''}`}
                  onClick={() => setDrawerTab('processos')}
                >
                  Processos ({dossier?.cases?.length || 0})
                </button>
                <button
                  type="button"
                  className={`tab ${drawerTab === 'documentos' ? 'active' : ''}`}
                  onClick={() => setDrawerTab('documentos')}
                >
                  Documentos ({dossier?.documents?.length || 0})
                </button>
                <button
                  type="button"
                  className={`tab ${drawerTab === 'financeiro' ? 'active' : ''}`}
                  onClick={() => setDrawerTab('financeiro')}
                >
                  Financeiro
                </button>
              </div>

              {drawerLoading ? (
                <div className="loading-state" style={{ padding: '32px 12px' }}>
                  <span className="spinner spinner-sm" />
                  <span>Carregando dados vinculados...</span>
                </div>
              ) : drawerTab === 'visao' ? (
                <div className="form-grid">
                  <div className="field">
                    <label className="label" htmlFor="drawer-stage">Estágio no Funil CRM</label>
                    <select
                      id="drawer-stage"
                      className="select"
                      value={activeClient.stage}
                      disabled={movingId === activeClient.id}
                      onChange={(e) => handleMoveStage(activeClient, e.target.value)}
                    >
                      {CLIENT_STAGES.map((st) => (
                        <option key={st.key} value={st.key}>{st.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid-2" style={{ gap: 12, fontSize: '0.86rem' }}>
                    <div>
                      <div className="text-xs text-muted">E-mail</div>
                      <div style={{ fontWeight: 600, color: 'var(--text)', wordBreak: 'break-word' }}>
                        {activeClient.email || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted">Telefone / WhatsApp</div>
                      <div style={{ fontWeight: 600, color: 'var(--text)' }}>{activeClient.phone || '—'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted">Área</div>
                      <div style={{ fontWeight: 600, color: 'var(--text)' }}>{activeClient.area || '—'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted">Origem</div>
                      <div style={{ fontWeight: 600, color: 'var(--text)' }}>{activeClient.origin || '—'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted">Cadastrado em</div>
                      <div className="text-soft">{formatDateTime(activeClient.createdAt)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted">Atualizado em</div>
                      <div className="text-soft">{formatDateTime(activeClient.updatedAt)}</div>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: 4 }}>
                      Notas
                    </div>
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: 'var(--surface-2)',
                        border: '1px solid var(--border)',
                        fontSize: '0.86rem',
                        whiteSpace: 'pre-wrap',
                        color: activeClient.notes ? 'var(--text-soft)' : 'var(--muted)',
                      }}
                    >
                      {activeClient.notes || 'Nenhuma observação registrada.'}
                    </div>
                  </div>
                </div>
              ) : drawerTab === 'processos' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {(dossier?.cases || []).length === 0 ? (
                    <div className="empty-state" style={{ padding: '28px 12px' }}>
                      <strong>Nenhum processo vinculado</strong>
                      <p>Cadastre um processo e associe este cliente.</p>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => navigate('/app/processos?novo=1')}
                      >
                        + Novo Processo
                      </button>
                    </div>
                  ) : (
                    dossier.cases.map((cs) => {
                      const st = CASE_STAGE_BADGE[cs.stage] || { label: cs.stage || '—', cls: 'badge-gray' };
                      return (
                        <div
                          key={cs.id}
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            background: 'var(--surface-2)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap" style={{ marginBottom: 4 }}>
                            <strong style={{ fontSize: '0.9rem', color: 'var(--text)' }}>{cs.title}</strong>
                            <span className={`badge ${st.cls}`}>{st.label}</span>
                          </div>
                          <div className="text-xs text-muted font-mono">{cs.cnjNumber || 'Sem CNJ'}</div>
                          <div className="flex items-center justify-between gap-2 text-xs mt-2">
                            <span className="text-muted">{cs.area || '—'}</span>
                            <strong style={{ color: 'var(--text)' }}>{formatCurrency(cs.caseValue)}</strong>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : drawerTab === 'documentos' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {(dossier?.documents || []).length === 0 ? (
                    <div className="empty-state" style={{ padding: '28px 12px' }}>
                      <strong>Nenhum documento vinculado</strong>
                      <p>Os documentos e links DocCollect deste cliente aparecerão aqui.</p>
                    </div>
                  ) : (
                    dossier.documents.map((doc) => {
                      const safeHref = isSafeUrl(doc.fileUrl) ? doc.fileUrl : null;
                      return (
                        <div
                          key={doc.id}
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            background: 'var(--surface-2)',
                            border: '1px solid var(--border)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text)' }}>
                              {doc.title}
                            </div>
                            <div className="text-xs text-muted">
                              {doc.category || 'geral'} · {formatDate(doc.createdAt)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`badge ${
                                doc.status === 'recebido' || doc.status === 'ativo'
                                  ? 'badge-green'
                                  : 'badge-amber'
                              }`}
                            >
                              {doc.status || 'ativo'}
                            </span>
                            {safeHref && (
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-secondary btn-sm"
                              >
                                Abrir
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : dossier?.financeRestricted ? (
                <div className="empty-state" style={{ padding: '32px 12px' }}>
                  <span className="badge badge-gray">Acesso Restrito</span>
                  <strong>Financeiro indisponível para este perfil</strong>
                  <p>Estagiários não têm permissão para visualizar lançamentos financeiros.</p>
                </div>
              ) : (
                <div>
                  <div className="grid-3 mb-4" style={{ gap: 8 }}>
                    <div style={{ padding: 10, borderRadius: 10, background: 'var(--green-soft)', border: '1px solid var(--border)', minWidth: 0 }}>
                      <div className="text-xs text-muted">Recebido</div>
                      <div style={{ fontWeight: 800, fontSize: '0.92rem', color: 'var(--green)' }}>
                        {formatCurrency(financeTotals.received)}
                      </div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 10, background: 'var(--gold-soft)', border: '1px solid var(--border)', minWidth: 0 }}>
                      <div className="text-xs text-muted">A Receber</div>
                      <div style={{ fontWeight: 800, fontSize: '0.92rem', color: 'var(--gold)' }}>
                        {formatCurrency(financeTotals.pending)}
                      </div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 10, background: 'var(--red-soft)', border: '1px solid var(--border)', minWidth: 0 }}>
                      <div className="text-xs text-muted">Despesas</div>
                      <div style={{ fontWeight: 800, fontSize: '0.92rem', color: 'var(--red)' }}>
                        {formatCurrency(financeTotals.expenses)}
                      </div>
                    </div>
                  </div>

                  {(dossier?.finance || []).length === 0 ? (
                    <div className="empty-state" style={{ padding: '24px 12px' }}>
                      <strong>Sem lançamentos financeiros</strong>
                      <p>Nenhum honorário ou despesa vinculado a este cliente.</p>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {dossier.finance.map((tx) => (
                        <div
                          key={tx.id}
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            background: 'var(--surface-2)',
                            border: '1px solid var(--border)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: '1 1 140px' }}>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text)' }}>
                              {tx.title}
                            </div>
                            <div className="text-xs text-muted">
                              {tx.category || 'outros'} · Venc.: {formatDate(tx.dueDate)}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: '0.9rem',
                                color: tx.txType === 'receita' ? 'var(--green)' : 'var(--red)',
                              }}
                            >
                              {tx.txType === 'receita' ? '+' : '-'}{formatCurrency(tx.amount)}
                            </div>
                            <span className={`badge ${tx.status === 'pago' ? 'badge-green' : 'badge-amber'}`}>
                              {tx.status || 'pendente'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="drawer-footer no-print" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => handleDeleteClient(activeClient)}
              >
                Excluir
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => openEditModal(activeClient)}
              >
                Editar Cliente
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDrawerOpen(false)}
              >
                Fechar
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Versão dedicada para impressão / PDF do dossiê completo */}
      {drawerOpen && activeClient && (
        <section className="client-print-report" aria-hidden="true">
          <div className="client-print-header">
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#4b5563' }}>
                LegalHub · Dossiê Completo do Cliente
              </div>
              <h1 style={{ fontSize: 20, margin: '4px 0 2px', color: '#111827' }}>{activeClient.name}</h1>
              <div style={{ fontSize: 11, color: '#4b5563' }}>
                {activeClient.type || 'PF'} · {activeClient.document || 'Documento não informado'} · Estágio:{' '}
                {getStageMeta(activeClient.stage).label}
              </div>
            </div>
            <div style={{ textAlign: 'right', fontSize: 11, color: '#4b5563' }}>
              Emitido em {formatDateTime(new Date())}
            </div>
          </div>

          <div className="client-print-section">
            <h3>Dados Cadastrais</h3>
            <div className="client-print-grid">
              <div><strong>E-mail:</strong> {activeClient.email || '—'}</div>
              <div><strong>Telefone / WhatsApp:</strong> {activeClient.phone || '—'}</div>
              <div><strong>Área:</strong> {activeClient.area || '—'}</div>
              <div><strong>Origem:</strong> {activeClient.origin || '—'}</div>
              <div><strong>Cadastrado em:</strong> {formatDateTime(activeClient.createdAt)}</div>
              <div><strong>Atualizado em:</strong> {formatDateTime(activeClient.updatedAt)}</div>
            </div>
            {activeClient.notes && (
              <div style={{ marginTop: 10 }}>
                <strong>Notas:</strong>
                <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{activeClient.notes}</div>
              </div>
            )}
          </div>

          <div className="client-print-section">
            <h3>Processos Vinculados ({dossier?.cases?.length || 0})</h3>
            {(dossier?.cases || []).length === 0 ? (
              <div>Nenhum processo vinculado.</div>
            ) : (
              <table className="client-print-table">
                <thead>
                  <tr>
                    <th>Processo</th>
                    <th>CNJ</th>
                    <th>Área</th>
                    <th>Fase</th>
                    <th>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {dossier.cases.map((cs) => (
                    <tr key={cs.id}>
                      <td>{cs.title}</td>
                      <td>{cs.cnjNumber || '—'}</td>
                      <td>{cs.area || '—'}</td>
                      <td>{CASE_STAGE_BADGE[cs.stage]?.label || cs.stage || '—'}</td>
                      <td>{formatCurrency(cs.caseValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="client-print-section">
            <h3>Documentos Vinculados ({dossier?.documents?.length || 0})</h3>
            {(dossier?.documents || []).length === 0 ? (
              <div>Nenhum documento vinculado.</div>
            ) : (
              <table className="client-print-table">
                <thead>
                  <tr>
                    <th>Título</th>
                    <th>Categoria</th>
                    <th>Status</th>
                    <th>Data</th>
                  </tr>
                </thead>
                <tbody>
                  {dossier.documents.map((doc) => (
                    <tr key={doc.id}>
                      <td>{doc.title}</td>
                      <td>{doc.category || 'geral'}</td>
                      <td>{doc.status || 'ativo'}</td>
                      <td>{formatDate(doc.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {!dossier?.financeRestricted && (
            <div className="client-print-section">
              <h3>Resumo Financeiro</h3>
              <div style={{ display: 'flex', gap: 24, marginBottom: 8 }}>
                <div><strong>Recebido:</strong> {formatCurrency(financeTotals.received)}</div>
                <div><strong>A Receber:</strong> {formatCurrency(financeTotals.pending)}</div>
                <div><strong>Despesas:</strong> {formatCurrency(financeTotals.expenses)}</div>
              </div>
              {(dossier?.finance || []).length > 0 && (
                <table className="client-print-table">
                  <thead>
                    <tr>
                      <th>Descrição</th>
                      <th>Tipo</th>
                      <th>Vencimento</th>
                      <th>Status</th>
                      <th>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dossier.finance.map((tx) => (
                      <tr key={tx.id}>
                        <td>{tx.title}</td>
                        <td>{tx.txType === 'receita' ? 'Receita' : 'Despesa'}</td>
                        <td>{formatDate(tx.dueDate)}</td>
                        <td>{tx.status || 'pendente'}</td>
                        <td>
                          {tx.txType === 'receita' ? '+' : '-'} {formatCurrency(tx.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>
      )}

      {/* Modal Novo / Editar Cliente (acima do drawer) */}
      {modalOpen && (
        <div
          className="modal-backdrop no-print"
          style={{ zIndex: 90 }}
          onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}
        >
          <div className="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="client-modal-title">
            <div className="modal-header">
              <h2 className="modal-title" id="client-modal-title">
                {editingClient ? 'Editar Cliente' : 'Novo Cliente'}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-label="Fechar"
                onClick={() => setModalOpen(false)}
              >
                <Icon name="x" size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveClient} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="cl-name">Nome Completo / Razão Social *</label>
                      <input
                        id="cl-name"
                        className="input"
                        required
                        placeholder="Ex.: Maria Oliveira / Empresa Alfa Ltda."
                        value={form.name}
                        onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="cl-type">Tipo de Pessoa</label>
                      <select
                        id="cl-type"
                        className="select"
                        value={form.type}
                        onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                      >
                        <option value="PF">Pessoa Física (PF)</option>
                        <option value="PJ">Pessoa Jurídica (PJ)</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="cl-doc">{form.type === 'PJ' ? 'CNPJ' : 'CPF'}</label>
                      <input
                        id="cl-doc"
                        className="input font-mono"
                        placeholder={form.type === 'PJ' ? '00.000.000/0001-00' : '000.000.000-00'}
                        value={form.document}
                        onChange={(e) => setForm((f) => ({ ...f, document: e.target.value }))}
                      />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="cl-stage">Estágio no Funil</label>
                      <select
                        id="cl-stage"
                        className="select"
                        value={form.stage}
                        onChange={(e) => setForm((f) => ({ ...f, stage: e.target.value }))}
                      >
                        {CLIENT_STAGES.map((st) => (
                          <option key={st.key} value={st.key}>{st.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="cl-email">E-mail</label>
                      <input
                        id="cl-email"
                        type="email"
                        className="input"
                        placeholder="cliente@exemplo.com"
                        value={form.email}
                        onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                      />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="cl-phone">Telefone / WhatsApp</label>
                      <input
                        id="cl-phone"
                        className="input"
                        placeholder="(11) 99999-9999"
                        value={form.phone}
                        onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="cl-area">Área de Interesse</label>
                      <select
                        id="cl-area"
                        className="select"
                        value={form.area}
                        onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))}
                      >
                        {AREAS.map((area) => (
                          <option key={area} value={area}>{area}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="cl-origin">Origem</label>
                      <input
                        id="cl-origin"
                        list="client-origin-options"
                        className="input"
                        placeholder="Ex.: Indicação, Google, Instagram..."
                        value={form.origin}
                        onChange={(e) => setForm((f) => ({ ...f, origin: e.target.value }))}
                      />
                      <datalist id="client-origin-options">
                        {ORIGINS.map((o) => (
                          <option key={o} value={o} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="cl-notes">Notas &amp; Histórico Comercial</label>
                    <textarea
                      id="cl-notes"
                      className="textarea"
                      placeholder="Observações sobre o caso, honorários combinados, preferências de contato..."
                      value={form.notes}
                      onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Salvando...' : editingClient ? 'Salvar Alterações' : 'Cadastrar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
