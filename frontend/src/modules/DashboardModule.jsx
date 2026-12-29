import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, formatCurrency, formatDate, formatDateTime, getDaysLabel } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const CASE_STAGE_ORDER = [
  { key: 'distribuicao', label: 'Distribuição', color: '#4338ca' },
  { key: 'citacao', label: 'Citação', color: '#4f46e5' },
  { key: 'instrucao', label: 'Instrução', color: '#6366f1' },
  { key: 'sentenca', label: 'Sentença', color: '#64748b' },
  { key: 'recurso', label: 'Recurso', color: '#475569' },
  { key: 'arquivado', label: 'Arquivado', color: '#94a3b8' },
];

const STAGE_BADGE_MAP = {
  distribuicao: { label: 'Distribuição', cls: 'badge-blue' },
  citacao: { label: 'Citação', cls: 'badge-purple' },
  instrucao: { label: 'Instrução', cls: 'badge-indigo' },
  sentenca: { label: 'Sentença', cls: 'badge-amber' },
  recurso: { label: 'Recurso', cls: 'badge-red' },
  arquivado: { label: 'Arquivado', cls: 'badge-green' },
};

const PRIORITY_BADGE_MAP = {
  urgente: { label: 'Urgente', cls: 'badge-red' },
  alta: { label: 'Alta', cls: 'badge-amber' },
  media: { label: 'Média', cls: 'badge-blue' },
  baixa: { label: 'Baixa', cls: 'badge-gray' },
};

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function getDisplayName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Doutor(a)';
  if (/^(dr\.?|dra\.?|prof\.?)$/i.test(parts[0]) && parts[1]) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0];
}

