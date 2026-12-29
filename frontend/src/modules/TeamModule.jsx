import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, request, ROLE_LABELS } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const AVATAR_COLORS = [
  '#4f46e5',
  '#2d5016',
  '#0f766e',
  '#1d4ed8',
  '#7c3aed',
  '#b45309',
  '#be123c',
  '#334155',
];

const RBAC_MATRIX = [
  { module: 'Dashboard Executivo', socio: 'full', advogado: 'full', estagiario: 'partial' },
  { module: 'Processos (CNJ)', socio: 'full', advogado: 'full', estagiario: 'full' },
  { module: 'Clientes & CRM', socio: 'full', advogado: 'full', estagiario: 'full' },
  { module: 'Prazos & Audiências', socio: 'full', advogado: 'full', estagiario: 'full' },
  { module: 'Documentos & GED', socio: 'full', advogado: 'full', estagiario: 'full' },
  { module: 'Financeiro & Honorários', socio: 'full', advogado: 'full', estagiario: 'none' },
  { module: 'Cálculos Jurídicos', socio: 'full', advogado: 'full', estagiario: 'full' },
  { module: 'Equipe & RBAC', socio: 'full', advogado: 'read', estagiario: 'read' },
  { module: 'LegalHub IA', socio: 'full', advogado: 'full', estagiario: 'full' },
  { module: 'Jurisprudência', socio: 'full', advogado: 'full', estagiario: 'full' },
  { module: 'Automações', socio: 'full', advogado: 'full', estagiario: 'read' },
  { module: 'Analytics & SLA', socio: 'full', advogado: 'full', estagiario: 'partial' },
];

const ACCESS_BADGES = {
  full: { label: 'Completo', cls: 'badge-green' },
  partial: { label: 'Parcial (sem financeiro)', cls: 'badge-amber' },
  read: { label: 'Visualização', cls: 'badge-blue' },
  none: { label: 'Restrito', cls: 'badge-red' },
};

const ROLE_BADGE_CLASS = {
  socio: 'badge-indigo',
  admin: 'badge-indigo',
  advogado: 'badge-blue',
  estagiario: 'badge-teal',
};

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function IconPlus() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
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

const EMPTY_CREATE_FORM = {
  name: '',
  email: '',
  password: '',
  role: 'advogado',
  oab: '',
  avatarColor: AVATAR_COLORS[0],
};

