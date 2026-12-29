import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, formatCurrency, formatDate } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const INDEX_OPTIONS = [
  { id: 'IPCA', label: 'IPCA', monthlyRate: 0.42, hint: 'Índice de Preços ao Consumidor Amplo (~0,42%/mês)' },
  { id: 'INPC', label: 'INPC', monthlyRate: 0.39, hint: 'Índice Nacional de Preços ao Consumidor (~0,39%/mês)' },
  { id: 'SELIC', label: 'SELIC', monthlyRate: 0.88, hint: 'Taxa básica de juros referencial (~0,88%/mês)' },
  { id: 'IGP-M', label: 'IGP-M', monthlyRate: 0.45, hint: 'Índice Geral de Preços do Mercado (~0,45%/mês)' },
  { id: 'TR', label: 'TR', monthlyRate: 0.12, hint: 'Taxa Referencial (~0,12%/mês)' },
];

const INDEX_MAP = Object.fromEntries(INDEX_OPTIONS.map((idx) => [idx.id, idx]));

function getDefaultStartDate() {
  const dt = new Date();
  dt.setFullYear(dt.getFullYear() - 1);
  return dt.toISOString().slice(0, 10);
}

function getTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

function parseIsoLocal(str) {
  if (!str) return null;
  const parts = String(str).slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function computeLegalCalculation({
  principal,
  startDate,
  endDate,
  indexName,
  interestMonthly,
  finePercent,
  feesPercent,
  interestMode,
}) {
  const p = Number(principal);
  const safePrincipal = Number.isFinite(p) && p > 0 ? p : 0;
  const idx = INDEX_MAP[indexName] || INDEX_OPTIONS[0];
  const monthlyRatePct = idx.monthlyRate;
  const start = parseIsoLocal(startDate);
  const end = parseIsoLocal(endDate);

  let days = 0;
  let invalidDates = false;
  if (start && end) {
    const rawDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    if (rawDays < 0) {
      invalidDates = true;
      days = 0;
    } else {
      days = rawDays;
    }
  }

  const months = days / 30.4375;
  const correctionFactor = Math.pow(1 + monthlyRatePct / 100, months);
  const correctedPrincipal = safePrincipal * correctionFactor;
  const correctionAmount = correctedPrincipal - safePrincipal;

  const jRate = Math.max(0, Number(interestMonthly) || 0) / 100;
  const interestAmount =
    interestMode === 'composto'
      ? correctedPrincipal * (Math.pow(1 + jRate, months) - 1)
      : correctedPrincipal * jRate * months;

  const subtotalBeforeFine = correctedPrincipal + interestAmount;
  const finePct = Math.max(0, Number(finePercent) || 0);
  const fineAmount = subtotalBeforeFine * (finePct / 100);

  const subtotalBeforeFees = subtotalBeforeFine + fineAmount;
  const feesPct = Math.max(0, Number(feesPercent) || 0);
  const feesAmount = subtotalBeforeFees * (feesPct / 100);

  const total = subtotalBeforeFees + feesAmount;

  return {
    invalidDates,
    days,
    months,
    indexName: idx.id,
    monthlyRate: monthlyRatePct,
    correctionFactor,
    principal: safePrincipal,
    correctionAmount,
    correctedPrincipal,
    interestMode,
    interestMonthly: Math.max(0, Number(interestMonthly) || 0),
    interestAmount,
    subtotalBeforeFine,
    finePercent: finePct,
    fineAmount,
    feesPercent: feesPct,
    feesAmount,
    total,
  };
}

function IconPrinter() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </svg>
  );
}

function IconSave() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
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

const DEFAULT_FORM = {
  title: 'Atualização Monetária — Simulação',
  caseId: '',
  principal: '10000',
  startDate: getDefaultStartDate(),
  endDate: getTodayDate(),
  indexName: 'IPCA',
  interestMonthly: '1',
  interestMode: 'simples',
  finePercent: '10',
  feesPercent: '10',
};