function getFormattedToday() {
  return new Date().toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function computeDaysDiff(deadline) {
  if (typeof deadline?.daysRemaining === 'number' && Number.isFinite(deadline.daysRemaining)) {
    return deadline.daysRemaining;
  }
  if (!deadline?.dueDate || !/^\d{4}-\d{2}-\d{2}/.test(String(deadline.dueDate))) return null;
  const [y, m, d] = String(deadline.dueDate).slice(0, 10).split('-').map(Number);
  const due = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getUrgencyBadge(deadline) {
  if (deadline?.status === 'concluido') {
    return { label: 'Concluído', cls: 'badge-green' };
  }
  const diff = computeDaysDiff(deadline);
  if (diff === null) return { label: 'Sem data', cls: 'badge-gray' };
  if (diff < 0) return { label: `Atrasado (${Math.abs(diff)}d)`, cls: 'badge-red' };
  if (diff === 0) return { label: 'D-0 FATAL', cls: 'badge-red' };
  if (diff <= 2) return { label: `D-${diff}`, cls: 'badge-amber' };
  if (diff <= 5) return { label: `D-${diff}`, cls: 'badge-blue' };
  return { label: `D-${diff}`, cls: 'badge-gray' };
}

function formatActionLabel(action) {
  const map = {
    LOGIN: 'Acesso ao sistema',
    CADASTRO_ESCRITORIO: 'Escritório cadastrado',
    CLIENTE_CRIADO: 'Novo cliente',
    CLIENTE_ATUALIZADO: 'Cliente atualizado',
    CLIENTE_REMOVIDO: 'Cliente removido',
    PROCESSO_CRIADO: 'Novo processo',
    PROCESSO_ATUALIZADO: 'Processo atualizado',
    PROCESSO_REMOVIDO: 'Processo removido',
    ANDAMENTO_REGISTRADO: 'Andamento registrado',
    PRAZO_CRIADO: 'Novo prazo',
    PRAZO_CONCLUIDO: 'Prazo concluído',
    PRAZO_REABERTO: 'Prazo reaberto',
    PRAZO_REMOVIDO: 'Prazo removido',
    DOCCOLLECT_RECEBIDO: 'Documento recebido (DocCollect)',
  };
  return map[action] || String(action || 'Atividade').replace(/_/g, ' ');
}

async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  if (!ok) throw new Error('Falha ao copiar o texto.');
}

export default function DashboardModule() {
  const { user, firm } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [togglingId, setTogglingId] = useState(null);

  // WhatsApp Daily Digest Modal state
  const [digestOpen, setDigestOpen] = useState(false);
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestError, setDigestError] = useState('');
  const [digestData, setDigestData] = useState(null);
  const [digestCopied, setDigestCopied] = useState(false);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await api.getDashboard();
      setData(res || null);
    } catch (err) {
      const msg = err?.message || 'Erro ao carregar indicadores do painel.';
      setError(msg);
      if (silent) toast.error(msg);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!digestOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setDigestOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [digestOpen]);

  const handleOpenDigest = async () => {
    setDigestOpen(true);
    setDigestLoading(true);
    setDigestError('');
    setDigestCopied(false);
    try {
      const res = await api.getDailyDigest();
      setDigestData(res || null);
    } catch (err) {
      setDigestError(err?.message || 'Não foi possível gerar o resumo diário para WhatsApp.');
      setDigestData(null);
    } finally {
      setDigestLoading(false);
    }
  };

  const handleCopyDigest = async () => {
    const text = digestData?.whatsappText || '';
    if (!text) return;
    try {
      await copyToClipboard(text);
      setDigestCopied(true);
      toast.success('Resumo copiado para a área de transferência.');
      setTimeout(() => setDigestCopied(false), 2500);
    } catch {
      toast.error('Não foi possível copiar o resumo.');
    }
  };

  const handleToggleDeadline = async (deadline) => {
    if (!deadline?.id || togglingId) return;
    setTogglingId(deadline.id);
    try {
      await api.toggleDeadline(deadline.id);
      toast.success(
        deadline.status === 'concluido'
          ? `Prazo "${deadline.title}" reaberto.`
          : `Prazo "${deadline.title}" concluído!`
      );
      await loadDashboard(true);
    } catch (err) {
      toast.error(err?.message || 'Não foi possível atualizar o prazo.');
    } finally {
      setTogglingId(null);
    }
  };

  const kpis = data?.kpis || {
    activeCases: 0,
    pendingDeadlines: 0,
    fatalToday: 0,
    totalClients: 0,
    monthRevenue: 0,
    pendingDocs: 0,
    activeAutomations: 0,
  };

  const urgentDeadlines = Array.isArray(data?.urgentDeadlines) ? data.urgentDeadlines : [];
  const recentActivity = Array.isArray(data?.recentActivity) ? data.recentActivity : [];
  const recentCases = Array.isArray(data?.recentCases) ? data.recentCases : [];

  const stageSummary = useMemo(() => {
    const raw = Array.isArray(data?.casesByStage) ? data.casesByStage : [];
    const counts = {};
    for (const item of raw) {
      if (item && item.stage) {
        counts[item.stage] = Number(item.count || 0);
      }
    }
    const items = CASE_STAGE_ORDER.map((st) => ({
      ...st,
      count: counts[st.key] || 0,
    }));
    const knownKeys = new Set(CASE_STAGE_ORDER.map((s) => s.key));
    Object.entries(counts).forEach(([key, count]) => {
      if (!knownKeys.has(key) && count > 0) {
        items.push({ key, label: key, color: '#64748b', count });
      }
    });
    const total = items.reduce((acc, item) => acc + item.count, 0);
    const max = Math.max(1, ...items.map((item) => item.count));
    return { items, total, max };
  }, [data?.casesByStage]);

  const firstName = getDisplayName(user?.name);
  const digestSummary = digestData?.summary || {};
  const overdueCount = Number(digestSummary.overdueCount ?? digestData?.overdueCount ?? 0);
  const dueTodayCount = Number(digestSummary.dueTodayCount ?? digestData?.dueTodayCount ?? 0);
  const dueSoonCount = Number(digestSummary.dueSoonCount ?? digestData?.dueSoonCount ?? 0);
  const waUrl = digestData?.waUrl || '';
  const whatsappText = digestData?.whatsappText || '';

  if (loading) {
    return (
      <div className="loading-state">
        <span className="spinner" />
        <span>Carregando painel executivo...</span>
      </div>
    );
  }

  return (
    <div>
      {/* Header & Atalhos Rápidos */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {getGreeting()}, {firstName}
          </h1>
          <p className="page-subtitle" style={{ textTransform: 'capitalize' }}>
            {getFormattedToday()}
            {firm?.name ? ` · ${firm.name}` : ''}
          </p>
        </div>
        <div className="page-actions" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => navigate('/app/processos?novo=1')}
          >
            + Novo Processo
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => navigate('/app/legal-ai')}
          >
            Legal AI
          </button>
        </div>
      </div>

      {error && (
        <div
          className="card mb-4"
          style={{
            borderColor: 'rgba(239, 68, 68, 0.35)',
            background: 'var(--red-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span className="text-sm text-red" style={{ fontWeight: 600 }}>
            {error}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadDashboard()}>
            Tentar novamente
          </button>
        </div>
      )}

      {/* KPIs At-a-Glance */}
      <div className="kpi-grid">
        <div
          className="kpi-card"
          style={{ cursor: 'pointer' }}
          onClick={() => navigate('/app/processos')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && navigate('/app/processos')}
        >
          <div className="kpi-label">
            <span>Processos Ativos</span>
            <span className="kpi-icon" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
              <Icon name="scales" size={17} />
            </span>
          </div>
          <div className="kpi-value">{kpis.activeCases}</div>
          <div className="kpi-meta">
            <span>{stageSummary.total} no total (incl. arquivados)</span>
          </div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: 'pointer' }}
          onClick={() => navigate('/app/prazos')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && navigate('/app/prazos')}
        >
          <div className="kpi-label">
            <span>Prazos Pendentes</span>
            <span
              className="kpi-icon"
              style={{
                background: kpis.fatalToday > 0 ? 'var(--red-soft)' : 'var(--gold-soft)',
                color: kpis.fatalToday > 0 ? 'var(--red)' : 'var(--gold)',
              }}
            >
              <Icon name="clock" size={17} />
            </span>
          </div>
          <div className="kpi-value">{kpis.pendingDeadlines}</div>
          <div className="kpi-meta">
            {kpis.fatalToday > 0 ? (
              <span className="badge badge-red">
                {kpis.fatalToday} fatal{kpis.fatalToday > 1 ? 'is' : ''} hoje/atrasado{kpis.fatalToday > 1 ? 's' : ''}
              </span>
            ) : (
              <span className="badge badge-green">Nenhum fatal hoje</span>
            )}
          </div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: 'pointer' }}
          onClick={() => navigate('/app/clientes')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && navigate('/app/clientes')}
        >
          <div className="kpi-label">
            <span>Total de Clientes</span>
            <span className="kpi-icon" style={{ background: 'var(--teal-soft)', color: 'var(--teal)' }}>
              <Icon name="users" size={17} />
            </span>
          </div>
          <div className="kpi-value">{kpis.totalClients}</div>
          <div className="kpi-meta">
            <span>{kpis.pendingDocs} doc{kpis.pendingDocs === 1 ? '' : 's'} pendente{kpis.pendingDocs === 1 ? '' : 's'}</span>
            <span>·</span>
            <span>{kpis.activeAutomations} automaç{kpis.activeAutomations === 1 ? 'ão' : 'ões'}</span>
          </div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: kpis.monthRevenue === null ? 'default' : 'pointer' }}
          onClick={() => kpis.monthRevenue !== null && navigate('/app/financeiro')}
          role={kpis.monthRevenue === null ? undefined : 'button'}
          tabIndex={kpis.monthRevenue === null ? undefined : 0}
          onKeyDown={(e) => kpis.monthRevenue !== null && e.key === 'Enter' && navigate('/app/financeiro')}
        >
          <div className="kpi-label">
            <span>Receita do Mês</span>
            <span className="kpi-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>
              <Icon name="wallet" size={17} />
            </span>
          </div>
          <div className="kpi-value">
            {kpis.monthRevenue === null ? 'Restrito' : formatCurrency(kpis.monthRevenue)}
          </div>
          <div className="kpi-meta">
            {kpis.monthRevenue === null ? (
              <span className="badge badge-gray">Perfil estagiário</span>
            ) : (
              <span>Receitas pagas lançadas</span>
            )}
          </div>
        </div>
      </div>

      {/* Linha Principal: Prazos Fatais & Processos por Fase */}
      <div className="grid-2 mb-4">
        <section className="card" style={{ minWidth: 0 }}>
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="card-title">Prazos Fatais &amp; Urgentes (48h)</h2>
              <p className="card-subtitle">Baixa rápida em 1 clique direto do painel</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleOpenDigest}
                title="Gerar resumo diário de prazos para WhatsApp"
              >
                <Icon name="messageSquare" size={14} />
                <span>Resumo WhatsApp</span>
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/app/prazos')}>
                Ver todos
              </button>
            </div>
          </div>
          <div className="card-body">
            {urgentDeadlines.length === 0 ? (
              <div className="empty-state" style={{ padding: '28px 16px' }}>
                <span className="empty-state-icon" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--green)' }}><Icon name="checkCircle" size={32} /></span>
                <strong>Tudo em dia!</strong>
                <p>Nenhum prazo pendente urgente no momento.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {urgentDeadlines.map((dl) => {
                  const badge = getUrgencyBadge(dl);
                  const isBusy = togglingId === dl.id;
                  return (
                    <div
                      key={dl.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                        padding: '12px 14px',
                        borderRadius: 'var(--radius)',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-2)',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                        <div className="flex items-center gap-2 flex-wrap" style={{ marginBottom: 4 }}>
                          <span className={`badge ${badge.cls}`}>{badge.label}</span>
                          <span className="text-xs text-muted">
                            {formatDate(dl.dueDate)} · {getDaysLabel(dl.dueDate)}
                          </span>
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)' }}>
                          {dl.title}
                        </div>
                        <div className="text-xs text-muted truncate" style={{ marginTop: 2 }}>
                          {dl.caseTitle || 'Sem processo vinculado'}
                          {dl.cnjNumber ? ` (${dl.cnjNumber})` : ''}
                          {dl.responsibleName ? ` · ${dl.responsibleName}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-subtle-complete btn-sm"
                        disabled={isBusy}
                        onClick={() => handleToggleDeadline(dl)}
                        title="Dar baixa neste prazo"
                      >
                        {isBusy ? 'Salvando...' : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <Icon name="check" size={14} />
                            Baixar
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="card" style={{ minWidth: 0 }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">Processos por Fase</h2>
              <p className="card-subtitle">Distribuição atual da carteira ({stageSummary.total})</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/app/processos')}>
              Kanban
            </button>
          </div>
          <div className="card-body">
            {stageSummary.total === 0 ? (
              <div className="empty-state" style={{ padding: '28px 16px' }}>
                <strong>Nenhum processo cadastrado</strong>
                <p>Adicione o primeiro processo para acompanhar as fases.</p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => navigate('/app/processos?novo=1')}
                >
                  + Novo Processo
                </button>
              </div>
            ) : (
              <div>
                {stageSummary.items.map((item) => {
                  const pct = stageSummary.total > 0 ? Math.round((item.count / stageSummary.total) * 100) : 0;
                  const widthPct = item.count > 0 ? Math.max(6, Math.round((item.count / stageSummary.max) * 100)) : 0;
                  return (
                    <div className="bar-row" key={item.key}>
                      <div className="bar-label">
                        <span>{item.label}</span>
                        <span>
                          <strong>{item.count}</strong>{' '}
                          <span className="text-muted text-xs">({pct}%)</span>
                        </span>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${widthPct}%`,
                            background: item.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Linha Secundária: Processos Recentes & Atividade Recente */}
      <div className="grid-2">
        <section className="card" style={{ minWidth: 0 }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">Processos Recentes</h2>
              <p className="card-subtitle">Últimas movimentações da carteira</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/app/processos')}>
              Ver carteira
            </button>
          </div>
          <div className="card-body">
            {recentCases.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 16px' }}>
                <strong>Nenhum processo recente</strong>
                <p>Os processos cadastrados aparecerão aqui.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {recentCases.map((item) => {
                  const st = STAGE_BADGE_MAP[item.stage] || { label: item.stage || '—', cls: 'badge-gray' };
                  const pr = PRIORITY_BADGE_MAP[item.priority] || { label: item.priority || '—', cls: 'badge-gray' };
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate('/app/processos')}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '12px 14px',
                        borderRadius: 'var(--radius)',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-2)',
                        color: 'inherit',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <strong style={{ fontSize: '0.9rem', color: 'var(--text)', minWidth: 0, wordBreak: 'break-word' }}>{item.title}</strong>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-muted">
                        <span className="font-mono">{item.cnjNumber || 'Sem CNJ'}</span>
                        <span>{item.clientName || 'Sem cliente'}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                        <span className={`badge ${pr.cls}`}>{pr.label}</span>
                        <span style={{ fontWeight: 600, color: 'var(--text-soft)' }}>
                          {formatCurrency(item.caseValue)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="card" style={{ minWidth: 0 }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">Atividade Recente</h2>
              <p className="card-subtitle">Histórico de ações da equipe</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => loadDashboard(true)}>
              Atualizar
            </button>
          </div>
          <div className="card-body">
            {recentActivity.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 16px' }}>
                <strong>Sem atividades registradas</strong>
                <p>As ações realizadas pela equipe aparecerão nesta linha do tempo.</p>
              </div>
            ) : (
              <div className="timeline">
                {recentActivity.map((act) => (
                  <div className="timeline-item" key={act.id}>
                    <span className="timeline-dot" />
                    <div className="timeline-content">
                      <strong>{formatActionLabel(act.action)}</strong>
                      {act.details ? ` — ${act.details}` : ''}
                    </div>
                    <div className="timeline-meta">
                      {act.userName || 'Sistema'} · {formatDateTime(act.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Modal: Resumo Diário para WhatsApp */}
      {digestOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="digest-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDigestOpen(false);
          }}
        >
          <div className="modal">
            <div className="modal-header">
              <div className="flex items-center gap-2">
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    background: 'var(--green-soft)',
                    color: 'var(--green)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="messageSquare" size={16} />
                </span>
                <div>
                  <h3 className="modal-title" id="digest-modal-title">Resumo para WhatsApp</h3>
                  <p className="text-xs text-muted">
                    {digestData?.firmName || firm?.name || 'Escritório'} · Prazos críticos consolidados
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => setDigestOpen(false)}
                aria-label="Fechar modal"
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            <div className="modal-body">
              {digestLoading ? (
                <div className="loading-state" style={{ padding: '36px 16px' }}>
                  <span className="spinner" />
                  <span>Gerando resumo diário de prazos...</span>
                </div>
              ) : digestError ? (
                <div
                  className="card"
                  style={{
                    background: 'var(--red-soft)',
                    borderColor: 'var(--red-border)',
                    padding: '16px',
                  }}
                >
                  <p className="text-sm text-red" style={{ fontWeight: 600, marginBottom: 10 }}>
                    {digestError}
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleOpenDigest}
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="digest-summary-grid">
                    <div className="digest-stat digest-stat-red">
                      <strong>{overdueCount}</strong>
                      <span>Atrasados</span>
                    </div>
                    <div className="digest-stat digest-stat-amber">
                      <strong>{dueTodayCount}</strong>
                      <span>Vencem hoje</span>
                    </div>
                    <div className="digest-stat digest-stat-indigo">
                      <strong>{dueSoonCount}</strong>
                      <span>Próximas 48h</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs text-muted" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Prévia da mensagem
                      </span>
                      <span className="text-xs text-muted">Pronta para enviar à equipe</span>
                    </div>
                    <pre className="digest-preview">
                      {whatsappText || 'Nenhum prazo crítico encontrado para o resumo de hoje.'}
                    </pre>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDigestOpen(false)}
              >
                Fechar
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCopyDigest}
                disabled={digestLoading || !whatsappText}
              >
                <Icon name={digestCopied ? 'check' : 'copy'} size={14} />
                <span>{digestCopied ? 'Texto copiado' : 'Copiar Texto'}</span>
              </button>
              {waUrl ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm"
                >
                  <Icon name="messageSquare" size={14} />
                  <span>Abrir no WhatsApp</span>
                </a>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" disabled>
                  <Icon name="messageSquare" size={14} />
                  <span>Abrir no WhatsApp</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
