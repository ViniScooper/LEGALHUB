import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, formatCurrency, STAGE_LABELS } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const AREA_COLORS = [
  'linear-gradient(90deg, #4338ca, #4f46e5)',
  'linear-gradient(90deg, #4f46e5, #6366f1)',
  'linear-gradient(90deg, #475569, #64748b)',
  'linear-gradient(90deg, #64748b, #94a3b8)',
  'linear-gradient(90deg, #3730a3, #4338ca)',
  'linear-gradient(90deg, #334155, #475569)',
];

const FUNNEL_COLORS = ['#64748b', '#4f46e5', '#4338ca', '#059669'];

const CASE_STAGE_FALLBACK = {
  distribuicao: 'Distribuição',
  citacao: 'Citação',
  instrucao: 'Instrução',
  sentenca: 'Sentença',
  recurso: 'Em recurso',
  arquivado: 'Arquivado',
};

const ROLE_TEXT = {
  socio: 'Sócio',
  admin: 'Sócio',
  advogado: 'Advogado(a)',
  estagiario: 'Estagiário(a)',
};

function labelStage(stage) {
  return STAGE_LABELS[stage] || CASE_STAGE_FALLBACK[stage] || stage || 'Outros';
}

function SlaDonutChart({ sla }) {
  const total = Number(sla?.total || 0);
  const completed = Number(sla?.completed || 0);
  const overdue = Number(sla?.overdue || 0);
  const pendingTotal = Math.max(0, Number(sla?.pending ?? total - completed));
  const pendingOnTime = Math.max(0, pendingTotal - overdue);
  const onTimeRate = Number(sla?.onTimeRate ?? 100);

  const radius = 58;
  const strokeWidth = 16;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { key: 'completed', label: 'No prazo / Concluídos', value: completed, color: '#10b981' },
    { key: 'pending', label: 'Em andamento (no prazo)', value: pendingOnTime, color: '#f59e0b' },
    { key: 'overdue', label: 'Atrasados', value: overdue, color: '#ef4444' },
  ];

  let accumulatedOffset = 0;

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 24,
      }}
    >
      <div style={{ position: 'relative', width: 156, maxWidth: '100%', height: 156, flexShrink: 0 }}>
        <svg viewBox="0 0 156 156" width="156" height="156" style={{ maxWidth: '100%', height: 'auto' }} role="img" aria-label={`SLA de prazos: ${onTimeRate}% no prazo`}>
          <circle
            cx="78"
            cy="78"
            r={radius}
            fill="none"
            stroke="var(--surface-2)"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.value <= 0) return null;
              const dashLength = (seg.value / total) * circumference;
              const dashOffset = -accumulatedOffset;
              accumulatedOffset += dashLength;
              return (
                <circle
                  key={seg.key}
                  cx="78"
                  cy="78"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dashLength} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  transform="rotate(-90 78 78)"
                  style={{ transition: 'stroke-dasharray 0.4s ease' }}
                />
              );
            })}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <strong
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1.65rem',
              fontWeight: 800,
              color: 'var(--text)',
              lineHeight: 1.1,
            }}
          >
            {onTimeRate}%
          </strong>
          <span className="text-xs text-muted">no prazo</span>
        </div>
      </div>

      <div style={{ flex: '1 1 180px', minWidth: 0, width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div key={seg.key} className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2" style={{ minWidth: 0 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: seg.color,
                    flexShrink: 0,
                  }}
                />
                <span className="text-sm text-soft truncate">{seg.label}</span>
              </div>
              <span className="text-sm" style={{ color: 'var(--text)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                {seg.value} <span className="text-xs text-muted">({pct}%)</span>
              </span>
            </div>
          );
        })}
        <div
          className="text-xs text-muted flex items-center justify-between"
          style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 2 }}
        >
          <span>Total monitorado</span>
          <strong className="text-soft">{total} prazo(s)</strong>
        </div>
      </div>
    </div>
  );
}