export default function TeamModule() {
  const { user } = useAuth();
  const { toast } = useToast();

  const isPartner = user?.role === 'socio' || user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState([]);
  const [togglingId, setTogglingId] = useState(null);

  // Modal Adicionar
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE_FORM);
  const [creating, setCreating] = useState(false);

  // Modal Editar
  const [editingMember, setEditingMember] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', role: 'advogado', oab: '', avatarColor: AVATAR_COLORS[0] });
  const [savingEdit, setSavingEdit] = useState(false);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getTeam();
      setMembers(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || 'Erro ao carregar equipe.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const stats = useMemo(() => {
    const total = members.length;
    const active = members.filter((m) => m.active !== false).length;
    const distributedCases = members.reduce((sum, m) => sum + Number(m.casesCount || 0), 0);
    const pendingDeadlines = members.reduce((sum, m) => sum + Number(m.pendingDeadlinesCount || 0), 0);
    return { total, active, distributedCases, pendingDeadlines };
  }, [members]);

  // Backend expõe PATCH /api/team/:id (enquanto api.updateTeamMember usa PUT em services/api.js).
  // Usamos request() com método PATCH diretamente para garantir compatibilidade real com o backend.
  const patchTeamMember = async (id, payload) => {
    return request(`/api/team/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    });
  };

  const handleToggleActive = async (member) => {
    if (!isPartner) return;
    if (member.id === user?.id) {
      toast.info('Você não pode desativar sua própria conta de sócio.');
      return;
    }

    const nextActive = !member.active;
    setTogglingId(member.id);
    try {
      const updated = await patchTeamMember(member.id, { active: nextActive });
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, ...updated, active: updated?.active ?? nextActive } : m))
      );
      toast.success(`${member.name} foi ${nextActive ? 'ativado(a)' : 'desativado(a)'}.`);
    } catch (err) {
      toast.error(err.message || 'Erro ao alterar status do colaborador.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!createForm.name.trim() || !createForm.email.trim()) {
      toast.error('Nome e e-mail são obrigatórios.');
      return;
    }
    if (createForm.password.length < 6) {
      toast.error('A senha temporária deve ter pelo menos 6 caracteres.');
      return;
    }

    setCreating(true);
    try {
      const created = await api.createTeamMember({
        name: createForm.name.trim(),
        email: createForm.email.trim().toLowerCase(),
        password: createForm.password,
        role: createForm.role,
        oab: createForm.oab.trim() || null,
        avatarColor: createForm.avatarColor,
      });
      setMembers((prev) => [...prev, created]);
      setCreateOpen(false);
      setCreateForm(EMPTY_CREATE_FORM);
      toast.success(`Colaborador "${created.name}" adicionado à equipe.`);
    } catch (err) {
      toast.error(err.message || 'Erro ao adicionar colaborador.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (member) => {
    setEditingMember(member);
    setEditForm({
      name: member.name || '',
      role: member.role || 'advogado',
      oab: member.oab || '',
      avatarColor: member.avatarColor || AVATAR_COLORS[0],
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingMember || !editForm.name.trim()) return;

    setSavingEdit(true);
    try {
      const updated = await patchTeamMember(editingMember.id, {
        name: editForm.name.trim(),
        role: editForm.role,
        oab: editForm.oab.trim() || null,
        avatarColor: editForm.avatarColor,
      });
      setMembers((prev) =>
        prev.map((m) => (m.id === editingMember.id ? { ...m, ...updated } : m))
      );
      setEditingMember(null);
      toast.success('Dados do colaborador atualizados.');
    } catch (err) {
      toast.error(err.message || 'Erro ao atualizar colaborador.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Equipe &amp; Permissões RBAC</h1>
          <p className="page-subtitle">
            Gestão de colaboradores, distribuição de carga processual e matriz de controle de acesso.
          </p>
        </div>
        {isPartner && (
          <div className="page-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setCreateForm(EMPTY_CREATE_FORM);
                setCreateOpen(true);
              }}
            >
              <IconPlus />
              Adicionar Colaborador
            </button>
          </div>
        )}
      </div>

      {/* KPIs */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Total de Colaboradores</span>
            <span className="kpi-icon">👥</span>
          </div>
          <div className="kpi-value">{stats.total}</div>
          <div className="kpi-meta">Membros cadastrados no escritório</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Ativos</span>
            <span className="kpi-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>✓</span>
          </div>
          <div className="kpi-value text-green">{stats.active}</div>
          <div className="kpi-meta">{stats.total - stats.active} inativo(s)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Processos Distribuídos</span>
            <span className="kpi-icon">⚖️</span>
          </div>
          <div className="kpi-value">{stats.distributedCases}</div>
          <div className="kpi-meta">Processos ativos sob responsabilidade</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Prazos Pendentes</span>
            <span className="kpi-icon" style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}>⏰</span>
          </div>
          <div className="kpi-value text-amber">{stats.pendingDeadlines}</div>
          <div className="kpi-meta">Distribuídos entre a equipe</div>
        </div>
      </div>

      {/* Cards de Colaboradores */}
      <div className="card mb-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Colaboradores do Escritório</h2>
            <p className="card-subtitle">
              {isPartner
                ? 'Como Sócio, você pode adicionar membros, editar cargos e ativar/desativar acessos.'
                : 'Visualização da equipe e carga atual de processos e prazos.'}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="loading-state">
            <span className="spinner" />
            <span>Carregando colaboradores...</span>
          </div>
        ) : members.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon">👥</span>
            <strong>Nenhum colaborador encontrado</strong>
            <p>Adicione advogados e estagiários para distribuir processos e prazos.</p>
          </div>
        ) : (
          <div className="grid-3">
            {members.map((member) => {
              const isSelf = member.id === user?.id;
              return (
                <div
                  key={member.id}
                  className="card"
                  style={{
                    background: 'var(--surface-2)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                    opacity: member.active === false ? 0.68 : 1,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3" style={{ minWidth: 0 }}>
                      <div
                        className="avatar"
                        style={{
                          width: 44,
                          height: 44,
                          fontSize: '0.9rem',
                          background: member.avatarColor || '#4f46e5',
                          color: '#ffffff',
                        }}
                      >
                        {getInitials(member.name)}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <strong
                          className="truncate"
                          style={{ display: 'block', color: 'var(--text)', fontSize: '0.95rem' }}
                        >
                          {member.name}
                          {isSelf ? ' (você)' : ''}
                        </strong>
                        <span className="text-xs text-muted truncate" style={{ display: 'block' }}>
                          {member.email}
                        </span>
                      </div>
                    </div>

                    {isPartner && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        onClick={() => openEditModal(member)}
                        title="Editar colaborador"
                        aria-label={`Editar ${member.name}`}
                      >
                        <IconEdit />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`badge ${ROLE_BADGE_CLASS[member.role] || 'badge-gray'}`}>
                      {ROLE_LABELS[member.role] || member.role}
                    </span>
                    <span className={`badge ${member.active !== false ? 'badge-green' : 'badge-red'}`}>
                      {member.active !== false ? 'Ativo' : 'Inativo'}
                    </span>
                    {member.oab && <span className="badge badge-gray">{member.oab}</span>}
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div className="text-xs text-muted">Processos</div>
                      <strong style={{ fontSize: '1.15rem', color: 'var(--text)' }}>
                        {Number(member.casesCount || 0)}
                      </strong>
                    </div>
                    <div>
                      <div className="text-xs text-muted">Prazos pendentes</div>
                      <strong
                        style={{
                          fontSize: '1.15rem',
                          color: Number(member.pendingDeadlinesCount || 0) > 0 ? 'var(--gold)' : 'var(--text)',
                        }}
                      >
                        {Number(member.pendingDeadlinesCount || 0)}
                      </strong>
                    </div>
                  </div>

                  {isPartner && (
                    <div
                      className="flex items-center justify-between gap-2"
                      style={{ paddingTop: 4, marginTop: 'auto', borderTop: '1px solid var(--border)' }}
                    >
                      <span className="text-xs text-muted">
                        {isSelf ? 'Conta atual' : 'Acesso ao sistema'}
                      </span>
                      <label className="switch" title={isSelf ? 'Não é possível desativar a própria conta' : 'Ativar / desativar colaborador'}>
                        <input
                          type="checkbox"
                          checked={member.active !== false}
                          disabled={isSelf || togglingId === member.id}
                          onChange={() => handleToggleActive(member)}
                          aria-label={`Ativar acesso de ${member.name}`}
                        />
                        <span className="switch-slider" />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Matriz Visual de Permissões RBAC */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Matriz de Permissões (RBAC)</h2>
            <p className="card-subtitle">
              Visão comparativa de acesso entre Sócio, Advogado(a) e Estagiário(a) nos 12 módulos do LEGALHUB.
            </p>
          </div>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Módulo</th>
                <th style={{ textAlign: 'center' }}>Sócio</th>
                <th style={{ textAlign: 'center' }}>Advogado(a)</th>
                <th style={{ textAlign: 'center' }}>Estagiário(a)</th>
              </tr>
            </thead>
            <tbody>
              {RBAC_MATRIX.map((row) => (
                <tr key={row.module}>
                  <td>
                    <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{row.module}</strong>
                  </td>
                  {['socio', 'advogado', 'estagiario'].map((roleKey) => {
                    const spec = ACCESS_BADGES[row[roleKey]];
                    return (
                      <td key={roleKey} style={{ textAlign: 'center' }}>
                        <span className={`badge ${spec.cls}`}>{spec.label}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL ADICIONAR COLABORADOR */}
      {createOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="team-create-title">
          <div className="modal">
            <div className="modal-header">
              <h3 className="modal-title" id="team-create-title">Adicionar Colaborador</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => setCreateOpen(false)}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleCreateSubmit}>
              <div className="modal-body form-grid">
                <div className="field">
                  <label className="label" htmlFor="tm-name">Nome completo</label>
                  <input
                    id="tm-name"
                    type="text"
                    className="input"
                    value={createForm.name}
                    onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Ex: Dra. Mariana Costa"
                    required
                  />
                </div>

                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="tm-email">E-mail corporativo</label>
                    <input
                      id="tm-email"
                      type="email"
                      className="input"
                      value={createForm.email}
                      onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="mariana@escritorio.adv.br"
                      required
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="tm-pass">Senha temporária</label>
                    <input
                      id="tm-pass"
                      type="password"
                      className="input"
                      minLength={6}
                      value={createForm.password}
                      onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                      placeholder="Mínimo 6 caracteres"
                      required
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="tm-role">Cargo / Perfil RBAC</label>
                    <select
                      id="tm-role"
                      className="select"
                      value={createForm.role}
                      onChange={(e) => setCreateForm((p) => ({ ...p, role: e.target.value }))}
                    >
                      <option value="advogado">Advogado(a)</option>
                      <option value="estagiario">Estagiário(a)</option>
                      <option value="socio">Sócio</option>
                    </select>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="tm-oab">OAB (opcional)</label>
                    <input
                      id="tm-oab"
                      type="text"
                      className="input"
                      value={createForm.oab}
                      onChange={(e) => setCreateForm((p) => ({ ...p, oab: e.target.value }))}
                      placeholder="Ex: OAB/SP 123.456"
                    />
                  </div>
                </div>

                <div className="field">
                  <span className="label">Cor do Avatar</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {AVATAR_COLORS.map((color) => {
                      const active = createForm.avatarColor === color;
                      return (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setCreateForm((p) => ({ ...p, avatarColor: color }))}
                          aria-label={`Selecionar cor ${color}`}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: '50%',
                            background: color,
                            border: active ? '3px solid var(--text)' : '2px solid transparent',
                            cursor: 'pointer',
                          }}
                        />
                      );
                    })}
                    <div
                      className="avatar"
                      style={{
                        marginLeft: 'auto',
                        background: createForm.avatarColor,
                        color: '#ffffff',
                      }}
                    >
                      {getInitials(createForm.name || 'LH')}
                    </div>
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setCreateOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? 'Adicionando...' : 'Adicionar Colaborador'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR COLABORADOR */}
      {editingMember && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="team-edit-title">
          <div className="modal">
            <div className="modal-header">
              <h3 className="modal-title" id="team-edit-title">Editar Colaborador</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => setEditingMember(null)}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleEditSubmit}>
              <div className="modal-body form-grid">
                <div className="field">
                  <label className="label" htmlFor="tm-edit-name">Nome completo</label>
                  <input
                    id="tm-edit-name"
                    type="text"
                    className="input"
                    value={editForm.name}
                    onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="tm-edit-role">Cargo / Perfil RBAC</label>
                    <select
                      id="tm-edit-role"
                      className="select"
                      value={editForm.role}
                      disabled={editingMember.id === user?.id}
                      onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value }))}
                    >
                      <option value="advogado">Advogado(a)</option>
                      <option value="estagiario">Estagiário(a)</option>
                      <option value="socio">Sócio</option>
                    </select>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="tm-edit-oab">OAB (opcional)</label>
                    <input
                      id="tm-edit-oab"
                      type="text"
                      className="input"
                      value={editForm.oab}
                      onChange={(e) => setEditForm((p) => ({ ...p, oab: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="field">
                  <span className="label">Cor do Avatar</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {AVATAR_COLORS.map((color) => {
                      const active = editForm.avatarColor === color;
                      return (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setEditForm((p) => ({ ...p, avatarColor: color }))}
                          aria-label={`Selecionar cor ${color}`}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: '50%',
                            background: color,
                            border: active ? '3px solid var(--text)' : '2px solid transparent',
                            cursor: 'pointer',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setEditingMember(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingEdit}>
                  {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