export default function CalculationsModule() {
  const { user, firm } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState('calc');
  const [form, setForm] = useState(DEFAULT_FORM);
  const [cases, setCases] = useState([]);
  const [savedList, setSavedList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [calcsRes, casesRes] = await Promise.all([
        api.getCalculations(),
        api.getCases().catch(() => []),
      ]);
      setSavedList(Array.isArray(calcsRes) ? calcsRes : []);
      setCases(Array.isArray(casesRes) ? casesRes : []);
    } catch (err) {
      toast.error(err.message || 'Erro ao carregar cálculos salvos.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const calc = useMemo(() => computeLegalCalculation(form), [form]);

  const selectedCase = useMemo(
    () => cases.find((c) => c.id === form.caseId) || null,
    [cases, form.caseId]
  );

  const handleSave = async () => {
    if (!form.title.trim()) {
      toast.error('Informe um título para identificar o cálculo.');
      return;
    }
    if (calc.invalidDates) {
      toast.error('A data final deve ser igual ou posterior à data inicial.');
      return;
    }
    if (calc.principal <= 0) {
      toast.error('Informe um valor principal maior que zero.');
      return;
    }

    setSaving(true);
    try {
      const created = await api.createCalculation({
        title: form.title.trim(),
        caseId: form.caseId || null,
        principal: calc.principal,
        startDate: form.startDate,
        endDate: form.endDate,
        indexName: calc.indexName,
        interestMonthly: calc.interestMonthly,
        finePercent: calc.finePercent,
        result: {
          ...calc,
          total: Number(calc.total.toFixed(2)),
          correctedPrincipal: Number(calc.correctedPrincipal.toFixed(2)),
          correctionAmount: Number(calc.correctionAmount.toFixed(2)),
          interestAmount: Number(calc.interestAmount.toFixed(2)),
          fineAmount: Number(calc.fineAmount.toFixed(2)),
          feesAmount: Number(calc.feesAmount.toFixed(2)),
          correctionFactor: Number(calc.correctionFactor.toFixed(6)),
          months: Number(calc.months.toFixed(2)),
        },
      });
      setSavedList((prev) => [created, ...prev]);
      toast.success('Cálculo salvo no Oracle ATP.');
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar cálculo.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSaved = (item) => {
    const normalizedIdx = INDEX_MAP[item.indexName]
      ? item.indexName
      : String(item.indexName || '').toUpperCase().includes('IPCA')
        ? 'IPCA'
        : String(item.indexName || '').toUpperCase().includes('INPC')
          ? 'INPC'
          : String(item.indexName || '').toUpperCase().includes('SELIC')
            ? 'SELIC'
            : String(item.indexName || '').toUpperCase().includes('IGP')
              ? 'IGP-M'
              : String(item.indexName || '').toUpperCase().includes('TR')
                ? 'TR'
                : 'IPCA';

    setForm({
      title: item.title || 'Cálculo Carregado',
      caseId: item.caseId || '',
      principal: String(item.principal ?? 0),
      startDate: item.startDate ? String(item.startDate).slice(0, 10) : getDefaultStartDate(),
      endDate: item.endDate ? String(item.endDate).slice(0, 10) : getTodayDate(),
      indexName: normalizedIdx,
      interestMonthly: String(item.interestMonthly ?? 1),
      interestMode: item.result?.interestMode === 'composto' ? 'composto' : 'simples',
      finePercent: String(item.finePercent ?? 0),
      feesPercent: String(item.result?.feesPercent ?? 10),
    });
    setActiveTab('calc');
    toast.info(`Cálculo "${item.title}" carregado para revisão.`);
  };

  const handleDeleteSaved = async (item) => {
    const confirmed = window.confirm(`Excluir o cálculo "${item.title}"?`);
    if (!confirmed) return;

    try {
      await api.deleteCalculation(item.id);
      setSavedList((prev) => prev.filter((c) => c.id !== item.id));
      toast.success('Cálculo excluído.');
    } catch (err) {
      toast.error(err.message || 'Erro ao excluir cálculo.');
    }
  };

  const barParts = useMemo(() => {
    const total = calc.total > 0 ? calc.total : 1;
    return [
      { label: 'Principal', value: calc.principal, pct: (calc.principal / total) * 100, color: 'var(--blue)' },
      { label: 'Correção Monetária', value: calc.correctionAmount, pct: (calc.correctionAmount / total) * 100, color: 'var(--teal)' },
      { label: 'Juros Moratórios', value: calc.interestAmount, pct: (calc.interestAmount / total) * 100, color: 'var(--gold)' },
      { label: 'Multa', value: calc.fineAmount, pct: (calc.fineAmount / total) * 100, color: 'var(--purple)' },
      { label: 'Honorários', value: calc.feesAmount, pct: (calc.feesAmount / total) * 100, color: 'var(--primary)' },
    ];
  }, [calc]);

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Cálculos Jurídicos</h1>
          <p className="page-subtitle">
            Atualização monetária, juros moratórios, multa e honorários com memória de cálculo imprimível.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            <IconPrinter />
            Imprimir / PDF
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving || calc.invalidDates}>
            <IconSave />
            {saving ? 'Salvando...' : 'Salvar no Oracle'}
          </button>
        </div>
      </div>

      <div className="tabs no-print" role="tablist" aria-label="Seções de Cálculos">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'calc'}
          className={`tab ${activeTab === 'calc' ? 'active' : ''}`}
          onClick={() => setActiveTab('calc')}
        >
          Calculadora Jurídica
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'saved'}
          className={`tab ${activeTab === 'saved' ? 'active' : ''}`}
          onClick={() => setActiveTab('saved')}
        >
          Cálculos Salvos ({savedList.length})
        </button>
      </div>

      {/* ABA 1: CALCULADORA INTERATIVA */}
      {activeTab === 'calc' && (
        <div className="grid-2" style={{ alignItems: 'start', gap: 20 }}>
          {/* Coluna Esquerda: Parâmetros */}
          <div className="card no-print">
            <div className="card-header">
              <div>
                <h2 className="card-title">Parâmetros do Cálculo</h2>
                <p className="card-subtitle">Alterações atualizam a memória de cálculo em tempo real.</p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setForm(DEFAULT_FORM)}
              >
                Limpar
              </button>
            </div>

            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="calc-title">Título do cálculo</label>
                <input
                  id="calc-title"
                  type="text"
                  className="input"
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex: Liquidação de Sentença — Danos Materiais"
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="calc-case">Processo vinculado (opcional)</label>
                <select
                  id="calc-case"
                  className="select"
                  value={form.caseId}
                  onChange={(e) => setForm((p) => ({ ...p, caseId: e.target.value }))}
                >
                  <option value="">Nenhum processo</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} {c.cnjNumber ? `(${c.cnjNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="label" htmlFor="calc-principal">Valor Principal (R$)</label>
                <input
                  id="calc-principal"
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  value={form.principal}
                  onChange={(e) => setForm((p) => ({ ...p, principal: e.target.value }))}
                />
              </div>

              <div className="form-row">
                <div className="field">
                  <label className="label" htmlFor="calc-start">Data Inicial</label>
                  <input
                    id="calc-start"
                    type="date"
                    className="input"
                    value={form.startDate}
                    onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="calc-end">Data Final</label>
                  <input
                    id="calc-end"
                    type="date"
                    className="input"
                    value={form.endDate}
                    onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))}
                  />
                </div>
              </div>

              {calc.invalidDates && (
                <div className="field-error">
                  A data final deve ser igual ou posterior à data inicial.
                </div>
              )}

              <div className="field">
                <label className="label" htmlFor="calc-index">Índice de Correção Monetária</label>
                <select
                  id="calc-index"
                  className="select"
                  value={form.indexName}
                  onChange={(e) => setForm((p) => ({ ...p, indexName: e.target.value }))}
                >
                  {INDEX_OPTIONS.map((idx) => (
                    <option key={idx.id} value={idx.id}>
                      {idx.label} (~{idx.monthlyRate.toFixed(2).replace('.', ',')}%/mês)
                    </option>
                  ))}
                </select>
                <span className="field-hint">{INDEX_MAP[form.indexName]?.hint}</span>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--gold-soft)',
                  border: '1px solid rgba(245, 158, 11, 0.28)',
                  color: 'var(--gold)',
                  fontSize: '0.78rem',
                  lineHeight: 1.45,
                }}
              >
                <strong>Aviso técnico:</strong> as taxas mensais acima são <strong>médias referenciais estimadas</strong>{' '}
                para simulação rápida e pré-cálculo. Para petições de liquidação definitiva, confirme a série histórica oficial do tribunal ou BCB.
              </div>

              <div className="form-row">
                <div className="field">
                  <label className="label" htmlFor="calc-interest">Juros moratórios (%/mês)</label>
                  <input
                    id="calc-interest"
                    type="number"
                    step="0.01"
                    min="0"
                    className="input"
                    value={form.interestMonthly}
                    onChange={(e) => setForm((p) => ({ ...p, interestMonthly: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="calc-interest-mode">Regime de juros</label>
                  <select
                    id="calc-interest-mode"
                    className="select"
                    value={form.interestMode}
                    onChange={(e) => setForm((p) => ({ ...p, interestMode: e.target.value }))}
                  >
                    <option value="simples">Simples (padrão forense)</option>
                    <option value="composto">Composto (capitalizado)</option>
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="field">
                  <label className="label" htmlFor="calc-fine">Multa (%)</label>
                  <input
                    id="calc-fine"
                    type="number"
                    step="0.1"
                    min="0"
                    className="input"
                    value={form.finePercent}
                    onChange={(e) => setForm((p) => ({ ...p, finePercent: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="calc-fees">Honorários advocatícios (%)</label>
                  <input
                    id="calc-fees"
                    type="number"
                    step="0.1"
                    min="0"
                    className="input"
                    value={form.feesPercent}
                    onChange={(e) => setForm((p) => ({ ...p, feesPercent: e.target.value }))}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Coluna Direita: Memória de Cálculo (imprimível) */}
          <div className="card">
            <div className="card-header">
              <div>
                <span className="badge badge-indigo mb-2">Memória de Cálculo</span>
                <h2 className="card-title">{form.title || 'Simulação de Atualização Monetária'}</h2>
                <p className="card-subtitle">
                  {firm?.name || 'LEGALHUB'}
                  {selectedCase ? ` · Processo: ${selectedCase.title}` : ''}
                </p>
              </div>
            </div>

            {/* Destaque Total Atualizado */}
            <div
              style={{
                padding: '20px 22px',
                borderRadius: 14,
                background: 'linear-gradient(135deg, var(--primary-soft), var(--surface-2))',
                border: '1px solid var(--primary-border)',
                marginBottom: 18,
              }}
            >
              <div className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }}>
                Total Atualizado Estimado
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(1.8rem, 3vw, 2.35rem)',
                  fontWeight: 800,
                  color: 'var(--text)',
                  marginTop: 4,
                  letterSpacing: '-0.02em',
                }}
              >
                {formatCurrency(calc.total)}
              </div>
              <div className="text-xs text-soft mt-2">
                Período: {formatDate(form.startDate)} até {formatDate(form.endDate)} ({calc.days} dias ·{' '}
                {calc.months.toFixed(2).replace('.', ',')} meses)
              </div>
            </div>

            {/* Tabela de Detalhamento */}
            <div className="table-wrap mb-4">
              <table className="table" style={{ minWidth: 0 }}>
                <tbody>
                  <tr>
                    <td>Valor Principal Original</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(calc.principal)}</td>
                  </tr>
                  <tr>
                    <td>
                      Índice &amp; Taxa Média Mensal
                      <div className="text-xs text-muted">Correção monetária composta estimada</div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>
                      {calc.indexName} ({calc.monthlyRate.toFixed(2).replace('.', ',')}%/mês)
                    </td>
                  </tr>
                  <tr>
                    <td>Fator de Correção Acumulado</td>
                    <td className="font-mono" style={{ textAlign: 'right' }}>
                      × {calc.correctionFactor.toFixed(6).replace('.', ',')}
                    </td>
                  </tr>
                  <tr>
                    <td>(+) Correção Monetária</td>
                    <td style={{ textAlign: 'right', color: 'var(--teal)', fontWeight: 600 }}>
                      {formatCurrency(calc.correctionAmount)}
                    </td>
                  </tr>
                  <tr style={{ background: 'var(--surface-2)' }}>
                    <td><strong>Valor Corrigido (Base de Juros)</strong></td>
                    <td style={{ textAlign: 'right' }}><strong>{formatCurrency(calc.correctedPrincipal)}</strong></td>
                  </tr>
                  <tr>
                    <td>
                      (+) Juros Moratórios ({calc.interestMonthly.toFixed(2).replace('.', ',')}%/mês · {calc.interestMode})
                    </td>
                    <td style={{ textAlign: 'right', color: 'var(--gold)', fontWeight: 600 }}>
                      {formatCurrency(calc.interestAmount)}
                    </td>
                  </tr>
                  <tr>
                    <td>(+) Multa ({calc.finePercent.toFixed(1).replace('.', ',')}%)</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(calc.fineAmount)}</td>
                  </tr>
                  <tr>
                    <td>(+) Honorários Advocatícios ({calc.feesPercent.toFixed(1).replace('.', ',')}%)</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(calc.feesAmount)}</td>
                  </tr>
                  <tr style={{ background: 'var(--primary-soft)' }}>
                    <td><strong style={{ color: 'var(--text)' }}>TOTAL ATUALIZADO</strong></td>
                    <td style={{ textAlign: 'right' }}>
                      <strong style={{ color: 'var(--text)', fontSize: '1.05rem' }}>
                        {formatCurrency(calc.total)}
                      </strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Composição Visual */}
            <div className="mb-4">
              <div className="text-xs text-muted mb-2" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Composição do Montante
              </div>
              {barParts.map((part) => (
                <div className="bar-row" key={part.label}>
                  <div className="bar-label">
                    <span>{part.label}</span>
                    <strong>
                      {formatCurrency(part.value)} ({part.pct.toFixed(1).replace('.', ',')}%)
                    </strong>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{ width: `${Math.min(100, Math.max(0, part.pct))}%`, background: part.color }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="text-xs text-muted">
              Emitido em {new Date().toLocaleString('pt-BR')} por {user?.name || 'Usuário'}.
              Valores sujeitos a conferência com índices oficiais vigentes.
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: CÁLCULOS SALVOS */}
      {activeTab === 'saved' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Cálculos Salvos no Oracle ATP</h2>
              <p className="card-subtitle">Reabra qualquer memória anterior para revisar, atualizar ou imprimir.</p>
            </div>
          </div>

          {loading ? (
            <div className="loading-state">
              <span className="spinner" />
              <span>Carregando cálculos salvos...</span>
            </div>
          ) : savedList.length === 0 ? (
            <div className="empty-state">
              <span className="empty-state-icon">🧮</span>
              <strong>Nenhum cálculo salvo ainda</strong>
              <p>Use a aba Calculadora Jurídica para simular valores e salve no Oracle para referência futura.</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('calc')}>
                Ir para calculadora
              </button>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Título</th>
                    <th>Processo</th>
                    <th>Índice</th>
                    <th>Período</th>
                    <th style={{ textAlign: 'right' }}>Principal</th>
                    <th style={{ textAlign: 'right' }}>Total Atualizado</th>
                    <th>Salvo em</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {savedList.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{item.title}</strong>
                          <span className="text-xs text-muted">
                            Por {item.createdByName || 'Equipe'}
                          </span>
                        </div>
                      </td>
                      <td className="text-sm">{item.caseTitle || '—'}</td>
                      <td>
                        <span className="badge badge-indigo">{item.indexName}</span>
                      </td>
                      <td className="text-xs text-muted">
                        {formatDate(item.startDate)} → {formatDate(item.endDate)}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {formatCurrency(item.principal)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--green)', whiteSpace: 'nowrap' }}>
                        {item.result?.total !== undefined ? formatCurrency(item.result.total) : '—'}
                      </td>
                      <td className="text-xs text-muted">{formatDate(item.createdAt)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="table-actions" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleLoadSaved(item)}
                          >
                            Carregar
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-icon btn-sm"
                            onClick={() => handleDeleteSaved(item)}
                            title="Excluir cálculo"
                            aria-label={`Excluir ${item.title}`}
                          >
                            <IconTrash />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