export default function AnalyticsModule() {
  const { user, firm } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAnalytics();
      setData(res || null);
    } catch (err) {
      toast.error(err.message || 'Erro ao carregar indicadores executivos.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const metrics = useMemo(() => {
    const summary = data?.summary || {};
    const revenueByArea = Array.isArray(data?.revenueByArea) ? data.revenueByArea : [];
    const crmFunnel = Array.isArray(data?.crmFunnel) ? data.crmFunnel : [];
    const deadlineSla = data?.deadlineSla || { total: 0, completed: 0, pending: 0, overdue: 0, onTimeRate: 100 };
    const teamWorkload = Array.isArray(data?.teamWorkload) ? data.teamWorkload : [];
    const casesByStage = Array.isArray(data?.casesByStage) ? data.casesByStage : [];

    const activeClients = crmFunnel.find((f) => f.stage === 'ativo')?.count || 0;
    const totalClients = Number(summary.totalClients || crmFunnel.reduce((acc, f) => acc + Number(f.count || 0), 0));
    const crmConversion = totalClients > 0 ? Math.round((activeClients / totalClients) * 100) : 0;

    const maxRevenue = Math.max(1, ...revenueByArea.map((r) => Number(r.amount || 0)));
    const maxFunnel = Math.max(1, ...crmFunnel.map((f) => Number(f.count || 0)));
    const maxWorkload = Math.max(
      1,
      ...teamWorkload.map((m) => Math.max(Number(m.activeCases || 0), Number(m.pendingDeadlines || 0)))
    );
    const totalCasesInStages = casesByStage.reduce((acc, s) => acc + Number(s.count || 0), 0);

    return {
      summary,
      revenueByArea: [...revenueByArea].sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0)),
      crmFunnel,
      deadlineSla,
      teamWorkload,
      casesByStage: [...casesByStage].sort((a, b) => Number(b.count || 0) - Number(a.count || 0)),
      activeClients,
      totalClients,
      crmConversion,
      maxRevenue,
      maxFunnel,
      maxWorkload,
      totalCasesInStages,
      revenueRestricted: summary.totalRevenue === null || user?.role === 'estagiario',
    };
  }, [data, user?.role]);

  if (loading) {
    return (
      <div className="card loading-state">
        <div className="spinner" />
        <span>Calculando indicadores executivos...</span>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics & BI Jurídico</h1>
          <p className="page-subtitle">
            Visão executiva consolidada de {firm?.name || 'seu escritório'}: carteira, receita, SLA de prazos e carga da equipe.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm no-print"
            onClick={() => window.print()}
          >
            <Icon name="printer" size={15} />
            <span>Imprimir Relatório</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm no-print"
            onClick={fetchAnalytics}
          >
            Atualizar
          </button>
        </div>
      </div>

      {/* Executive KPIs */}
      <div className="grid-3 mb-4">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Total de Processos</span>
            <span className="kpi-icon"><Icon name="scales" size={18} /></span>
          </div>
          <div className="kpi-value">{Number(metrics.summary.totalCases || 0)}</div>
          <div className="kpi-meta">
            <span className="badge badge-indigo">
              {Number(metrics.summary.activeCases || 0)} ativo(s)
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Valor sob Gestão</span>
            <span className="kpi-icon" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}><Icon name="briefcase" size={18} /></span>
          </div>
          <div className="kpi-value">{formatCurrency(metrics.summary.totalCaseValue || 0)}</div>
          <div className="kpi-meta">Soma do valor da causa da carteira</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Taxa de SLA de Prazos</span>
            <span className="kpi-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}><Icon name="checkCircle" size={18} /></span>
          </div>
          <div className="kpi-value">{Number(metrics.summary.slaRate ?? metrics.deadlineSla.onTimeRate)}%</div>
          <div className="kpi-meta">
            {metrics.deadlineSla.overdue > 0 ? (
              <span className="badge badge-red">{metrics.deadlineSla.overdue} atrasado(s)</span>
            ) : (
              <span className="badge badge-green">Zero atrasos</span>
            )}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Receita Total (Paga)</span>
            <span className="kpi-icon" style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}><Icon name="wallet" size={18} /></span>
          </div>
          <div className="kpi-value">
            {metrics.revenueRestricted ? 'Restrito' : formatCurrency(metrics.summary.totalRevenue || 0)}
          </div>
          <div className="kpi-meta">
            {metrics.revenueRestricted
              ? 'Visível apenas para sócios e advogados'
              : 'Honorários recebidos no período'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Clientes Ativos</span>
            <span className="kpi-icon" style={{ background: 'var(--teal-soft)', color: 'var(--teal)' }}><Icon name="users" size={18} /></span>
          </div>
          <div className="kpi-value">{metrics.activeClients}</div>
          <div className="kpi-meta">de {metrics.totalClients} contato(s) no CRM</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Conversão CRM</span>
            <span className="kpi-icon" style={{ background: 'var(--purple-soft)', color: 'var(--purple)' }}><Icon name="trending" size={18} /></span>
          </div>
          <div className="kpi-value">{metrics.crmConversion}%</div>
          <div className="kpi-meta">Leads convertidos em clientes ativos</div>
        </div>
      </div>

      {/* 4 Visual Panels (Pure SVG/CSS) */}
      <div className="grid-2 mb-4">
        {/* 1. Receita por Área */}
        <section className="card" style={{ minWidth: 0 }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">Receita por Área</h2>
              <p className="card-subtitle">Honorários lançados agrupados por ramo do Direito</p>
            </div>
          </div>

          {metrics.revenueRestricted ? (
            <div className="empty-state" style={{ padding: '32px 16px' }}>
              <span className="empty-state-icon" style={{ color: 'var(--muted)', display: 'inline-flex' }}><Icon name="lock" size={20} /></span>
              <strong>Acesso Financeiro Restrito</strong>
              <p>Os dados de faturamento por área estão disponíveis para sócios e advogados.</p>
            </div>
          ) : metrics.revenueByArea.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 16px' }}>
              <span className="empty-state-icon" style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon name="barChart" size={20} /></span>
              <strong>Sem receitas registradas</strong>
              <p>Cadastre lançamentos de receita vinculados a processos para visualizar este gráfico.</p>
            </div>
          ) : (
            <div>
              {metrics.revenueByArea.map((item, idx) => {
                const widthPct = Math.max(6, Math.round((Number(item.amount || 0) / metrics.maxRevenue) * 100));
                return (
                  <div key={item.area} className="bar-row">
                    <div className="bar-label" style={{ flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{item.area}</span>
                      <strong>{formatCurrency(item.amount)}</strong>
                    </div>
                    <div className="bar-track" style={{ height: 12 }}>
                      <div
                        className="bar-fill"
                        style={{
                          width: `${widthPct}%`,
                          background: AREA_COLORS[idx % AREA_COLORS.length],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Funil CRM Jurídico */}
        <section className="card" style={{ minWidth: 0 }}>
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="card-title">Funil CRM Jurídico</h2>
              <p className="card-subtitle">Evolução: Lead → Proposta → Contrato → Ativo</p>
            </div>
            <span className="badge badge-indigo">{metrics.crmConversion}% conversão</span>
          </div>

          {metrics.crmFunnel.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 16px' }}>
              <span className="empty-state-icon" style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon name="target" size={20} /></span>
              <strong>Funil vazio</strong>
              <p>Cadastre leads e clientes para acompanhar o pipeline comercial.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {metrics.crmFunnel.map((step, idx) => {
                const count = Number(step.count || 0);
                // Escalonamento visual suave combinado com a proporção real
                const realPct = Math.round((count / metrics.maxFunnel) * 100);
                const visualPct = count === 0 ? 12 : Math.max(24, realPct);
                const color = FUNNEL_COLORS[idx % FUNNEL_COLORS.length];

                return (
                  <div
                    key={step.stage}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}
                  >
                    <div
                      style={{
                        width: `${visualPct}%`,
                        minWidth: 'min(165px, 100%)',
                        maxWidth: '100%',
                        flexWrap: 'wrap',
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-sm)',
                        background: `${color}22`,
                        border: `1px solid ${color}66`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        transition: 'width 0.35s ease',
                      }}
                    >
                      <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text)' }}>
                        {labelStage(step.stage)}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '0.96rem',
                          fontWeight: 800,
                          color,
                        }}
                      >
                        {count}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. SLA de Prazos (SVG Donut) */}
        <section className="card" style={{ minWidth: 0 }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">SLA de Prazos</h2>
              <p className="card-subtitle">Percentual de cumprimento vs pendentes vs atrasados</p>
            </div>
          </div>
          <SlaDonutChart sla={metrics.deadlineSla} />
        </section>

        {/* 4. Carga por Advogado / Colaborador */}
        <section className="card" style={{ minWidth: 0 }}>
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="card-title">Carga por Advogado / Colaborador</h2>
              <p className="card-subtitle">Comparativo de processos ativos e prazos pendentes</p>
            </div>
            <div className="flex items-center flex-wrap gap-3 text-xs text-muted">
              <span className="flex items-center gap-1">
                <span style={{ width: 9, height: 9, borderRadius: 2, background: '#6366f1', display: 'inline-block' }} />
                Processos
              </span>
              <span className="flex items-center gap-1">
                <span style={{ width: 9, height: 9, borderRadius: 2, background: '#f59e0b', display: 'inline-block' }} />
                Prazos
              </span>
            </div>
          </div>

          {metrics.teamWorkload.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 16px' }}>
              <span className="empty-state-icon" style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon name="users" size={20} /></span>
              <strong>Sem membros na equipe</strong>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {metrics.teamWorkload.map((member) => {
                const casesCount = Number(member.activeCases || 0);
                const dlCount = Number(member.pendingDeadlines || 0);
                const casesPct = casesCount > 0 ? Math.max(8, Math.round((casesCount / metrics.maxWorkload) * 100)) : 0;
                const dlPct = dlCount > 0 ? Math.max(8, Math.round((dlCount / metrics.maxWorkload) * 100)) : 0;

                return (
                  <div key={member.userId || member.name}>
                    <div className="bar-label mb-1" style={{ flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontWeight: 600, color: 'var(--text)', minWidth: 0, overflowWrap: 'anywhere' }}>
                        {member.name}{' '}
                        <span className="text-xs text-muted" style={{ fontWeight: 500 }}>
                          ({ROLE_TEXT[member.role] || member.role})
                        </span>
                      </span>
                      <span className="text-xs text-muted">
                        <strong className="text-soft">{casesCount}</strong> proc. ·{' '}
                        <strong className="text-soft">{dlCount}</strong> prazo(s)
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div className="bar-track" style={{ height: 8 }}>
                        <div
                          className="bar-fill"
                          style={{ width: `${casesPct}%`, background: '#6366f1' }}
                          title={`${casesCount} processos ativos`}
                        />
                      </div>
                      <div className="bar-track" style={{ height: 8 }}>
                        <div
                          className="bar-fill"
                          style={{ width: `${dlPct}%`, background: '#f59e0b' }}
                          title={`${dlCount} prazos pendentes`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Cases by Stage Distribution Table */}
      <section className="card" style={{ minWidth: 0 }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">Distribuição de Processos por Fase</h2>
            <p className="card-subtitle">
              Panorama completo de {metrics.totalCasesInStages} processo(s) distribuídos nas etapas do contencioso
            </p>
          </div>
        </div>

        {metrics.casesByStage.length === 0 ? (
          <div className="empty-state" style={{ padding: '28px 16px' }}>
            <span className="empty-state-icon" style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon name="folder" size={20} /></span>
            <strong>Nenhum processo cadastrado</strong>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fase Processual</th>
                  <th>Quantidade</th>
                  <th>Participação</th>
                  <th style={{ width: '42%' }}>Proporção na Carteira</th>
                </tr>
              </thead>
              <tbody>
                {metrics.casesByStage.map((row, idx) => {
                  const count = Number(row.count || 0);
                  const share =
                    metrics.totalCasesInStages > 0
                      ? Math.round((count / metrics.totalCasesInStages) * 100)
                      : 0;
                  return (
                    <tr key={row.stage}>
                      <td>
                        <span className={`badge ${row.stage === 'arquivado' ? 'badge-gray' : 'badge-indigo'}`}>
                          {labelStage(row.stage)}
                        </span>
                      </td>
                      <td>
                        <strong style={{ color: 'var(--text)' }}>{count}</strong>
                      </td>
                      <td>{share}%</td>
                      <td>
                        <div className="bar-track" style={{ height: 9 }}>
                          <div
                            className="bar-fill"
                            style={{
                              width: `${Math.max(count > 0 ? 5 : 0, share)}%`,
                              background:
                                row.stage === 'arquivado'
                                  ? 'var(--muted-2)'
                                  : AREA_COLORS[idx % AREA_COLORS.length],
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
