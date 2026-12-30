import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, formatDate, getDaysLabel } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const PRIORITIES = [
  { key: 'urgente', label: 'Urgente', badge: 'badge-red' },
  { key: 'alta', label: 'Alta', badge: 'badge-amber' },
  { key: 'media', label: 'Média', badge: 'badge-blue' },
  { key: 'baixa', label: 'Baixa', badge: 'badge-gray' },
];

const DEADLINE_TYPES = [
  { key: 'fatal', label: 'Fatal / Peremptório' },
  { key: 'audiencia', label: 'Audiência' },
  { key: 'protocolo', label: 'Protocolo' },
  { key: 'recurso', label: 'Recurso' },
  { key: 'manifestacao', label: 'Manifestação' },
  { key: 'interno', label: 'Interno' },
  { key: 'outro', label: 'Outro' },
];

const UF_OPTIONS = [
  'PE', 'SP', 'RJ', 'MG', 'BA', 'RS', 'PR', 'SC', 'CE', 'DF', 'GO', 'PA',
  'RN', 'PB', 'AL', 'SE', 'MA', 'PI', 'AM', 'MT', 'MS', 'ES', 'RO', 'TO',
  'AC', 'AP', 'RR',
];

const TRIBUNAL_SUGGESTIONS = [
  'TJPE', 'TJSP', 'TJRJ', 'TJMG', 'TJBA', 'TJRS', 'TJPR', 'TJSC',
  'TRF5', 'TRF3', 'TRF1', 'TRT6', 'TRT2', 'TRT1', 'STJ', 'STF', 'TST',
];

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const EMPTY_DEADLINE_FORM = {
  title: '',
  dueDate: '',
  caseId: '',
  deadlineType: 'fatal',
  priority: 'alta',
  responsibleId: '',
  status: 'pendente',
  notes: '',
};

