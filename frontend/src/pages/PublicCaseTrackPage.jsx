import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatDate, formatDateTime } from '../services/api';
import { Icon } from '../components/Icons';
import { BrandLogo } from '../components/BrandLogo';

const TRACK_STAGES = [
  { key: 'distribuicao', label: 'Distribuição', icon: 'fileText' },
  { key: 'citacao', label: 'Citação', icon: 'mail' },
  { key: 'instrucao', label: 'Instrução', icon: 'scales' },
  { key: 'sentenca', label: 'Sentença', icon: 'landmark' },
  { key: 'recurso', label: 'Recurso', icon: 'trending' },
  { key: 'arquivado', label: 'Arquivado', icon: 'checkCircle' },
];

const TIMELINE_TYPE_LABELS = {
  andamento: 'Andamento',
  protocolo: 'Protocolo',
  despacho: 'Despacho',
  audiencia: 'Audiência',
  sentenca: 'Sentença',
  recurso: 'Recurso',
  publicacao: 'Publicação',
};

const DOC_STATUS_LABELS = {
  pendente: 'Pendente',
  aguardando: 'Aguardando envio',
  solicitado: 'Solicitado',
  recebido: 'Recebido',
};

function getTimestamp(dateStr) {
  if (!dateStr) return 0;
  const parsed = new Date(dateStr).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function PublicCaseTrackPage() {
  const { token } = useParams();

  const [loading, setLoading] = useState(true);
  const [caseData, setCaseData] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;
    async function fetchTrack() {
      setLoading(true);
      setLoadError('');
      try {
        const res = await api.getPublicCaseTrack(token);
        if (!active) return;
        setCaseData(res || null);
      } catch (err) {
        if (!active) return;
        setLoadError(err?.message || 'Link de acompanhamento inválido ou indisponível.');
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchTrack();
    return () => {
      active = false;
    };
  }, [token]);

  const currentStageIndex = useMemo(() => {
    if (!caseData?.stage) return -1;
    return TRACK_STAGES.findIndex((s) => s.key === caseData.stage);
  }, [caseData?.stage]);

  const progressPercent = useMemo(() => {
    if (currentStageIndex < 0) return 0;
    return Math.round(((currentStageIndex + 1) / TRACK_STAGES.length) * 100);
  }, [currentStageIndex]);

  const sortedTimeline = useMemo(() => {
    const raw = Array.isArray(caseData?.timeline) ? caseData.timeline : [];
    if (raw.length <= 1) return raw;
    const hasDates = raw.some((item) => Boolean(item?.date));
    if (!hasDates) return [...raw].reverse();
    return [...raw]
      .map((item, idx) => ({ item, idx, ts: getTimestamp(item?.date) }))
      .sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : b.idx - a.idx))
      .map((entry) => entry.item);
  }, [caseData?.timeline]);

  const pendingDocuments = Array.isArray(caseData?.pendingDocuments)
    ? caseData.pendingDocuments
    : [];

  return (
    <div className="collect-page" style={{ justifyContent: 'flex-start', paddingTop: 28, paddingBottom: 40 }}>
      <div style={{ marginBottom: 22, textAlign: 'center', width: '100%', maxWidth: 760 }}>
        <Link to="/" className="lh-brand" style={{ justifyContent: 'center' }}>
          <BrandLogo size={38} />
          <div className="lh-brand-text" style={{ textAlign: 'left' }}>
            <div className="lh-brand-row">
              <strong>LEGALHUB</strong>
              <span className="lh-online-pill">Portal do Cliente</span>
            </div>
            <span className="lh-tagline">
              {caseData?.firmName || 'Acompanhamento Processual Seguro'}
            </span>
          </div>
        </Link>
      </div>

      <div className="collect-card" style={{ maxWidth: 760, padding: 'clamp(18px, 4vw, 32px)' }}>
        {loading ? (
          <div className="loading-state">
            <span className="spinner" />
            <span>Carregando andamento do processo...</span>
          </div>
        ) : loadError || !caseData ? (
          <div className="empty-state" style={{ padding: '28px 8px' }}>
            <span className="empty-state-icon">
              <Icon name="lock" size={32} />
            </span>
            <strong>Link indisponível</strong>
            <p>{loadError || 'Não foi possível localizar este processo.'}</p>
            <Link to="/" className="btn btn-secondary btn-sm mt-2">
              Ir para LEGALHUB
            </Link>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {/* Cabeçalho / Dados do Processo */}
            <div>
              <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                <span
                  className="badge badge-green"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <Icon name="shield" size={13} /> Consulta segura • Sem login
                </span>
                {currentStageIndex >= 0 && (
                  <span className="badge badge-indigo">
                    Fase: {TRACK_STAGES[currentStageIndex].label}
                  </span>
                )}
              </div>

              <h1
                style={{
                  fontSize: 'clamp(1.2rem, 3.2vw, 1.5rem)',
                  fontWeight: 800,
                  color: 'var(--text)',
                  wordBreak: 'break-word',
                  marginTop: 6,
                }}
              >
                {caseData.title || 'Processo em Acompanhamento'}
              </h1>

              {caseData.cnjNumber && (
                <div
                  className="font-mono text-sm text-muted"
                  style={{ marginTop: 4, wordBreak: 'break-all' }}
                >
                  CNJ: {caseData.cnjNumber}
                </div>
              )}

              <div
                className="mt-4"
                style={{
                  padding: '14px 16px',
                  borderRadius: 12,
                  background: 'var(--surface-2)',
                  border: '1px solid var(--border)',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 12,
                  fontSize: '0.84rem',
                }}
              >
                <div>
                  <div className="text-xs text-muted">Escritório</div>
                  <div style={{ fontWeight: 700, color: 'var(--text)', marginTop: 2 }}>
                    {caseData.firmName || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted">Tribunal / Vara</div>
                  <div style={{ fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>
                    {caseData.court || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted">Área</div>
                  <div style={{ fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>
                    {caseData.area || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted">Última atualização</div>
                  <div style={{ fontWeight: 600, color: 'var(--text)', marginTop: 2 }}>
                    {formatDateTime(caseData.updatedAt)}
                  </div>
                </div>
              </div>
            </div>

            {/* Barra de Progresso das 6 Fases */}
            <section
              aria-label="Progresso das fases processuais"
              style={{
                padding: '16px',
                borderRadius: 14,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="card-title" style={{ fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name="scales" size={16} className="text-primary" />
                  Andamento das Fases
                </h2>
                <span className="text-xs" style={{ fontWeight: 700, color: 'var(--primary)' }}>
                  {progressPercent}% concluído
                </span>
              </div>

              <div className="bar-track" style={{ height: 8, marginBottom: 14 }}>
                <div
                  className="bar-fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(92px, 1fr))',
                  gap: 8,
                }}
              >
                {TRACK_STAGES.map((stage, idx) => {
                  const isCompleted = currentStageIndex >= 0 && idx < currentStageIndex;
                  const isCurrent = idx === currentStageIndex;
                  const isActive = isCompleted || isCurrent;

                  return (
                    <div
                      key={stage.key}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        gap: 6,
                        padding: '10px 6px',
                        borderRadius: 10,
                        border: isCurrent
                          ? '1.5px solid var(--primary)'
                          : isCompleted
                          ? '1px solid var(--primary-border)'
                          : '1px solid var(--border)',
                        background: isCurrent
                          ? 'var(--primary-soft)'
                          : isCompleted
                          ? 'var(--surface)'
                          : 'transparent',
                        opacity: isActive ? 1 : 0.65,
                      }}
                    >
                      <span
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: '50%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: isCurrent
                            ? 'var(--primary)'
                            : isCompleted
                            ? 'var(--green-soft)'
                            : 'var(--surface-2)',
                          color: isCurrent
                            ? '#ffffff'
                            : isCompleted
                            ? 'var(--green)'
                            : 'var(--muted)',
                        }}
                      >
                        <Icon name={isCompleted ? 'check' : stage.icon} size={14} />
                      </span>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: isCurrent ? 800 : isCompleted ? 600 : 500,
                          color: isCurrent
                            ? 'var(--primary)'
                            : isCompleted
                            ? 'var(--text)'
                            : 'var(--muted)',
                          lineHeight: 1.2,
                        }}
                      >
                        {stage.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Documentos Pendentes */}
            {pendingDocuments.length > 0 && (
              <section
                aria-label="Documentos pendentes"
                style={{
                  padding: '16px',
                  borderRadius: 14,
                  background: 'var(--gold-soft)',
                  border: '1px solid color-mix(in srgb, var(--gold) 38%, var(--border))',
                }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <span style={{ color: 'var(--gold)', display: 'inline-flex' }}>
                    <Icon name="alertTriangle" size={18} />
                  </span>
                  <h2 className="card-title" style={{ fontSize: '0.95rem' }}>
                    Documentos Pendentes ({pendingDocuments.length})
                  </h2>
                </div>
                <p className="text-sm text-soft mb-3">
                  Para dar andamento ao seu processo, envie os documentos solicitados abaixo de forma segura.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {pendingDocuments.map((doc, idx) => (
                    <div
                      key={doc.collectToken || `${doc.title}-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                        padding: '12px 14px',
                        borderRadius: 10,
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div className="flex items-center gap-2" style={{ minWidth: 0, flex: '1 1 180px' }}>
                        <span style={{ color: 'var(--primary)', display: 'inline-flex', flexShrink: 0 }}>
                          <Icon name="fileText" size={17} />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text)', wordBreak: 'break-word' }}>
                            {doc.title || 'Documento solicitado'}
                          </div>
                          {doc.status && (
                            <span className="badge badge-amber" style={{ marginTop: 4, fontSize: '0.68rem', padding: '1px 7px' }}>
                              {DOC_STATUS_LABELS[doc.status] || doc.status}
                            </span>
                          )}
                        </div>
                      </div>

                      {doc.collectToken && (
                        <Link
                          to={`/coleta/${encodeURIComponent(doc.collectToken)}`}
                          className="btn btn-primary btn-sm"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}
                        >
                          <Icon name="upload" size={14} />
                          Enviar Documento
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Linha do Tempo */}
            <section aria-label="Linha do tempo de andamentos">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="card-title" style={{ fontSize: '0.98rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name="clock" size={16} className="text-primary" />
                  Linha do Tempo ({sortedTimeline.length})
                </h2>
              </div>

              {sortedTimeline.length === 0 ? (
                <div
                  style={{
                    padding: '18px 16px',
                    borderRadius: 12,
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    color: 'var(--muted)',
                    fontSize: '0.88rem',
                  }}
                >
                  Ainda não há andamentos publicados para este processo. Assim que houver atualização, ela aparecerá aqui.
                </div>
              ) : (
                <div
                  style={{
                    padding: '18px 16px',
                    borderRadius: 12,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="timeline">
                    {sortedTimeline.map((entry, idx) => (
                      <div className="timeline-item" key={entry.id || `${entry.date}-${idx}`}>
                        <span className="timeline-dot" />
                        <div className="timeline-content">
                          <div className="flex items-center gap-2 flex-wrap">
                            <strong style={{ wordBreak: 'break-word' }}>{entry.title}</strong>
                            {entry.type && (
                              <span
                                className="badge badge-indigo"
                                style={{ fontSize: '0.68rem', padding: '1px 7px' }}
                              >
                                {TIMELINE_TYPE_LABELS[entry.type] || entry.type}
                              </span>
                            )}
                          </div>
                          {entry.description && (
                            <p style={{ marginTop: 4, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                              {entry.description}
                            </p>
                          )}
                        </div>
                        <div className="timeline-meta">{formatDate(entry.date)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      <p
        style={{
          marginTop: 20,
          fontSize: '0.76rem',
          color: 'var(--muted)',
          textAlign: 'center',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          flexWrap: 'wrap',
          justifyContent: 'center',
        }}
      >
        <Icon name="lock" size={12} />
        Protegido em conformidade com a LGPD • LEGALHUB Portal do Cliente
      </p>
    </div>
  );
}

export default PublicCaseTrackPage;
