import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, formatCurrency, formatDate } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const PIX_STORAGE_KEY = 'legalhub_pix_key';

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

const INSTALLMENT_OPTIONS = Array.from({ length: 24 }, (_, idx) => idx + 1);

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeWhatsAppPhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    return `55${digits}`;
  }
  if (digits.length >= 12 && digits.length <= 13 && digits.startsWith('55')) {
    return digits;
  }
  return '';
}

function readStoredPixKey() {
  try {
    return localStorage.getItem(PIX_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

const EMPTY_FORM = {
  title: '',
  txType: 'receita',
  category: 'honorarios',
  amount: '',
  dueDate: todayIso(),
  status: 'pendente',
  installments: 1,
  clientId: '',
  caseId: '',
  notes: '',
};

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

  // Chave Pix (localStorage)
  const [pixKey, setPixKey] = useState(readStoredPixKey);
  const [pixPanelOpen, setPixPanelOpen] = useState(false);
  const [pixDraft, setPixDraft] = useState(readStoredPixKey);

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

  const clientsById = useMemo(() => {
    const map = new Map();
    for (const c of clients) {
      if (c?.id) map.set(c.id, c);
    }
    return map;
  }, [clients]);

  const installmentPreview = useMemo(() => {
    const count = Math.max(1, Math.min(24, Number(form.installments) || 1));
    const total = Number(String(form.amount).replace(',', '.'));
    if (!Number.isFinite(total) || total <= 0) {
      return null;
    }
    const each = total / count;
    return `${count}× de ${formatCurrency(each)} (total ${formatCurrency(total)})`;
  }, [form.amount, form.installments]);

  const handleSavePixKey = (e) => {
    e.preventDefault();
    const cleaned = pixDraft.trim();
    try {
      if (cleaned) {
        localStorage.setItem(PIX_STORAGE_KEY, cleaned);
      } else {
        localStorage.removeItem(PIX_STORAGE_KEY);
      }
      setPixKey(cleaned);
      setPixPanelOpen(false);
      toast.success(cleaned ? 'Chave Pix salva neste navegador.' : 'Chave Pix removida.');
    } catch {
      toast.error('Não foi possível salvar a Chave Pix localmente.');
    }
  };

  const handleChargeWhatsApp = (item) => {
    const clientObj = item.clientId ? clientsById.get(item.clientId) : null;
    const phone = normalizeWhatsAppPhone(clientObj?.phone || clientObj?.whatsapp);
    const clientName = item.clientName || clientObj?.name || '';
    const greeting = clientName ? `Olá, ${clientName}!` : 'Olá!';
    const dueLabel = formatDate(item.dueDate);
    const amountLabel = formatCurrency(item.amount);
    const statusHint =
      item.status === 'atrasado'
        ? `Identificamos que o pagamento referente a "${item.title}" venceu em ${dueLabel}.`
        : `Lembramos gentilmente do vencimento em ${dueLabel} referente a "${item.title}".`;

    const pixLine = pixKey
      ? `\n\nPara facilitar, segue nossa chave Pix para pagamento:\n${pixKey}`
      : '';

    const message = `${greeting} ${statusHint}\nValor: ${amountLabel}${pixLine}\n\nQualquer dúvida, estamos à disposição. Caso já tenha efetuado o pagamento, por favor desconsidere esta mensagem.`;
    const waBase = phone ? `https://wa.me/${phone}` : 'https://wa.me/';
    window.open(`${waBase}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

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
      installments: 1,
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

    const installments = Math.max(1, Math.min(24, Number(form.installments) || 1));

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
        const res = await api.createFinance({ ...payload, installments });
        if (res?.createdCount > 1) {
          toast.success(`${res.createdCount} parcelas criadas com sucesso!`);
        } else {
          toast.success('Lançamento criado.');
        }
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
            <Icon name="lock" size={34} />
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
        <div className="page-actions" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setPixDraft(pixKey);
              setPixPanelOpen((open) => !open);
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            title={pixKey ? `Chave Pix atual: ${pixKey}` : 'Configurar Chave Pix para cobranças no WhatsApp'}
          >
            <Icon name="wallet" size={15} />
            <span>{pixKey ? 'Chave Pix (OK)' : 'Chave Pix'}</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Icon name="plus" size={16} />
            Novo Lançamento
          </button>
        </div>
      </div>

      {/* Painel discreto de configuração da Chave Pix */}
      {pixPanelOpen && (
        <div className="card mb-4" style={{ padding: 14 }}>
          <form
            onSubmit={handleSavePixKey}
            className="flex items-center gap-2 flex-wrap"
            style={{ width: '100%' }}
          >
            <div className="flex items-center gap-2" style={{ flex: '1 1 240px', minWidth: 0 }}>
              <Icon name="wallet" size={16} className="text-muted" />
              <input
                type="text"
                className="input"
                placeholder="Informe CPF, CNPJ, e-mail, telefone ou chave aleatória Pix..."
                value={pixDraft}
                onChange={(e) => setPixDraft(e.target.value)}
                aria-label="Chave Pix para cobranças"
                style={{ minWidth: 0 }}
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button type="submit" className="btn btn-primary btn-sm">
                Salvar Pix
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPixPanelOpen(false)}
              >
                Fechar
              </button>
            </div>
          </form>
          <p className="text-xs text-muted" style={{ marginTop: 8, marginBottom: 0 }}>
            Salva apenas neste navegador para incluir automaticamente nas mensagens de cobrança via WhatsApp.
          </p>
        </div>
      )}

      {/* 5 KPIs de Caixa */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: 14,
          marginBottom: 20,
        }}
      >
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Recebido</span>
            <span className="kpi-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}><Icon name="trending" size={18} /></span>
          </div>
          <div className="kpi-value text-green">{formatCurrency(summary.received)}</div>
          <div className="kpi-meta">Receitas pagas</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>A Receber</span>
            <span className="kpi-icon" style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}><Icon name="hourglass" size={18} /></span>
          </div>
          <div className="kpi-value text-amber">{formatCurrency(summary.pending)}</div>
          <div className="kpi-meta">Receitas pendentes</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Em Atraso</span>
            <span className="kpi-icon" style={{ background: 'var(--red-soft)', color: 'var(--red)' }}><Icon name="alertTriangle" size={18} /></span>
          </div>
          <div className="kpi-value text-red">{formatCurrency(summary.overdue)}</div>
          <div className="kpi-meta">Receitas vencidas</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Despesas</span>
            <span className="kpi-icon" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}><Icon name="creditCard" size={18} /></span>
          </div>
          <div className="kpi-value">{formatCurrency(summary.expenses)}</div>
          <div className="kpi-meta">Total de saídas lançadas</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Saldo Líquido</span>
            <span className="kpi-icon"><Icon name="wallet" size={18} /></span>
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
            <div className="search-box" style={{ flex: '1 1 200px', minWidth: 0, maxWidth: '100%' }}>
              <span className="search-box-icon"><Icon name="search" size={15} /></span>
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
              style={{ flex: '1 1 140px', width: 'auto', minWidth: 0, maxWidth: '100%' }}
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
              style={{ flex: '1 1 140px', width: 'auto', minWidth: 0, maxWidth: '100%' }}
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
            <span className="empty-state-icon"><Icon name="creditCard" size={36} /></span>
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
                  const canCharge =
                    !isExpense && (item.status === 'pendente' || item.status === 'atrasado');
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
                          {canCharge && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleChargeWhatsApp(item)}
                              title={
                                pixKey
                                  ? 'Enviar cobrança com Chave Pix no WhatsApp'
                                  : 'Enviar cobrança no WhatsApp'
                              }
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                borderColor: 'color-mix(in srgb, var(--green) 42%, var(--border))',
                                color: 'var(--green)',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <Icon name="messageSquare" size={14} />
                              Cobrar WhatsApp
                            </button>
                          )}
                          {item.status !== 'pago' && (
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              disabled={isBusy}
                              onClick={() => handleMarkPaid(item)}
                              title="Baixa rápida: marcar como pago"
                            >
                              <Icon name="check" size={15} />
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
                            <Icon name="edit" size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-icon btn-sm"
                            disabled={isBusy}
                            onClick={() => handleDelete(item)}
                            title="Excluir lançamento"
                            aria-label={`Excluir ${item.title}`}
                          >
                            <Icon name="trash" size={15} />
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
                <Icon name="x" size={16} />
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
                    <label className="label" htmlFor="fin-amount">
                      {!editingItem && Number(form.installments) > 1 ? 'Valor Total (R$)' : 'Valor (R$)'}
                    </label>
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
                    <label className="label" htmlFor="fin-due">
                      {!editingItem && Number(form.installments) > 1 ? '1º Vencimento' : 'Vencimento'}
                    </label>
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

                {!editingItem && (
                  <div className="field">
                    <label className="label" htmlFor="fin-installments">Parcelamento</label>
                    <select
                      id="fin-installments"
                      className="select"
                      value={form.installments}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          installments: Math.max(1, Math.min(24, Number(e.target.value) || 1)),
                        }))
                      }
                    >
                      {INSTALLMENT_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {n === 1 ? '1x (à vista / parcela única)' : `${n}x (mensal)`}
                        </option>
                      ))}
                    </select>
                    {installmentPreview && (
                      <div
                        className="text-xs"
                        style={{
                          marginTop: 6,
                          padding: '6px 10px',
                          borderRadius: 8,
                          background: 'var(--primary-soft)',
                          border: '1px solid var(--primary-border)',
                          color: 'var(--text-soft)',
                          fontWeight: 600,
                        }}
                      >
                        {installmentPreview}
                      </div>
                    )}
                  </div>
                )}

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
                  {saving
                    ? 'Salvando...'
                    : editingItem
                    ? 'Salvar Alterações'
                    : Number(form.installments) > 1
                    ? `Gerar ${form.installments} Parcelas`
                    : 'Criar Lançamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
