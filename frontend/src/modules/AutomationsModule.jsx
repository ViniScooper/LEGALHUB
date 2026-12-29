import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, formatDateTime } from '../services/api';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const TRIGGER_OPTIONS = [
  { value: 'novo_cliente', label: 'Novo Cliente', icon: 'user' },
  { value: 'novo_processo', label: 'Novo Processo', icon: 'folder' },
  { value: 'prazo_d2', label: 'Prazo D-2 (Alerta)', icon: 'clock' },
  { value: 'doc_recebido', label: 'Documento Recebido', icon: 'paperclip' },
  { value: 'fatura_vencida', label: 'Fatura Vencida', icon: 'creditCard' },
];

const ACTION_OPTIONS = [
  { value: 'criar_link_coleta', label: 'Gerar Checklist & Link DocCollect', icon: 'link' },
  { value: 'enviar_whatsapp', label: 'Enviar Mensagem no WhatsApp', icon: 'messageSquare' },
  { value: 'criar_prazo', label: 'Criar Prazo Preventivo', icon: 'calendar' },
  { value: 'notificar_socio', label: 'Notificar Sócio / Responsável', icon: 'bell' },
  { value: 'gerar_resumo_ai', label: 'Gerar Resumo com Legal AI', icon: 'cpu' },
];

// Suporta tanto chaves PT-BR (novas) quanto chaves EN (seed inicial do backend)
const TRIGGER_META = {
  novo_cliente: { label: 'Novo Cliente', icon: 'user', badge: 'badge-indigo' },
  client_created: { label: 'Novo Cliente', icon: 'user', badge: 'badge-indigo' },
  novo_processo: { label: 'Novo Processo', icon: 'folder', badge: 'badge-blue' },
  prazo_d2: { label: 'Prazo D-2 (Alerta)', icon: 'clock', badge: 'badge-amber' },
  deadline_approaching: { label: 'Prazo D-2 (Alerta)', icon: 'clock', badge: 'badge-amber' },
  doc_recebido: { label: 'Documento Recebido', icon: 'paperclip', badge: 'badge-teal' },
  fatura_vencida: { label: 'Fatura Vencida', icon: 'creditCard', badge: 'badge-red' },
  finance_overdue: { label: 'Fatura Vencida', icon: 'creditCard', badge: 'badge-red' },
  weekly_schedule: { label: 'Agenda Semanal', icon: 'calendar', badge: 'badge-purple' },
  manual: { label: 'Disparo Manual', icon: 'zap', badge: 'badge-gray' },
};

const ACTION_META = {
  criar_link_coleta: { label: 'Gerar Checklist & Link DocCollect', icon: 'link' },
  generate_doc_link: { label: 'Gerar Checklist & Link DocCollect', icon: 'link' },
  enviar_whatsapp: { label: 'Enviar Mensagem no WhatsApp', icon: 'messageSquare' },
  send_reminder: { label: 'Enviar Lembrete / WhatsApp', icon: 'messageSquare' },
  criar_prazo: { label: 'Criar Prazo Preventivo', icon: 'calendar' },
  notificar_socio: { label: 'Notificar Sócio / Responsável', icon: 'bell' },
  send_notification: { label: 'Notificar Equipe / Sócio', icon: 'bell' },
  gerar_resumo_ai: { label: 'Gerar Resumo com Legal AI', icon: 'cpu' },
  email_digest: { label: 'Enviar Resumo por E-mail', icon: 'mail' },
};

const EMPTY_FORM = {
  name: '',
  triggerEvent: 'novo_cliente',
  actionType: 'criar_link_coleta',
  channelNote: '',
  active: true,
};