function toArray(res) {
  return Array.isArray(res) ? res : res?.items || [];
}

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toIsoDate(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function computeDaysRemaining(deadline) {
  if (typeof deadline?.daysRemaining === 'number' && Number.isFinite(deadline.daysRemaining)) {
    return deadline.daysRemaining;
  }
  const raw = String(deadline?.dueDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [y, m, d] = raw.split('-').map(Number);
  const due = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getUrgencyBadge(deadline) {
  if (deadline?.status === 'concluido') {
    return { label: 'Concluído', cls: 'badge-green', color: 'var(--green)' };
  }
  const diff = computeDaysRemaining(deadline);
  if (diff === null) return { label: 'Sem data', cls: 'badge-gray', color: 'var(--muted)' };
  if (diff < 0) return { label: 'Atrasado', cls: 'badge-red', color: 'var(--red)' };
  if (diff === 0) return { label: 'D-0 FATAL', cls: 'badge-red', color: 'var(--red)' };
  if (diff <= 2) return { label: `D-${diff}`, cls: 'badge-amber', color: 'var(--gold)' };
  if (diff <= 5) return { label: `D-${diff}`, cls: 'badge-blue', color: 'var(--blue)' };
  return { label: `D-${diff}`, cls: 'badge-gray', color: 'var(--muted)' };
}

function getPriorityMeta(key) {
  return PRIORITIES.find((p) => p.key === key) || { key, label: key || '—', badge: 'badge-gray' };
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function extractOabFromUser(rawOab) {
  const str = String(rawOab || '').toUpperCase().trim();
  const numeroOab = str.replace(/\D/g, '');
  const ufMatch = str.match(/\b(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/);
  return {
    numeroOab,
    ufOab: ufMatch ? ufMatch[1] : 'PE',
  };
}

function isSafeHttpUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(String(url).trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeDueDateIso(rawDate) {
  const s = String(rawDate || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return getTodayIso();
}

export default function DeadlinesModule() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState('agenda');

  const [deadlines, setDeadlines] = useState([]);
  const [cases, setCases] = useState([]);
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewMode, setViewMode] = useState('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('pendente');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [responsibleFilter, setResponsibleFilter] = useState('');

  const [calendarCursor, setCalendarCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDeadline, setEditingDeadline] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_DEADLINE_FORM, dueDate: getTodayIso() });
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);

  // Estado da aba DJEN / OAB
  const initialOab = useMemo(() => extractOabFromUser(user?.oab), [user?.oab]);
  const [djenForm, setDjenForm] = useState({
    numeroOab: initialOab.numeroOab,
    ufOab: initialOab.ufOab,
    siglaTribunal: '',
  });
  const [djenLoading, setDjenLoading] = useState(false);
  const [djenError, setDjenError] = useState('');
  const [djenSearched, setDjenSearched] = useState(false);
  const [djenResult, setDjenResult] = useState({
    total: 0,
    page: 1,
    itensPorPagina: 15,
    items: [],
  });
  const [expandedPubIds, setExpandedPubIds] = useState(() => new Set());
  const [aiByPubId, setAiByPubId] = useState({});

  // Se o usuário carregar posteriormente com OAB e o campo estiver vazio, pré-preenche
  useEffect(() => {
    if (!user?.oab) return;
    const parsed = extractOabFromUser(user.oab);
    setDjenForm((prev) => ({
      ...prev,
      numeroOab: prev.numeroOab || parsed.numeroOab,
      ufOab: prev.numeroOab ? prev.ufOab : parsed.ufOab,
    }));
  }, [user?.oab]);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [dlRes, casesRes, teamRes] = await Promise.all([
        api.getDeadlines(),
        api.getCases().catch(() => []),
        api.getTeam().catch(() => []),
      ]);
      setDeadlines(toArray(dlRes));
      setCases(toArray(casesRes));
      setTeam(toArray(teamRes));
    } catch (err) {
      const msg = err?.message || 'Erro ao carregar prazos.';
      setError(msg);
      if (silent) toast.error(msg);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Abre modal automaticamente com ?novo=1
  useEffect(() => {
    if (searchParams.get('novo') === '1') {
      setEditingDeadline(null);
      setForm({ ...EMPTY_DEADLINE_FORM, dueDate: getTodayIso() });
      setModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('novo');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Fecha modal com Escape
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && modalOpen) setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const counts = useMemo(() => {
    let pending = 0;
    let completed = 0;
    let fatalOrOverdue = 0;
    for (const dl of deadlines) {
      if (dl.status === 'concluido') {
        completed += 1;
      } else {
        pending += 1;
        const diff = computeDaysRemaining(dl);
        if (diff !== null && diff <= 0) fatalOrOverdue += 1;
      }
    }
    return { total: deadlines.length, pending, completed, fatalOrOverdue };
  }, [deadlines]);

  const filteredDeadlines = useMemo(() => {
    const q = normalizeText(search);
    return deadlines
      .filter((dl) => {
        if (statusFilter !== 'todos' && dl.status !== statusFilter) return false;
        if (priorityFilter && dl.priority !== priorityFilter) return false;
        if (responsibleFilter && dl.responsibleId !== responsibleFilter) return false;
        if (q) {
          const hay = [dl.title, dl.caseTitle, dl.cnjNumber, dl.responsibleName, dl.deadlineType, dl.notes]
            .map(normalizeText)
            .join(' ');
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'concluido' ? 1 : -1;
        const da = String(a.dueDate || '9999-12-31');
        const db = String(b.dueDate || '9999-12-31');
        return da.localeCompare(db);
      });
  }, [deadlines, search, statusFilter, priorityFilter, responsibleFilter]);

  const findCaseIdByCnj = useCallback(
    (cnjNumber) => {
      const target = digitsOnly(cnjNumber);
      if (!target) return '';
      const matched = cases.find((cs) => digitsOnly(cs.cnjNumber) === target);
      return matched ? matched.id : '';
    },
    [cases]
  );

  const openCreateModal = (prefill) => {
    setEditingDeadline(null);
    if (typeof prefill === 'string') {
      setForm({
        ...EMPTY_DEADLINE_FORM,
        dueDate: prefill || getTodayIso(),
      });
    } else if (prefill && typeof prefill === 'object') {
      setForm({
        ...EMPTY_DEADLINE_FORM,
        title: prefill.title || '',
        dueDate: normalizeDueDateIso(prefill.dueDate),
        caseId: prefill.caseId || '',
        deadlineType: prefill.deadlineType || 'fatal',
        priority: prefill.priority || 'alta',
        notes: prefill.notes || '',
      });
    } else {
      setForm({
        ...EMPTY_DEADLINE_FORM,
        dueDate: getTodayIso(),
      });
    }
    setModalOpen(true);
  };

  const openEditModal = (dl) => {
    setEditingDeadline(dl);
    setForm({
      title: dl.title || '',
      dueDate: String(dl.dueDate || '').slice(0, 10) || getTodayIso(),
      caseId: dl.caseId || '',
      deadlineType: dl.deadlineType || 'fatal',
      priority: dl.priority || 'media',
      responsibleId: dl.responsibleId || '',
      status: dl.status === 'concluido' ? 'concluido' : 'pendente',
      notes: dl.notes || '',
    });
    setModalOpen(true);
  };

  const handleSaveDeadline = async (e) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title || !form.dueDate) {
      toast.error('Informe título e data de vencimento.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title,
        dueDate: form.dueDate,
        caseId: form.caseId || null,
        deadlineType: form.deadlineType || 'interno',
        priority: form.priority || 'media',
        responsibleId: form.responsibleId || null,
        status: form.status === 'concluido' ? 'concluido' : 'pendente',
        notes: form.notes.trim(),
      };

      if (editingDeadline) {
        const updated = await api.updateDeadline(editingDeadline.id, payload);
        setDeadlines((prev) => prev.map((d) => (d.id === editingDeadline.id ? updated : d)));
        toast.success('Prazo atualizado!');
      } else {
        const created = await api.createDeadline(payload);
        setDeadlines((prev) => [created, ...prev]);
        toast.success('Prazo cadastrado!');
      }
      setModalOpen(false);
    } catch (err) {
      toast.error(err?.message || 'Erro ao salvar prazo.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDeadline = async (dl) => {
    if (!dl?.id || togglingId === dl.id) return;
    setTogglingId(dl.id);
    try {
      const updated = await api.toggleDeadline(dl.id);
      setDeadlines((prev) => prev.map((d) => (d.id === dl.id ? updated : d)));
      if (editingDeadline?.id === dl.id) {
        setEditingDeadline(updated);
        setForm((f) => ({ ...f, status: updated.status }));
      }
      toast.success(
        updated.status === 'concluido'
          ? `Prazo "${dl.title}" concluído!`
          : `Prazo "${dl.title}" reaberto.`
      );
    } catch (err) {
      toast.error(err?.message || 'Erro ao alterar status do prazo.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteDeadline = async (dl) => {
    if (!dl?.id) return;
    const confirmed = window.confirm(`Deseja realmente excluir o prazo "${dl.title}"?`);
    if (!confirmed) return;

    try {
      await api.deleteDeadline(dl.id);
      setDeadlines((prev) => prev.filter((d) => d.id !== dl.id));
      if (editingDeadline?.id === dl.id) setModalOpen(false);
      toast.success('Prazo excluído.');
    } catch (err) {
      toast.error(err?.message || 'Erro ao excluir prazo.');
    }
  };

  // Busca de intimações no DJEN por OAB / UF / Tribunal
  const runDjenSearch = async (targetPage = 1) => {
    const cleanOab = digitsOnly(djenForm.numeroOab);
    if (!cleanOab) {
      toast.error('Informe o número da OAB (apenas dígitos) para consultar o DJEN.');
      return;
    }

    setDjenLoading(true);
    setDjenError('');
    setDjenSearched(true);
    try {
      const res = await api.searchDjen({
        numeroOab: cleanOab,
        ufOab: djenForm.ufOab || 'PE',
        siglaTribunal: djenForm.siglaTribunal.trim().toUpperCase() || undefined,
        pagina: targetPage,
        itensPorPagina: 15,
      });

      const items = Array.isArray(res?.items) ? res.items : [];
      setDjenResult({
        total: Number(res?.total ?? items.length) || 0,
        page: Number(res?.page ?? targetPage) || targetPage,
        itensPorPagina: Number(res?.itensPorPagina ?? 15) || 15,
        items,
      });

      if (items.length === 0) {
        toast.info('Nenhuma intimação encontrada no DJEN para os filtros informados.');
      } else {
        toast.success(`${items.length} intimação(ões) carregada(s) do DJEN.`);
      }
    } catch (err) {
      const msg = err?.message || 'Erro ao consultar intimações no DJEN.';
      setDjenError(msg);
      setDjenResult((prev) => ({ ...prev, items: [], total: 0 }));
      toast.error(msg);
    } finally {
      setDjenLoading(false);
    }
  };

  const handleDjenSubmit = (e) => {
    e.preventDefault();
    runDjenSearch(1);
  };

  const toggleExpandPub = (pubKey) => {
    setExpandedPubIds((prev) => {
      const next = new Set(prev);
      if (next.has(pubKey)) next.delete(pubKey);
      else next.add(pubKey);
      return next;
    });
  };

  const buildPubNotes = (pub) => {
    const lines = [
      pub.tribunal ? `Tribunal: ${pub.tribunal}` : null,
      pub.orgao ? `Órgão: ${pub.orgao}` : null,
      pub.tipoComunicacao ? `Tipo: ${pub.tipoComunicacao}` : null,
      pub.cnjNumber ? `Processo CNJ: ${pub.cnjNumber}` : null,
      pub.dataDisponibilizacao ? `Disponibilizado em: ${formatDate(pub.dataDisponibilizacao)}` : null,
      pub.link ? `Link DJEN: ${pub.link}` : null,
    ].filter(Boolean);

    const texto = String(pub.texto || '').trim();
    const snippet = texto.length > 900 ? `${texto.slice(0, 900)}...` : texto;
    if (snippet) {
      lines.push('', `Teor:\n${snippet}`);
    }
    return lines.join('\n');
  };

  const handleOpenDeadlineFromPub = (pub) => {
    const baseTitle = [
      pub.tipoComunicacao || 'Intimação DJEN',
      pub.tribunal || '',
      pub.cnjNumber ? `— ${pub.cnjNumber}` : '',
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    openCreateModal({
      title: baseTitle || 'Prazo — Intimação DJEN',
      dueDate: getTodayIso(),
      caseId: findCaseIdByCnj(pub.cnjNumber),
      deadlineType: 'fatal',
      priority: 'alta',
      notes: buildPubNotes(pub),
    });
  };

  const handleSummarizeWithAi = async (pub, pubKey) => {
    const current = aiByPubId[pubKey];
    if (current?.loading) return;

    setAiByPubId((prev) => ({
      ...prev,
      [pubKey]: {
        loading: true,
        response: '',
        suggestedDeadline: null,
        error: '',
        creating: false,
        created: false,
      },
    }));

    const caseId = findCaseIdByCnj(pub.cnjNumber);
    const promptText = [
      'Analise a intimação judicial do DJEN abaixo, resuma a providência exigida em linguagem objetiva e identifique o prazo legal aplicável:',
      pub.tribunal ? `Tribunal: ${pub.tribunal}` : '',
      pub.orgao ? `Órgão: ${pub.orgao}` : '',
      pub.tipoComunicacao ? `Tipo: ${pub.tipoComunicacao}` : '',
      pub.cnjNumber ? `CNJ: ${pub.cnjNumber}` : '',
      pub.dataDisponibilizacao ? `Data de disponibilização: ${formatDate(pub.dataDisponibilizacao)}` : '',
      '',
      `Teor da publicação:\n${String(pub.texto || '').slice(0, 6000)}`,
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    try {
      const res = await api.runAiAssist({
        taskType: 'prazos',
        prompt: promptText,
        caseId: caseId || undefined,
      });

      setAiByPubId((prev) => ({
        ...prev,
        [pubKey]: {
          loading: false,
          response: res?.response || 'Parecer gerado sem conteúdo textual.',
          suggestedDeadline: res?.suggestedDeadline || null,
          error: '',
          creating: false,
          created: false,
        },
      }));
    } catch (err) {
      const msg = err?.message || 'Erro ao resumir intimação com IA.';
      setAiByPubId((prev) => ({
        ...prev,
        [pubKey]: {
          loading: false,
          response: '',
          suggestedDeadline: null,
          error: msg,
          creating: false,
          created: false,
        },
      }));
      toast.error(msg);
    }
  };

  const handleApproveAiDeadline = async (pub, pubKey) => {
    const aiState = aiByPubId[pubKey];
    if (!aiState || aiState.creating || aiState.created) return;

    const suggested = aiState.suggestedDeadline || {};
    const title =
      String(suggested.title || '').trim() ||
      `${pub.tipoComunicacao || 'Intimação'} ${pub.tribunal || ''} ${pub.cnjNumber ? `— ${pub.cnjNumber}` : ''}`.trim();
    const dueDate = normalizeDueDateIso(suggested.dueDate);
    const deadlineType = DEADLINE_TYPES.some((t) => t.key === suggested.deadlineType)
      ? suggested.deadlineType
      : 'fatal';
    const priority = PRIORITIES.some((p) => p.key === suggested.priority)
      ? suggested.priority
      : 'alta';
    const caseId = findCaseIdByCnj(pub.cnjNumber);
    const notes = [
      buildPubNotes(pub),
      aiState.response ? `\nParecer IA:\n${aiState.response.slice(0, 1200)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    setAiByPubId((prev) => ({
      ...prev,
      [pubKey]: { ...prev[pubKey], creating: true },
    }));

    try {
      const created = await api.createDeadline({
        title,
        dueDate,
        caseId: caseId || null,
        deadlineType,
        priority,
        status: 'pendente',
        notes,
      });
      setDeadlines((prev) => [created, ...prev]);
      setAiByPubId((prev) => ({
        ...prev,
        [pubKey]: { ...prev[pubKey], creating: false, created: true },
      }));
      toast.success(`Prazo "${title}" criado em ${formatDate(dueDate)}!`);
    } catch (err) {
      setAiByPubId((prev) => ({
        ...prev,
        [pubKey]: { ...prev[pubKey], creating: false },
      }));
      toast.error(err?.message || 'Erro ao aprovar e criar prazo.');
    }
  };

  // Calendário mensal
  const todayIso = getTodayIso();
  const calendarData = useMemo(() => {
    const { year, month } = calendarCursor;
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const byDate = new Map();
    for (const dl of filteredDeadlines) {
      const key = String(dl.dueDate || '').slice(0, 10);
      if (!key) continue;
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key).push(dl);
    }

    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i += 1) {
      cells.push({ empty: true, key: `empty-start-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = toIsoDate(year, month, day);
      cells.push({
        empty: false,
        key: iso,
        iso,
        day,
        isToday: iso === todayIso,
        items: byDate.get(iso) || [],
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ empty: true, key: `empty-end-${cells.length}` });
    }

    const monthLabel = new Date(year, month, 1).toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    });

    return { cells, monthLabel };
  }, [calendarCursor, filteredDeadlines, todayIso]);

  const shiftMonth = (delta) => {
    setCalendarCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const goToday = () => {
    const now = new Date();
    setCalendarCursor({ year: now.getFullYear(), month: now.getMonth() });
  };

  const totalDjenPages = Math.max(
    1,
    Math.ceil((djenResult.total || 0) / (djenResult.itensPorPagina || 15))
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Prazos &amp; Audiências</h1>
          <p className="page-subtitle flex items-center gap-2 flex-wrap">
            <span>{counts.pending} pendente{counts.pending === 1 ? '' : 's'}</span>
            <span>·</span>
            <span>{counts.completed} concluído{counts.completed === 1 ? '' : 's'}</span>
            {counts.fatalOrOverdue > 0 && (
              <span className="badge badge-red">
                {counts.fatalOrOverdue} fatal/atrasado{counts.fatalOrOverdue > 1 ? 's' : ''}
              </span>
            )}
          </p>
        </div>
        <div className="page-actions" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadData(true)}>
            Atualizar
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openCreateModal()}>
            + Novo Prazo
          </button>
        </div>
      </div>

      {/* Abas superiores: Agenda & Prazos | Intimações (DJEN / OAB) */}
      <div className="tabs mb-4" role="tablist" aria-label="Seções de prazos">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'agenda'}
          className={`tab ${activeTab === 'agenda' ? 'active' : ''}`}
          onClick={() => setActiveTab('agenda')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Icon name="calendar" size={14} />
          Agenda &amp; Prazos
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'djen'}
          className={`tab ${activeTab === 'djen' ? 'active' : ''}`}
          onClick={() => setActiveTab('djen')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Icon name="bell" size={14} />
          Intimações (DJEN / OAB)
          {djenResult.items.length > 0 && (
            <span className="badge badge-blue" style={{ padding: '1px 6px', fontSize: '0.7rem' }}>
              {djenResult.total || djenResult.items.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'agenda' ? (
        <>
          {error && (
            <div className="card mb-4" style={{ borderColor: 'rgba(239, 68, 68, 0.35)', background: 'var(--red-soft)' }}>
              <span className="text-sm text-red" style={{ fontWeight: 600 }}>{error}</span>
            </div>
          )}

          {/* Toolbar */}
          <div className="toolbar">
            <div className="toolbar-left">
              <div className="search-box" style={{ flex: '1 1 200px', minWidth: 0, maxWidth: '100%' }}>
                <span className="search-box-icon">
                  <Icon name="search" size={15} />
                </span>
                <input
                  type="search"
                  className="input"
                  placeholder="Buscar prazo, processo ou CNJ..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <select
                className="select"
                style={{ flex: '1 1 140px', maxWidth: '100%', minWidth: 0 }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filtrar por status"
              >
                <option value="pendente">Pendentes ({counts.pending})</option>
                <option value="concluido">Concluídos ({counts.completed})</option>
                <option value="todos">Todos ({counts.total})</option>
              </select>

              <select
                className="select"
                style={{ flex: '1 1 140px', maxWidth: '100%', minWidth: 0 }}
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                aria-label="Filtrar por prioridade"
              >
                <option value="">Todas prioridades</option>
                {PRIORITIES.map((p) => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
              </select>

              <select
                className="select"
                style={{ flex: '1 1 140px', maxWidth: '100%', minWidth: 0 }}
                value={responsibleFilter}
                onChange={(e) => setResponsibleFilter(e.target.value)}
                aria-label="Filtrar por responsável"
              >
                <option value="">Todos responsáveis</option>
                {team.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>

            <div className="toolbar-right">
              <div className="segmented" role="group" aria-label="Modo de visualização">
                <button
                  type="button"
                  className={`segmented-btn ${viewMode === 'list' ? 'active' : ''}`}
                  onClick={() => setViewMode('list')}
                >
                  Lista
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${viewMode === 'calendar' ? 'active' : ''}`}
                  onClick={() => setViewMode('calendar')}
                >
                  Calendário
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="loading-state">
              <span className="spinner" />
              <span>Carregando prazos...</span>
            </div>
          ) : viewMode === 'list' ? (
            filteredDeadlines.length === 0 ? (
              <div className="card">
                <div className="empty-state">
                  <strong>Nenhum prazo encontrado</strong>
                  <p>Altere os filtros de status/prioridade ou cadastre um novo prazo processual.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => openCreateModal()}>
                    + Novo Prazo
                  </button>
                </div>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Status / Urgência</th>
                      <th>Prazo</th>
                      <th>Processo Vinculado</th>
                      <th>Vencimento</th>
                      <th>Prioridade</th>
                      <th>Responsável</th>
                      <th style={{ textAlign: 'right' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDeadlines.map((dl) => {
                      const urgency = getUrgencyBadge(dl);
                      const pr = getPriorityMeta(dl.priority);
                      const isDone = dl.status === 'concluido';
                      const isBusy = togglingId === dl.id;
                      return (
                        <tr key={dl.id} style={{ opacity: isDone ? 0.72 : 1 }}>
                          <td>
                            <span className={`badge ${urgency.cls}`}>{urgency.label}</span>
                          </td>
                          <td>
                            <div
                              style={{
                                fontWeight: 700,
                                color: 'var(--text)',
                                textDecoration: isDone ? 'line-through' : 'none',
                              }}
                            >
                              {dl.title}
                            </div>
                            <div className="text-xs text-muted">
                              {DEADLINE_TYPES.find((t) => t.key === dl.deadlineType)?.label || dl.deadlineType || '—'}
                              {dl.notes ? ` · ${dl.notes.slice(0, 60)}${dl.notes.length > 60 ? '...' : ''}` : ''}
                            </div>
                          </td>
                          <td>
                            <div>{dl.caseTitle || '—'}</div>
                            {dl.cnjNumber && <div className="text-xs text-muted font-mono">{dl.cnjNumber}</div>}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--text)' }}>{formatDate(dl.dueDate)}</div>
                            <div className="text-xs text-muted">{isDone ? 'Finalizado' : getDaysLabel(dl.dueDate)}</div>
                          </td>
                          <td>
                            <span className={`badge ${pr.badge}`}>{pr.label}</span>
                          </td>
                          <td>{dl.responsibleName || '—'}</td>
                          <td style={{ textAlign: 'right' }}>
                            <div className="table-actions">
                              <button
                                type="button"
                                className={`btn btn-sm ${isDone ? 'btn-secondary' : 'btn-success'}`}
                                disabled={isBusy}
                                onClick={() => handleToggleDeadline(dl)}
                              >
                                {isBusy ? '...' : isDone ? 'Reabrir' : (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                    <Icon name="check" size={14} />
                                    Concluir
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openEditModal(dl)}
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => handleDeleteDeadline(dl)}
                              >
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
            )
          ) : (
            <div className="card" style={{ padding: 16, minWidth: 0, maxWidth: '100%' }}>
              <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => shiftMonth(-1)}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Icon name="arrowRight" size={14} style={{ transform: 'rotate(180deg)' }} />
                      Anterior
                    </span>
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={goToday}>
                    Hoje
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => shiftMonth(1)}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      Próximo
                      <Icon name="arrowRight" size={14} />
                    </span>
                  </button>
                </div>
                <h2 className="card-title" style={{ textTransform: 'capitalize' }}>
                  {calendarData.monthLabel}
                </h2>
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span className="badge badge-red">Fatal / Atrasado</span>
                  <span className="badge badge-amber">D-1 / D-2</span>
                  <span className="badge badge-blue">D-3..D-5</span>
                  <span className="badge badge-green">Concluído</span>
                </div>
              </div>

              <div style={{ overflowX: 'auto', maxWidth: '100%', WebkitOverflowScrolling: 'touch' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(7, minmax(115px, 1fr))',
                    gap: 6,
                    minWidth: 800,
                  }}
                >
                  {WEEKDAYS.map((wd) => (
                    <div
                      key={wd}
                      className="text-xs text-muted"
                      style={{
                        textAlign: 'center',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        padding: '6px 0',
                      }}
                    >
                      {wd}
                    </div>
                  ))}

                  {calendarData.cells.map((cell) => {
                    if (cell.empty) {
                      return (
                        <div
                          key={cell.key}
                          style={{
                            minHeight: 108,
                            borderRadius: 10,
                            background: 'var(--bg-elevated)',
                            opacity: 0.4,
                          }}
                        />
                      );
                    }

                    return (
                      <div
                        key={cell.key}
                        style={{
                          minHeight: 108,
                          borderRadius: 10,
                          padding: 7,
                          background: cell.isToday ? 'var(--primary-soft)' : 'var(--surface-2)',
                          border: cell.isToday ? '1px solid var(--primary)' : '1px solid var(--border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className="text-xs"
                            style={{
                              fontWeight: cell.isToday ? 800 : 600,
                              color: cell.isToday ? 'var(--primary)' : 'var(--text-soft)',
                            }}
                          >
                            {cell.day}
                          </span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0 6px', fontSize: '0.78rem', height: 20, border: 'none' }}
                            title={`Novo prazo em ${formatDate(cell.iso)}`}
                            onClick={() => openCreateModal(cell.iso)}
                          >
                            +
                          </button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {cell.items.map((dl) => {
                            const urg = getUrgencyBadge(dl);
                            return (
                              <button
                                key={dl.id}
                                type="button"
                                onClick={() => openEditModal(dl)}
                                className={`badge ${urg.cls}`}
                                style={{
                                  width: '100%',
                                  justifyContent: 'flex-start',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  cursor: 'pointer',
                                  borderRadius: 6,
                                  padding: '3px 6px',
                                  fontSize: '0.7rem',
                                  textDecoration: dl.status === 'concluido' ? 'line-through' : 'none',
                                }}
                                title={`${dl.title} — ${urg.label}`}
                              >
                                <span className="truncate">{dl.title}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        /* Aba: Intimações (DJEN / OAB) */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card" style={{ padding: 18 }}>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
              <div>
                <h2 className="card-title">Consultar Diário de Justiça Eletrônico Nacional (DJEN)</h2>
                <p className="text-xs text-muted" style={{ marginTop: 2 }}>
                  Busque publicações e intimações oficiais diretamente pela inscrição na OAB e transforme em prazos com IA.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleDjenSubmit}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 12,
                alignItems: 'end',
              }}
            >
              <div className="field" style={{ minWidth: 0 }}>
                <label className="label" htmlFor="djen-oab">Nº OAB *</label>
                <input
                  id="djen-oab"
                  type="text"
                  inputMode="numeric"
                  className="input font-mono"
                  placeholder="Ex.: 12345"
                  value={djenForm.numeroOab}
                  onChange={(e) =>
                    setDjenForm((prev) => ({
                      ...prev,
                      numeroOab: e.target.value.replace(/\D/g, ''),
                    }))
                  }
                  required
                />
              </div>

              <div className="field" style={{ minWidth: 0 }}>
                <label className="label" htmlFor="djen-uf">UF</label>
                <select
                  id="djen-uf"
                  className="select"
                  value={djenForm.ufOab}
                  onChange={(e) => setDjenForm((prev) => ({ ...prev, ufOab: e.target.value }))}
                >
                  {UF_OPTIONS.map((uf) => (
                    <option key={uf} value={uf}>{uf}</option>
                  ))}
                </select>
              </div>

              <div className="field" style={{ minWidth: 0 }}>
                <label className="label" htmlFor="djen-tribunal">Tribunal (opcional)</label>
                <input
                  id="djen-tribunal"
                  type="text"
                  list="djen-tribunal-list"
                  className="input"
                  placeholder="TJPE, TJSP, TRF5, TRT6..."
                  value={djenForm.siglaTribunal}
                  onChange={(e) =>
                    setDjenForm((prev) => ({
                      ...prev,
                      siglaTribunal: e.target.value.toUpperCase(),
                    }))
                  }
                />
                <datalist id="djen-tribunal-list">
                  {TRIBUNAL_SUGGESTIONS.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={djenLoading}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  minHeight: 40,
                  width: '100%',
                }}
              >
                {djenLoading ? (
                  <span className="spinner spinner-sm" />
                ) : (
                  <Icon name="search" size={15} />
                )}
                {djenLoading ? 'Buscando...' : 'Buscar no DJEN'}
              </button>
            </form>
          </div>

          {djenError && (
            <div className="card" style={{ borderColor: 'rgba(239, 68, 68, 0.35)', background: 'var(--red-soft)' }}>
              <span className="text-sm text-red" style={{ fontWeight: 600 }}>{djenError}</span>
            </div>
          )}

          {djenLoading ? (
            <div className="loading-state">
              <span className="spinner" />
              <span>Consultando intimações no DJEN...</span>
            </div>
          ) : !djenSearched ? (
            <div className="card">
              <div className="empty-state">
                <span className="empty-state-icon"><Icon name="bell" size={34} /></span>
                <strong>Pronto para consultar o DJEN</strong>
                <p>Informe o número da OAB, selecione a UF e clique em &ldquo;Buscar no DJEN&rdquo; para listar intimações recentes.</p>
              </div>
            </div>
          ) : djenResult.items.length === 0 ? (
            <div className="card">
              <div className="empty-state">
                <span className="empty-state-icon"><Icon name="fileText" size={34} /></span>
                <strong>Nenhuma intimação encontrada</strong>
                <p>Verifique o número da OAB, a UF ou remova o filtro de tribunal para ampliar a busca.</p>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs text-muted">
                  Exibindo {djenResult.items.length} de {djenResult.total} intimação(ões) · Página {djenResult.page} de {totalDjenPages}
                </span>
                {totalDjenPages > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={djenResult.page <= 1 || djenLoading}
                      onClick={() => runDjenSearch(djenResult.page - 1)}
                    >
                      Anterior
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={djenResult.page >= totalDjenPages || djenLoading}
                      onClick={() => runDjenSearch(djenResult.page + 1)}
                    >
                      Próxima
                    </button>
                  </div>
                )}
              </div>

              {djenResult.items.map((pub, idx) => {
                const pubKey = String(pub.id || `${pub.cnjNumber || 'pub'}-${idx}`);
                const fullText = String(pub.texto || '').trim();
                const isLong = fullText.length > 360;
                const isExpanded = expandedPubIds.has(pubKey);
                const visibleText = isLong && !isExpanded ? `${fullText.slice(0, 360)}...` : fullText;
                const aiState = aiByPubId[pubKey];
                const safeLink = isSafeHttpUrl(pub.link) ? pub.link : null;
                const lawyers = Array.isArray(pub.advogados) ? pub.advogados : [];

                return (
                  <article
                    key={pubKey}
                    className="card"
                    style={{
                      padding: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      minWidth: 0,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap" style={{ minWidth: 0 }}>
                        {pub.tribunal && <span className="badge badge-indigo">{pub.tribunal}</span>}
                        {pub.tipoComunicacao && <span className="badge badge-amber">{pub.tipoComunicacao}</span>}
                        {pub.dataDisponibilizacao && (
                          <span className="badge badge-gray" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Icon name="clock" size={12} />
                            {formatDate(pub.dataDisponibilizacao)}
                          </span>
                        )}
                        {pub.classe && <span className="badge badge-blue">{pub.classe}</span>}
                      </div>

                      {safeLink && (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-ghost btn-sm"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        >
                          <Icon name="externalLink" size={13} />
                          Ver no DJEN
                        </a>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                      <strong style={{ fontSize: '0.94rem', color: 'var(--text)', wordBreak: 'break-word' }}>
                        {pub.orgao || 'Órgão não informado'}
                      </strong>
                      {pub.cnjNumber && (
                        <span className="text-xs text-muted font-mono" style={{ wordBreak: 'break-all' }}>
                          CNJ: {pub.cnjNumber}
                        </span>
                      )}
                    </div>

                    {fullText && (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          background: 'var(--surface-2)',
                          border: '1px solid var(--border)',
                          fontSize: '0.84rem',
                          color: 'var(--text-soft)',
                          lineHeight: 1.55,
                          whiteSpace: 'pre-wrap',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {visibleText}
                        {isLong && (
                          <div style={{ marginTop: 8 }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '2px 8px', fontSize: '0.76rem' }}
                              onClick={() => toggleExpandPub(pubKey)}
                            >
                              {isExpanded ? 'Recolher teor' : 'Ver teor completo'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {lawyers.length > 0 && (
                      <div className="text-xs text-muted" style={{ overflowWrap: 'anywhere' }}>
                        <strong>Advogados:</strong>{' '}
                        {lawyers
                          .map((adv) => `${adv?.nome || ''}${adv?.oab ? ` (${adv.oab})` : ''}`.trim())
                          .filter(Boolean)
                          .join(', ')}
                      </div>
                    )}

                    {/* Parecer inline da IA */}
                    {aiState && (aiState.loading || aiState.response || aiState.error) && (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          background: aiState.error ? 'var(--red-soft)' : 'var(--primary-soft)',
                          border: aiState.error
                            ? '1px solid rgba(239, 68, 68, 0.35)'
                            : '1px solid var(--primary-border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            className="text-xs"
                            style={{
                              fontWeight: 700,
                              color: aiState.error ? 'var(--red)' : 'var(--primary)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <Icon name={aiState.error ? 'alertTriangle' : 'sparkles'} size={14} />
                            {aiState.loading
                              ? 'Analisando intimação com IA...'
                              : aiState.error
                              ? 'Falha na análise de IA'
                              : 'Parecer LegalHub IA'}
                          </span>
                          {aiState.suggestedDeadline?.dueDate && !aiState.loading && !aiState.error && (
                            <span className="badge badge-amber">
                              Sugestão: {formatDate(aiState.suggestedDeadline.dueDate)}
                            </span>
                          )}
                        </div>

                        {aiState.loading ? (
                          <div className="flex items-center gap-2 text-xs text-soft">
                            <span className="spinner spinner-sm" />
                            <span>Extraindo providências e prazo legal...</span>
                          </div>
                        ) : aiState.error ? (
                          <span className="text-xs text-red">{aiState.error}</span>
                        ) : (
                          <>
                            <div
                              className="text-sm text-soft"
                              style={{
                                whiteSpace: 'pre-wrap',
                                lineHeight: 1.55,
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {aiState.response}
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              {aiState.created ? (
                                <span
                                  className="badge badge-green"
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                                >
                                  <Icon name="checkCircle" size={13} />
                                  Prazo aprovado e salvo na agenda
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-success btn-sm"
                                  disabled={aiState.creating}
                                  onClick={() => handleApproveAiDeadline(pub, pubKey)}
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                >
                                  <Icon name="check" size={14} />
                                  {aiState.creating ? 'Criando prazo...' : 'Aprovar e criar prazo'}
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2 flex-wrap" style={{ paddingTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={Boolean(aiState?.loading)}
                        onClick={() => handleSummarizeWithAi(pub, pubKey)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <Icon name="sparkles" size={14} />
                        {aiState?.loading ? 'Resumindo...' : 'Resumir com IA'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleOpenDeadlineFromPub(pub)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <Icon name="plus" size={14} />
                        Criar Prazo
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal Novo / Editar Prazo */}
      {modalOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="deadline-modal-title">
            <div className="modal-header">
              <h2 className="modal-title" id="deadline-modal-title">
                {editingDeadline ? 'Editar Prazo' : 'Novo Prazo'}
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
            <form onSubmit={handleSaveDeadline} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label className="label" htmlFor="dl-title">Título do Prazo *</label>
                    <input
                      id="dl-title"
                      className="input"
                      required
                      placeholder="Ex.: Protocolar Contestação / Audiência de Instrução"
                      value={form.title}
                      onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    />
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="dl-due">Data de Vencimento *</label>
                      <input
                        id="dl-due"
                        type="date"
                        className="input"
                        required
                        value={form.dueDate}
                        onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                      />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="dl-type">Tipo</label>
                      <select
                        id="dl-type"
                        className="select"
                        value={form.deadlineType}
                        onChange={(e) => setForm((f) => ({ ...f, deadlineType: e.target.value }))}
                      >
                        {DEADLINE_TYPES.map((t) => (
                          <option key={t.key} value={t.key}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="dl-case">Processo Vinculado</label>
                    <select
                      id="dl-case"
                      className="select"
                      value={form.caseId}
                      onChange={(e) => setForm((f) => ({ ...f, caseId: e.target.value }))}
                    >
                      <option value="">Sem processo vinculado</option>
                      {cases.map((cs) => (
                        <option key={cs.id} value={cs.id}>
                          {cs.title}{cs.cnjNumber ? ` (${cs.cnjNumber})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="dl-priority">Prioridade</label>
                      <select
                        id="dl-priority"
                        className="select"
                        value={form.priority}
                        onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p.key} value={p.key}>{p.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="dl-resp">Responsável</label>
                      <select
                        id="dl-resp"
                        className="select"
                        value={form.responsibleId}
                        onChange={(e) => setForm((f) => ({ ...f, responsibleId: e.target.value }))}
                      >
                        <option value="">Responsável automático</option>
                        {team.map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {editingDeadline && (
                    <div className="field">
                      <label className="label" htmlFor="dl-status">Status</label>
                      <select
                        id="dl-status"
                        className="select"
                        value={form.status}
                        onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                      >
                        <option value="pendente">Pendente</option>
                        <option value="concluido">Concluído</option>
                      </select>
                    </div>
                  )}

                  <div className="field">
                    <label className="label" htmlFor="dl-notes">Observações</label>
                    <textarea
                      id="dl-notes"
                      className="textarea"
                      placeholder="Instruções, documentos necessários, link da sala de audiência..."
                      value={form.notes}
                      onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer" style={{ justifyContent: editingDeadline ? 'space-between' : 'flex-end', flexWrap: 'wrap', gap: 8 }}>
                {editingDeadline && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      className={`btn btn-sm ${editingDeadline.status === 'concluido' ? 'btn-secondary' : 'btn-success'}`}
                      disabled={togglingId === editingDeadline.id}
                      onClick={() => handleToggleDeadline(editingDeadline)}
                    >
                      {editingDeadline.status === 'concluido' ? 'Reabrir' : (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Icon name="check" size={14} />
                          Concluir
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDeleteDeadline(editingDeadline)}
                    >
                      Excluir
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving ? 'Salvando...' : editingDeadline ? 'Salvar Alterações' : 'Cadastrar Prazo'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
