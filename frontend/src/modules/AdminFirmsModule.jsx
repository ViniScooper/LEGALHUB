import { useCallback, useEffect, useState } from 'react';
import { api, formatDateTime } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const PLANS = ['Start', 'Pro', 'Enterprise'];

const STATUS_BADGE = {
  pending: { label: 'Pendente', cls: 'badge-amber' },
  approved: { label: 'Aprovada', cls: 'badge-green' },
  rejected: { label: 'Recusada', cls: 'badge-red' },
};

const EMPTY_FIRM_FORM = {
  firmName: '',
  cnpj: '',
  plan: 'Pro',
  name: '',
  oab: '',
  email: '',
  password: '',
};

export default function AdminFirmsModule() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState('requests');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState([]);
  const [firms, setFirms] = useState([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
  const [busyId, setBusyId] = useState(null);

  // Plan override per pending request
  const [planChoices, setPlanChoices] = useState({});

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectNotes, setRejectNotes] = useState('');

  // Create firm modal
  const [createOpen, setCreateOpen] = useState(false);
  const [firmForm, setFirmForm] = useState(EMPTY_FIRM_FORM);
  const [creating, setCreating] = useState(false);

  const loadData = useCallback(async () => {
    if (!user?.isPlatformAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.getAdminRequests(
        statusFilter === 'all' ? undefined : { status: statusFilter }
      );
      const reqList = Array.isArray(res?.requests) ? res.requests : [];
      setRequests(reqList);
      setFirms(Array.isArray(res?.firms) ? res.firms : []);
      setCounts(res?.counts || { pending: 0, approved: 0, rejected: 0, total: reqList.length });
    } catch (err) {
      toast.error(err.message || 'Erro ao carregar aprovações e escritórios.');
    } finally {
      setLoading(false);
    }
  }, [user?.isPlatformAdmin, statusFilter, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!user?.isPlatformAdmin) {
    return (
      <div className="card empty-state" style={{ padding: '56px 24px' }}>
        <span className="empty-state-icon" style={{ color: 'var(--red)' }}>
          <Icon name="lock" size={38} />
        </span>
        <strong style={{ fontSize: '1.15rem' }}>Acesso Restrito — Administrador da Plataforma</strong>
        <p>
          Apenas o administrador geral do LEGALHUB pode aprovar solicitações de cadastro e criar ou
          gerenciar escritórios na plataforma.
        </p>
      </div>
    );
  }

  const handleApprove = async (item) => {
    const plan = planChoices[item.id] || item.plan || 'Pro';
    setBusyId(item.id);
    try {
      await api.approveAdminRequest(item.id, { plan });
      toast.success(`Escritório "${item.firmName}" aprovado no plano ${plan}!`);
      window.dispatchEvent(new Event('legalhub:admin-updated'));
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Não foi possível aprovar a solicitação.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await api.rejectAdminRequest(rejectTarget.id, { reviewNotes: rejectNotes.trim() });
      toast.info(`Solicitação de "${rejectTarget.firmName}" recusada.`);
      setRejectTarget(null);
      setRejectNotes('');
      window.dispatchEvent(new Event('legalhub:admin-updated'));
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Não foi possível recusar a solicitação.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateFirm = async (e) => {
    e.preventDefault();
    if (firmForm.password.length < 6) {
      toast.error('A senha inicial deve ter ao menos 6 caracteres.');
      return;
    }
    setCreating(true);
    try {
      await api.createAdminFirm({
        firmName: firmForm.firmName.trim(),
        cnpj: firmForm.cnpj.trim(),
        plan: firmForm.plan,
        name: firmForm.name.trim(),
        oab: firmForm.oab.trim(),
        email: firmForm.email.trim(),
        password: firmForm.password,
      });
      toast.success(`Escritório "${firmForm.firmName.trim()}" criado e ativado!`);
      setCreateOpen(false);
      setFirmForm(EMPTY_FIRM_FORM);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Erro ao criar escritório.');
    } finally {
      setCreating(false);
    }
  };

  const handleChangeFirmPlan = async (firm, nextPlan) => {
    if (firm.plan === nextPlan) return;
    setBusyId(firm.id);
    try {
      await api.updateAdminFirm(firm.id, { plan: nextPlan });
      setFirms((prev) => prev.map((f) => (f.id === firm.id ? { ...f, plan: nextPlan } : f)));
      toast.success(`Plano de "${firm.name}" atualizado para ${nextPlan}.`);
    } catch (err) {
      toast.error(err.message || 'Erro ao atualizar plano.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Aprovações &amp; Escritórios</h1>
          <p className="page-subtitle">
            Aprove ou recuse solicitações de acesso e crie novos escritórios diretamente.
          </p>
        </div>
        <div className="page-actions" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setCreateOpen(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon name="plus" size={16} /> Criar Escritório
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div
        className="kpi-grid"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))' }}
      >
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Solicitações Pendentes</span>
            <span className="kpi-icon" style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}>
              <Icon name="clock" size={17} />
            </span>
          </div>
          <div className="kpi-value">{counts.pending}</div>
          <div className="kpi-meta">Aguardando sua revisão</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Escritórios Ativos</span>
            <span className="kpi-icon" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
              <Icon name="building" size={17} />
            </span>
          </div>
          <div className="kpi-value">{firms.length}</div>
          <div className="kpi-meta">Ambientes isolados no Oracle ATP</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Aprovadas</span>
            <span className="kpi-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>
              <Icon name="checkCircle" size={17} />
            </span>
          </div>
          <div className="kpi-value">{counts.approved}</div>
          <div className="kpi-meta">Liberadas para login</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Recusadas</span>
            <span className="kpi-icon" style={{ background: 'var(--red-soft)', color: 'var(--red)' }}>
              <Icon name="x" size={17} />
            </span>
          </div>
          <div className="kpi-value">{counts.rejected}</div>
          <div className="kpi-meta">Histórico mantido</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'requests'}
          className={`tab ${activeTab === 'requests' ? 'active' : ''}`}
          onClick={() => setActiveTab('requests')}
        >
          Solicitações de Cadastro ({counts.pending})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'firms'}
          className={`tab ${activeTab === 'firms' ? 'active' : ''}`}
          onClick={() => setActiveTab('firms')}
        >
          Escritórios Ativos ({firms.length})
        </button>
      </div>

      {activeTab === 'requests' ? (
        <div className="card" style={{ minWidth: 0 }}>
          <div className="toolbar">
            <div className="toolbar-left" style={{ flexWrap: 'wrap' }}>
              {[
                { key: 'pending', label: `Pendentes (${counts.pending})` },
                { key: 'approved', label: `Aprovadas (${counts.approved})` },
                { key: 'rejected', label: `Recusadas (${counts.rejected})` },
                { key: 'all', label: `Todas (${counts.total})` },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className={`btn btn-sm ${statusFilter === opt.key ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setStatusFilter(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="loading-state">
              <span className="spinner" />
              <span>Carregando solicitações...</span>
            </div>
          ) : requests.length === 0 ? (
            <div className="empty-state">
              <span className="empty-state-icon" style={{ color: 'var(--green)' }}>
                <Icon name="checkCircle" size={32} />
              </span>
              <strong>Nenhuma solicitação neste filtro</strong>
              <p>Quando um novo escritório solicitar acesso pela tela de login, aparecerá aqui.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {requests.map((item) => {
                const badge = STATUS_BADGE[item.status] || STATUS_BADGE.pending;
                const isPending = item.status === 'pending';
                const chosenPlan = planChoices[item.id] || item.plan || 'Pro';

                return (
                  <article
                    key={item.id}
                    style={{
                      padding: 16,
                      borderRadius: 'var(--radius)',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-elevated)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                      minWidth: 0,
                    }}
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                        <div className="flex items-center gap-2 flex-wrap">
                          <strong style={{ fontSize: '1rem', color: 'var(--text)' }}>
                            {item.firmName}
                          </strong>
                          <span className={`badge ${badge.cls}`}>{badge.label}</span>
                          <span className="badge badge-indigo">Plano {item.plan}</span>
                        </div>
                        <div
                          className="text-sm text-muted flex flex-wrap gap-3"
                          style={{ marginTop: 6, overflowWrap: 'anywhere' }}
                        >
                          <span>{item.name}</span>
                          <span>{item.email}</span>
                          {item.oab && <span>{item.oab}</span>}
                          {item.cnpj && <span>CNPJ: {item.cnpj}</span>}
                          {item.phone && <span>WhatsApp: {item.phone}</span>}
                        </div>
                        <div className="text-xs text-muted" style={{ marginTop: 6 }}>
                          Solicitado em {formatDateTime(item.createdAt)}
                          {item.reviewedAt && ` • Revisado em ${formatDateTime(item.reviewedAt)}`}
                          {item.reviewNotes && ` • Obs: ${item.reviewNotes}`}
                        </div>
                      </div>

                      {isPending && (
                        <div className="flex items-center gap-2 flex-wrap">
                          <select
                            className="select"
                            style={{ width: 'auto', minWidth: 120, padding: '7px 10px' }}
                            value={chosenPlan}
                            onChange={(e) =>
                              setPlanChoices((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            aria-label="Plano para aprovação"
                          >
                            {PLANS.map((p) => (
                              <option key={p} value={p}>
                                Plano {p}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            disabled={busyId === item.id}
                            onClick={() => handleApprove(item)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                          >
                            <Icon name="check" size={14} />
                            {busyId === item.id ? 'Aprovando...' : 'Aprovar'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={busyId === item.id}
                            onClick={() => {
                              setRejectTarget(item);
                              setRejectNotes('');
                            }}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                          >
                            <Icon name="x" size={14} /> Recusar
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="card" style={{ minWidth: 0 }}>
          {loading ? (
            <div className="loading-state">
              <span className="spinner" />
              <span>Carregando escritórios...</span>
            </div>
          ) : firms.length === 0 ? (
            <div className="empty-state">
              <span className="empty-state-icon">
                <Icon name="building" size={32} />
              </span>
              <strong>Nenhum escritório cadastrado</strong>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Escritório</th>
                    <th>CNPJ</th>
                    <th>Usuários</th>
                    <th>Processos</th>
                    <th>Plano</th>
                    <th>Criado em</th>
                  </tr>
                </thead>
                <tbody>
                  {firms.map((f) => (
                    <tr key={f.id}>
                      <td>
                        <strong style={{ color: 'var(--text)' }}>{f.name}</strong>
                      </td>
                      <td className="text-muted">{f.cnpj || '—'}</td>
                      <td>{f.usersCount ?? 0}</td>
                      <td>{f.casesCount ?? 0}</td>
                      <td>
                        <select
                          className="select"
                          style={{ width: 'auto', minWidth: 115, padding: '5px 8px', fontSize: '0.82rem' }}
                          value={f.plan || 'Pro'}
                          disabled={busyId === f.id}
                          onChange={(e) => handleChangeFirmPlan(f, e.target.value)}
                        >
                          {PLANS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="text-muted">{formatDateTime(f.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div
          className="modal-backdrop"
          onClick={() => setRejectTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Recusar solicitação</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => setRejectTarget(null)}
                aria-label="Fechar"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
            <form onSubmit={handleConfirmReject}>
              <div className="modal-body form-grid">
                <p className="text-sm text-muted">
                  Você está recusando o acesso de{' '}
                  <strong style={{ color: 'var(--text)' }}>{rejectTarget.firmName}</strong> (
                  {rejectTarget.email}).
                </p>
                <div className="field">
                  <label className="label" htmlFor="reject-notes">
                    Motivo / observação (opcional)
                  </label>
                  <textarea
                    id="reject-notes"
                    className="textarea"
                    placeholder="Ex: Dados de OAB não confirmados ou cadastro duplicado."
                    value={rejectNotes}
                    onChange={(e) => setRejectNotes(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setRejectTarget(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-danger" disabled={busyId === rejectTarget.id}>
                  {busyId === rejectTarget.id ? 'Recusando...' : 'Confirmar Recusa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Firm Directly Modal */}
      {createOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setCreateOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Criar Novo Escritório</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => setCreateOpen(false)}
                aria-label="Fechar"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateFirm}>
              <div className="modal-body form-grid">
                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="admin-firm-name">
                      Nome do escritório
                    </label>
                    <input
                      id="admin-firm-name"
                      type="text"
                      className="input"
                      required
                      placeholder="Ex: Mendes & Costa Advocacia"
                      value={firmForm.firmName}
                      onChange={(e) => setFirmForm((p) => ({ ...p, firmName: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="admin-firm-cnpj">
                      CNPJ (opcional)
                    </label>
                    <input
                      id="admin-firm-cnpj"
                      type="text"
                      className="input"
                      placeholder="00.000.000/0001-00"
                      value={firmForm.cnpj}
                      onChange={(e) => setFirmForm((p) => ({ ...p, cnpj: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="admin-firm-owner">
                      Nome do sócio titular
                    </label>
                    <input
                      id="admin-firm-owner"
                      type="text"
                      className="input"
                      required
                      placeholder="Dr(a). Nome Completo"
                      value={firmForm.name}
                      onChange={(e) => setFirmForm((p) => ({ ...p, name: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="admin-firm-oab">
                      OAB (opcional)
                    </label>
                    <input
                      id="admin-firm-oab"
                      type="text"
                      className="input"
                      placeholder="OAB/PE 00.000"
                      value={firmForm.oab}
                      onChange={(e) => setFirmForm((p) => ({ ...p, oab: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="admin-firm-email">
                      E-mail de acesso
                    </label>
                    <input
                      id="admin-firm-email"
                      type="email"
                      className="input"
                      required
                      placeholder="socio@escritorio.com.br"
                      value={firmForm.email}
                      onChange={(e) => setFirmForm((p) => ({ ...p, email: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="admin-firm-password">
                      Senha inicial
                    </label>
                    <input
                      id="admin-firm-password"
                      type="password"
                      className="input"
                      required
                      minLength={6}
                      placeholder="Mínimo 6 caracteres"
                      value={firmForm.password}
                      onChange={(e) => setFirmForm((p) => ({ ...p, password: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="field">
                  <label className="label" htmlFor="admin-firm-plan">
                    Plano inicial
                  </label>
                  <select
                    id="admin-firm-plan"
                    className="select"
                    value={firmForm.plan}
                    onChange={(e) => setFirmForm((p) => ({ ...p, plan: e.target.value }))}
                  >
                    {PLANS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? 'Criando...' : 'Criar e Ativar Escritório'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