export default function AutomationsModule() {
  const { toast } = useToast();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [runningId, setRunningId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadAutomations = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAutomations();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || 'Erro ao carregar automações.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAutomations();
  }, [loadAutomations]);

  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const kpis = useMemo(() => {
    const total = items.length;
    const active = items.filter((a) => a.active).length;
    const totalRuns = items.reduce((acc, a) => acc + Number(a.runCount || 0), 0);
    return { total, active, totalRuns };
  }, [items]);

  const handleToggleActive = async (item) => {
    const nextActive = !item.active;
    setTogglingId(item.id);
    try {
      const updated = await api.updateAutomation(item.id, { active: nextActive });
      setItems((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, ...(updated || {}), active: nextActive } : a))
      );
      toast.info(nextActive ? `"${item.name}" ativada.` : `"${item.name}" pausada.`);
    } catch (err) {
      toast.error(err.message || 'Erro ao alterar status da automação.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleRunNow = async (item) => {
    setRunningId(item.id);
    try {
      const res = await api.runAutomation(item.id);
      const updated = res?.automation;
      setItems((prev) =>
        prev.map((a) =>
          a.id === item.id
            ? updated || {
                ...a,
                runCount: Number(a.runCount || 0) + 1,
                lastRunAt: new Date().toISOString(),
              }
            : a
        )
      );
      toast.success(res?.message || `Automação "${item.name}" executada com sucesso!`);
    } catch (err) {
      toast.error(err.message || 'Falha ao executar automação.');
    } finally {
      setRunningId(null);
    }
  };

  const handleDelete = async (item) => {
    const confirmed = window.confirm(`Excluir o fluxo "${item.name}"?`);
    if (!confirmed) return;

    setDeletingId(item.id);
    try {
      await api.deleteAutomation(item.id);
      setItems((prev) => prev.filter((a) => a.id !== item.id));
      toast.success('Automação removida.');
    } catch (err) {
      toast.error(err.message || 'Erro ao excluir automação.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Dê um nome claro para a automação.');
      return;
    }

    setSaving(true);
    try {
      const created = await api.createAutomation({
        name: form.name.trim(),
        triggerEvent: form.triggerEvent,
        actionType: form.actionType,
        active: form.active,
        config: form.channelNote.trim() ? { notes: form.channelNote.trim() } : {},
      });
      setItems((prev) => [created, ...prev]);
      setForm(EMPTY_FORM);
      setModalOpen(false);
      toast.success('Nova automação criada e pronta para disparo!');
    } catch (err) {
      toast.error(err.message || 'Erro ao criar automação.');
    } finally {
      setSaving(false);
    }
  };

  const previewTrigger = TRIGGER_META[form.triggerEvent] || { label: form.triggerEvent, icon: 'zap' };
  const previewAction = ACTION_META[form.actionType] || { label: form.actionType, icon: 'target' };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Automações & Fluxos</h1>
          <p className="page-subtitle">
            Orquestre regras de gatilho → ação para eliminar tarefas repetitivas do escritório.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setModalOpen(true)}
          >
            <Icon name="plus" size={16} />
            <span>Nova Automação</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))' }}>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Total de Fluxos</span>
            <span className="kpi-icon"><Icon name="settings" size={18} /></span>
          </div>
          <div className="kpi-value">{kpis.total}</div>
          <div className="kpi-meta">Regras cadastradas no escritório</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Fluxos Ativos</span>
            <span className="kpi-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}><Icon name="checkCircle" size={18} /></span>
          </div>
          <div className="kpi-value">{kpis.active}</div>
          <div className="kpi-meta">
            {kpis.total > 0 ? `${kpis.total - kpis.active} pausado(s)` : 'Nenhum pausado'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Total de Execuções</span>
            <span className="kpi-icon" style={{ background: 'var(--purple-soft)', color: 'var(--purple)' }}><Icon name="zap" size={18} /></span>
          </div>
          <div className="kpi-value">{kpis.totalRuns}</div>
          <div className="kpi-meta">Disparos acumulados com registro atômico</div>
        </div>
      </div>

      {/* Cards Grid */}
      {loading ? (
        <div className="card loading-state">
          <div className="spinner" />
          <span>Carregando fluxos de automação...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="card empty-state">
          <span className="empty-state-icon" style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon name="cpu" size={20} /></span>
          <strong>Nenhuma automação configurada</strong>
          <p>
            Crie fluxos como &ldquo;Novo Cliente → Gerar Checklist &amp; Link DocCollect&rdquo; para economizar horas toda semana.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm mt-2"
            onClick={() => setModalOpen(true)}
          >
            <Icon name="plus" size={15} />
            <span>Nova Automação</span>
          </button>
        </div>
      ) : (
        <div className="grid-2">
          {items.map((item) => {
            const trigger = TRIGGER_META[item.triggerEvent] || {
              label: item.triggerEvent || 'Evento',
              icon: 'zap',
              badge: 'badge-gray',
            };
            const action = ACTION_META[item.actionType] || {
              label: item.actionType || 'Ação',
              icon: 'target',
            };
            const isRunning = runningId === item.id;

            return (
              <article
                key={item.id}
                className="card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                  minWidth: 0,
                  opacity: item.active ? 1 : 0.78,
                  borderColor: item.active ? 'var(--border-strong)' : 'var(--border)',
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div style={{ minWidth: 0 }}>
                    <div className="flex items-center flex-wrap gap-2 mb-1">
                      <h3
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '1.02rem',
                          fontWeight: 700,
                          color: 'var(--text)',
                        }}
                      >
                        {item.name}
                      </h3>
                    </div>
                    <span className={`badge ${item.active ? 'badge-green' : 'badge-gray'}`}>
                      {item.active ? 'Ativo' : 'Pausado'}
                    </span>
                  </div>

                  <label className="switch" title={item.active ? 'Pausar fluxo' : 'Ativar fluxo'}>
                    <input
                      type="checkbox"
                      checked={Boolean(item.active)}
                      disabled={togglingId === item.id}
                      onChange={() => handleToggleActive(item)}
                      aria-label={`Alternar status da automação ${item.name}`}
                    />
                    <span className="switch-slider" />
                  </label>
                </div>

                {/* Trigger -> Action Flow Visual */}
                <div
                  className="auto-flow-grid"
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--radius)',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
                      Gatilho
                    </div>
                    <div
                      className="flex items-center gap-2 mt-1"
                      style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text)' }}
                    >
                      <Icon name={trigger.icon} size={16} style={{ color: 'var(--primary)' }} />
                      <span className="truncate">{trigger.label}</span>
                    </div>
                  </div>

                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: item.active ? 'var(--primary-soft)' : 'var(--surface-2)',
                      border: `1px solid ${item.active ? 'var(--primary-border)' : 'var(--border)'}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: item.active ? 'var(--primary)' : 'var(--muted)',
                      justifySelf: 'center',
                    }}
                    aria-hidden="true"
                  >
                    <Icon name="arrowRight" size={15} />
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
                      Ação
                    </div>
                    <div
                      className="flex items-center gap-2 mt-1"
                      style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text)' }}
                    >
                      <Icon name={action.icon} size={16} style={{ color: 'var(--primary)' }} />
                      <span className="truncate">{action.label}</span>
                    </div>
                  </div>
                </div>

                {item.config?.notes && (
                  <p className="text-xs text-muted">{item.config.notes}</p>
                )}

                <div className="flex items-center justify-between flex-wrap gap-2 text-xs text-muted">
                  <span>
                    Execuções: <strong className="text-soft">{Number(item.runCount || 0)}</strong>
                  </span>
                  <span>
                    Última execução:{' '}
                    <strong className="text-soft">
                      {item.lastRunAt ? formatDateTime(item.lastRunAt) : 'Nunca executado'}
                    </strong>
                  </span>
                </div>

                <div
                  className="flex items-center justify-between flex-wrap gap-2"
                  style={{
                    marginTop: 'auto',
                    paddingTop: 12,
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleRunNow(item)}
                    disabled={isRunning}
                  >
                    {isRunning ? (
                      <>
                        <span className="spinner spinner-sm" />
                        Executando...
                      </>
                    ) : (
                      (<><Icon name="zap" size={15} /><span>Executar Agora</span></>)
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDelete(item)}
                    disabled={deletingId === item.id}
                  >
                    {deletingId === item.id ? 'Excluindo...' : 'Excluir'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Create Automation */}
      {modalOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="auto-modal-title">
            <div className="modal-header">
              <h2 className="modal-title" id="auto-modal-title">
                Nova Automação
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar modal"
              >
                <Icon name="x" size={18} />
              </button>
            </div>

            <form onSubmit={handleCreate}>
              <div className="modal-body form-grid">
                <div className="field">
                  <label className="label" htmlFor="auto-name">Nome da automação *</label>
                  <input
                    id="auto-name"
                    className="input"
                    required
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Ex.: Boas-vindas + Link DocCollect"
                  />
                </div>

                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="auto-trigger">Quando acontecer (Gatilho)</label>
                    <select
                      id="auto-trigger"
                      className="select"
                      value={form.triggerEvent}
                      onChange={(e) => setForm((f) => ({ ...f, triggerEvent: e.target.value }))}
                    >
                      {TRIGGER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="auto-action">Executar (Ação)</label>
                    <select
                      id="auto-action"
                      className="select"
                      value={form.actionType}
                      onChange={(e) => setForm((f) => ({ ...f, actionType: e.target.value }))}
                    >
                      {ACTION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Live Rule Preview */}
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--radius)',
                    background: 'var(--primary-soft)',
                    border: '1px solid var(--primary-border)',
                    fontSize: '0.84rem',
                    color: 'var(--text)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <strong>Prévia do fluxo:</strong>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Icon name={previewTrigger.icon} size={15} />
                    <span>{previewTrigger.label}</span>
                  </span>
                  <Icon name="arrowRight" size={15} style={{ color: 'var(--primary)' }} />
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Icon name={previewAction.icon} size={15} />
                    <span>{previewAction.label}</span>
                  </span>
                </div>

                <div className="field">
                  <label className="label" htmlFor="auto-notes">Observações / Parâmetros (opcional)</label>
                  <textarea
                    id="auto-notes"
                    className="textarea"
                    rows={2}
                    value={form.channelNote}
                    onChange={(e) => setForm((f) => ({ ...f, channelNote: e.target.value }))}
                    placeholder="Ex.: Enviar apenas para prazos fatais e notificar sócios."
                  />
                </div>

                <label
                  className="flex items-center gap-2"
                  style={{ cursor: 'pointer', fontSize: '0.86rem', color: 'var(--text-soft)' }}
                >
                  <span className="switch">
                    <input
                      type="checkbox"
                      checked={form.active}
                      onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
                    />
                    <span className="switch-slider" />
                  </span>
                  <span>Iniciar fluxo imediatamente como <strong>Ativo</strong></span>
                </label>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? (
                    <>
                      <span className="spinner spinner-sm" />
                      Criando...
                    </>
                  ) : (
                    'Criar Automação'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
