import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, formatCurrency, formatDate } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const CATEGORY_OPTIONS = [
  { value: 'honorarios', label: 'Honorários Contratuais' },
  { value: 'exito', label: 'Honorários de Êxito' },
  { value: 'custas', label: 'Custas Processuais' },
  { value: 'operacional', label: 'Operacional' },
  { value: 'outros', label: 'Outros' },
];

const CATEGORY_LABELS = {
  honorarios: 'Honorários',
  exito: 'Êxito',
  custas: 'Custas',
  operacional: 'Operacional',
  outros: 'Outros',
};

const STATUS_LABELS = {
  pago: 'Pago',
  pendente: 'Pendente',
  atrasado: 'Em atraso',
};

const STATUS_BADGES = {
  pago: 'badge-green',
  pendente: 'badge-amber',
  atrasado: 'badge-red',
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

const EMPTY_FORM = {
  title: '',
  txType: 'receita',
  category: 'honorarios',
  amount: '',
  dueDate: todayIso(),
  status: 'pendente',
  clientId: '',
  caseId: '',
  notes: '',
};

function IconPlus() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function IconSearch() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function IconLock() {
  return (
    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function IconCheck() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function IconEdit() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

export default function FinanceModule() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [restricted, setRestricted] = useState(user?.role === 'estagiario');
  const [restrictedMessage, setRestrictedMessage] = useState('');
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    received: 0,
    pending: 0,
    overdue: 0,
    expenses: 0,
    balance: 0,
  });
  const [clients, setClients] = useState([]);
  const [cases, setCases] = useState([]);

  // Filtros
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('todos');
  const [statusFilter, setStatusFilter] = useState('todos');

  // Modal Criar/Editar
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const loadFinance = useCallback(async () => {
    if (user?.role === 'estagiario') {
      setRestricted(true);
      setRestrictedMessage('O módulo financeiro é visível apenas para Sócios e Advogados autorizados.');
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [finRes, clientsRes, casesRes] = await Promise.all([
        api.getFinance(),
        api.getClients().catch(() => []),
        api.getCases().catch(() => []),
      ]);

      if (finRes?.restricted) {
        setRestricted(true);
        setRestrictedMessage(
          finRes.message || 'O módulo financeiro é visível apenas para Sócios e Advogados autorizados.'
        );
        setItems([]);
      } else {
        setRestricted(false);
        setItems(Array.isArray(finRes?.items) ? finRes.items : []);
        setSummary(
          finRes?.summary || {
            received: 0,
            pending: 0,
            overdue: 0,
            expenses: 0,
            balance: 0,
          }
        );
      }
      setClients(Array.isArray(clientsRes) ? clientsRes : []);
      setCases(Array.isArray(casesRes) ? casesRes : []);
    } catch (err) {
      if (err?.status === 403) {
        setRestricted(true);
        setRestrictedMessage(
          err.message || 'O módulo financeiro é visível apenas para Sócios e Advogados autorizados.'
        );
      } else {
        toast.error(err.message || 'Erro ao carregar dados financeiros.');
      }
    } finally {
      setLoading(false);
    }
  }, [user?.role, toast]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  // Suporta ?novo=1
  useEffect(() => {
    if (searchParams.get('novo') === '1') {
      if (!restricted && user?.role !== 'estagiario') {
        setEditingItem(null);
        setForm({ ...EMPTY_FORM, dueDate: todayIso() });
        setModalOpen(true);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('novo');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, restricted, user?.role]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'todos' && item.txType !== typeFilter) return false;
      if (statusFilter !== 'todos' && item.status !== statusFilter) return false;
      if (!q) return true;
      return [item.title, item.clientName, item.caseTitle, item.category, item.notes]
        .filter(Boolean)
        .some((f) => String(f).toLowerCase().includes(q));
    });
  }, [items, search, typeFilter, statusFilter]);

  const filteredTotal = useMemo(() => {
    return filteredItems.reduce((acc, item) => {
      const amount = Number(item.amount) || 0;
      return item.txType === 'despesa' ? acc - amount : acc + amount;
    }, 0);
  }, [filteredItems]);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm({ ...EMPTY_FORM, dueDate: todayIso() });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setForm({
      title: item.title || '',
      txType: item.txType || 'receita',
      category: item.category || 'honorarios',
      amount: item.amount !== undefined && item.amount !== null ? String(item.amount) : '',
      dueDate: item.dueDate ? String(item.dueDate).slice(0, 10) : todayIso(),
      status: item.status || 'pendente',
      clientId: item.clientId || '',
      caseId: item.caseId || '',
      notes: item.notes || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numericAmount = Number(String(form.amount).replace(',', '.'));
    if (!form.title.trim() || !Number.isFinite(numericAmount) || numericAmount < 0) {
      toast.error('Informe título e valor válido.');
      return;
    }

    const payload = {
      title: form.title.trim(),
      txType: form.txType,
      category: form.category,
      amount: Number(numericAmount.toFixed(2)),
      dueDate: form.dueDate || todayIso(),
      status: form.status,
      clientId: form.clientId || null,
      caseId: form.caseId || null,
      notes: form.notes.trim(),
    };

    setSaving(true);
    try {
      if (editingItem) {
        await api.updateFinance(editingItem.id, payload);
        toast.success('Lançamento atualizado.');
      } else {
        await api.createFinance(payload);
        toast.success('Lançamento criado.');
      }
      setModalOpen(false);
      setEditingItem(null);
      await loadFinance();
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar lançamento.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (item) => {
    setBusyId(item.id);
    try {
      await api.updateFinance(item.id, { status: 'pago' });
      toast.success(`"${item.title}" marcado como pago.`);
      await loadFinance();
    } catch (err) {
      toast.error(err.message || 'Erro ao dar baixa no lançamento.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item) => {
    const confirmed = window.confirm(`Excluir permanentemente o lançamento "${item.title}"?`);
    if (!confirmed) return;

    setBusyId(item.id);
    try {
      await api.deleteFinance(item.id);
      toast.success('Lançamento excluído.');
      await loadFinance();
    } catch (err) {
      toast.error(err.message || 'Erro ao excluir lançamento.');
    } finally {
      setBusyId(null);
    }
  };

  // Tela elegante de Acesso Restrito (RBAC)
  if (!loading && restricted) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Financeiro & Honorários</h1>
            <p className="page-subtitle">Controle de receitas, despesas, faturas e fluxo de caixa.</p>
          </div>
        </div>

        <div
          className="card"
          style={{
            maxWidth: 640,
            margin: '32px auto',
            padding: '44px 32px',
            textAlign: 'center',
            borderColor: 'rgba(245, 158, 11, 0.35)',
          }}
        >
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 20,
              margin: '0 auto 18px',
              background: 'var(--gold-soft)',
              color: 'var(--gold)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid rgba(245, 158, 11, 0.3)',
            }}
          >
            <IconLock />
          </div>
          <span className="badge badge-amber mb-3">Acesso Restrito · RBAC</span>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text)', marginBottom: 10 }}>
            Área protegida por permissão de perfil
          </h2>
          <p className="text-soft" style={{ fontSize: '0.94rem', maxWidth: 460, margin: '0 auto 16px' }}>
            {restrictedMessage || 'O módulo financeiro é visível apenas para Sócios e Advogados autorizados.'}
          </p>
          <p className="text-xs text-muted">
            Seu perfil atual é <strong>{user?.role || 'estagiario'}</strong>. Caso precise consultar honorários
            ou lançar custas, solicite autorização a um sócio do escritório em <strong>Equipe & RBAC</strong>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Financeiro & Honorários</h1>
          <p className="page-subtitle">
            Fluxo de caixa, honorários contratuais, êxito e reembolso de custas processuais.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <IconPlus />
            Novo Lançamento
          </button>
        </div>
      </div>

      {/* 5 KPIs de Caixa */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
          gap: 14,
          marginBottom: 20,
        }}
      >
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Recebido</span>
            <span className="kpi-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>↓</span>
          </div>
          <div className="kpi-value text-green">{formatCurrency(summary.received)}</div>
          <div className="kpi-meta">Receitas pagas</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>A Receber</span>
            <span className="kpi-icon" style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}>⏳</span>
          </div>
          <div className="kpi-value text-amber">{formatCurrency(summary.pending)}</div>
          <div className="kpi-meta">Receitas pendentes</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Em Atraso</span>
            <span className="kpi-icon" style={{ background: 'var(--red-soft)', color: 'var(--red)' }}>!</span>
          </div>
          <div className="kpi-value text-red">{formatCurrency(summary.overdue)}</div>
          <div className="kpi-meta">Receitas vencidas</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Despesas</span>
            <span className="kpi-icon" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}>↑</span>
          </div>
          <div className="kpi-value">{formatCurrency(summary.expenses)}</div>
          <div className="kpi-meta">Total de saídas lançadas</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Saldo Líquido</span>
            <span className="kpi-icon">💰</span>
          </div>
          <div className={`kpi-value ${Number(summary.balance) >= 0 ? 'text-green' : 'text-red'}`}>
            {formatCurrency(summary.balance)}
          </div>
          <div className="kpi-meta">Recebido − despesas pagas</div>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="toolbar-left">
            <div className="search-box">
              <span className="search-box-icon"><IconSearch /></span>
              <input
                type="search"
                className="input"
                placeholder="Buscar lançamento, cliente ou processo..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Buscar lançamentos financeiros"
              />
            </div>

            <select
              className="select"
              style={{ width: 'auto', minWidth: 145 }}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filtrar por tipo"
            >
              <option value="todos">Todos os tipos</option>
              <option value="receita">Receitas</option>
              <option value="despesa">Despesas</option>
            </select>

            <select
              className="select"
              style={{ width: 'auto', minWidth: 150 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar por status"
            >
              <option value="todos">Todos os status</option>
              <option value="pago">Pago</option>
              <option value="pendente">Pendente</option>
              <option value="atrasado">Em atraso</option>
            </select>
          </div>
          <div className="toolbar-right">
            <span className="text-xs text-muted">
              {filteredItems.length} {filteredItems.length === 1 ? 'lançamento' : 'lançamentos'} · Líquido filtrado:{' '}
              <strong style={{ color: 'var(--text)' }}>{formatCurrency(filteredTotal)}</strong>
            </span>
          </div>
        </div>

        {loading ? (
          <div className="loading-state">
            <span className="spinner" />
            <span>Carregando lançamentos financeiros...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon">💳</span>
            <strong>Nenhum lançamento encontrado</strong>
            <p>Ajuste os filtros ou registre uma nova receita de honorários ou despesa operacional.</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
              Criar lançamento
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Descrição</th>
                  <th>Tipo</th>
                  <th>Categoria</th>
                  <th>Cliente / Processo</th>
                  <th>Vencimento</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Valor</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const isExpense = item.txType === 'despesa';
                  const isBusy = busyId === item.id;
                  return (
                    <tr key={item.id}>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{item.title}</strong>
                          {item.notes && (
                            <span className="text-xs text-muted truncate" style={{ maxWidth: 240 }}>
                              {item.notes}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${isExpense ? 'badge-red' : 'badge-green'}`}>
                          {isExpense ? 'Despesa' : 'Receita'}
                        </span>
                      </td>
                      <td className="text-sm">{CATEGORY_LABELS[item.category] || item.category}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span className="text-sm">{item.clientName || '—'}</span>
                          {item.caseTitle && (
                            <span className="text-xs text-muted truncate" style={{ maxWidth: 200 }}>
                              {item.caseTitle}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="text-sm">{formatDate(item.dueDate)}</td>
                      <td>
                        <span className={`badge ${STATUS_BADGES[item.status] || 'badge-gray'}`}>
                          {STATUS_LABELS[item.status] || item.status}
                        </span>
                      </td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          color: isExpense ? 'var(--red)' : 'var(--green)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isExpense ? '− ' : '+ '}
                        {formatCurrency(item.amount)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="table-actions" style={{ justifyContent: 'flex-end' }}>
                          {item.status !== 'pago' && (
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              disabled={isBusy}
                              onClick={() => handleMarkPaid(item)}
                              title="Baixa rápida: marcar como pago"
                            >
                              <IconCheck />
                              Marcar Pago
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            disabled={isBusy}
                            onClick={() => openEditModal(item)}
                            title="Editar lançamento"
                            aria-label={`Editar ${item.title}`}
                          >
                            <IconEdit />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-icon btn-sm"
                            disabled={isBusy}
                            onClick={() => handleDelete(item)}
                            title="Excluir lançamento"
                            aria-label={`Excluir ${item.title}`}
                          >
                            <IconTrash />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL NOVO / EDITAR LANÇAMENTO */}
      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="fin-modal-title">
          <div className="modal">
            <div className="modal-header">
              <h3 className="modal-title" id="fin-modal-title">
                {editingItem ? 'Editar Lançamento Financeiro' : 'Novo Lançamento Financeiro'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="modal-body form-grid">
                <div className="field">
                  <label className="label" htmlFor="fin-title">Descrição / Título</label>
                  <input
                    id="fin-title"
                    type="text"
                    className="input"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Ex: Honorários Mensais — Empresa XYZ"
                    required
                  />
                </div>

                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="fin-type">Tipo</label>
                    <select
                      id="fin-type"
                      className="select"
                      value={form.txType}
                      onChange={(e) => {
                        const nextType = e.target.value;
                        setForm((p) => ({
                          ...p,
                          txType: nextType,
                          category: nextType === 'despesa' && (p.category === 'honorarios' || p.category === 'exito')
                            ? 'operacional'
                            : nextType === 'receita' && p.category === 'operacional'
                              ? 'honorarios'
                              : p.category,
                        }));
                      }}
                    >
                      <option value="receita">Receita (+)</option>
                      <option value="despesa">Despesa (−)</option>
                    </select>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="fin-category">Categoria</label>
                    <select
                      id="fin-category"
                      className="select"
                      value={form.category}
                      onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-row-3">
                  <div className="field">
                    <label className="label" htmlFor="fin-amount">Valor (R$)</label>
                    <input
                      id="fin-amount"
                      type="number"
                      step="0.01"
                      min="0"
                      className="input"
                      value={form.amount}
                      onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                      placeholder="0,00"
                      required
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="fin-due">Vencimento</label>
                    <input
                      id="fin-due"
                      type="date"
                      className="input"
                      value={form.dueDate}
                      onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="fin-status">Status</label>
                    <select
                      id="fin-status"
                      className="select"
                      value={form.status}
                      onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                    >
                      <option value="pendente">Pendente</option>
                      <option value="pago">Pago</option>
                      <option value="atrasado">Em atraso</option>
                    </select>
                  </div>
                </div>

                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="fin-client">Cliente (opcional)</label>
                    <select
                      id="fin-client"
                      className="select"
                      value={form.clientId}
                      onChange={(e) => setForm((p) => ({ ...p, clientId: e.target.value }))}
                    >
                      <option value="">Nenhum</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="fin-case">Processo (opcional)</label>
                    <select
                      id="fin-case"
                      className="select"
                      value={form.caseId}
                      onChange={(e) => setForm((p) => ({ ...p, caseId: e.target.value }))}
                    >
                      <option value="">Nenhum</option>
                      {cases.map((c) => (
                        <option key={c.id} value={c.id}>{c.title}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label className="label" htmlFor="fin-notes">Observações / comprovante</label>
                  <textarea
                    id="fin-notes"
                    className="textarea"
                    style={{ minHeight: 74 }}
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Ex: PIX confirmado, parcela 2/6, guia GRU..."
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setModalOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Salvando...' : editingItem ? 'Salvar Alterações' : 'Criar Lançamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
