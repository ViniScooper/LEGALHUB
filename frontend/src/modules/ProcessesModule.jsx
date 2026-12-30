import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, formatCurrency, formatDate, formatDateTime } from '../services/api';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const CASE_STAGES = [
  { key: 'distribuicao', label: 'Distribuição', badge: 'badge-blue' },
  { key: 'citacao', label: 'Citação', badge: 'badge-purple' },
  { key: 'instrucao', label: 'Instrução', badge: 'badge-indigo' },
  { key: 'sentenca', label: 'Sentença', badge: 'badge-amber' },
  { key: 'recurso', label: 'Recurso', badge: 'badge-red' },
  { key: 'arquivado', label: 'Arquivado', badge: 'badge-green' },
];

const AREAS = ['Trabalhista', 'Cível', 'Previdenciário', 'Empresarial', 'Tributário', 'Família'];

const PRIORITIES = [
  { key: 'urgente', label: 'Urgente', badge: 'badge-red' },
  { key: 'alta', label: 'Alta', badge: 'badge-amber' },
  { key: 'media', label: 'Média', badge: 'badge-blue' },
  { key: 'baixa', label: 'Baixa', badge: 'badge-gray' },
];

const TIMELINE_TYPES = [
  { key: 'andamento', label: 'Andamento' },
  { key: 'protocolo', label: 'Protocolo' },
  { key: 'despacho', label: 'Despacho' },
  { key: 'audiencia', label: 'Audiência' },
  { key: 'sentenca', label: 'Sentença' },
  { key: 'recurso', label: 'Recurso' },
  { key: 'publicacao', label: 'Publicação' },
];

const EMPTY_CASE_FORM = {
  title: '',
  cnjNumber: '',
  clientId: '',
  responsibleId: '',
  area: 'Cível',
  court: '',
  stage: 'distribuicao',
  priority: 'media',
  caseValue: '',
  notes: '',
};

const EMPTY_TIMELINE_FORM = {
  title: '',
  type: 'andamento',
  date: '',
  description: '',
};

function toArray(res) {
  return Array.isArray(res) ? res : res?.items || [];
}

function getStageMeta(stageKey) {
  return CASE_STAGES.find((s) => s.key === stageKey) || { key: stageKey, label: stageKey || '—', badge: 'badge-gray' };
}

function getPriorityMeta(priorityKey) {
  return PRIORITIES.find((p) => p.key === priorityKey) || { key: priorityKey, label: priorityKey || '—', badge: 'badge-gray' };
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

async function copyTextToClipboard(text) {
  if (navigator?.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback abaixo
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

function buildTrackUrl(token) {
  return `${window.location.origin}/acompanhar/${token}`;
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

export default function ProcessesModule() {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [cases, setCases] = useState([]);
  const [clients, setClients] = useState([]);
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewMode, setViewMode] = useState('kanban');
  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCase, setEditingCase] = useState(null);
  const [form, setForm] = useState(EMPTY_CASE_FORM);
  const [saving, setSaving] = useState(false);

  const [lookingUpCnj, setLookingUpCnj] = useState(false);
  const [importedTimeline, setImportedTimeline] = useState([]);
  const [importedCnjMeta, setImportedCnjMeta] = useState(null);

  const [selectedCase, setSelectedCase] = useState(null);
  const [timelineForm, setTimelineForm] = useState(() => ({
    ...EMPTY_TIMELINE_FORM,
    date: new Date().toISOString().slice(0, 10),
  }));
  const [addingTimeline, setAddingTimeline] = useState(false);
  const [movingId, setMovingId] = useState(null);
  const [sharingToken, setSharingToken] = useState(false);
  const [syncingCaseId, setSyncingCaseId] = useState(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [casesRes, clientsRes, teamRes] = await Promise.all([
        api.getCases(),
        api.getClients(),
        api.getTeam().catch(() => []),
      ]);
      const list = toArray(casesRes);
      setCases(list);
      setClients(toArray(clientsRes));
      setTeam(toArray(teamRes));
      setSelectedCase((prev) => (prev ? list.find((c) => c.id === prev.id) || null : null));
    } catch (err) {
      const msg = err?.message || 'Erro ao carregar processos.';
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
      setEditingCase(null);
      setForm(EMPTY_CASE_FORM);
      setImportedTimeline([]);
      setImportedCnjMeta(null);
      setModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('novo');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Fechar modal/drawer com Escape
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (modalOpen) setModalOpen(false);
        else if (selectedCase) setSelectedCase(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, selectedCase]);

  const filteredCases = useMemo(() => {
    const q = normalizeText(search);
    return cases.filter((item) => {
      if (areaFilter && normalizeText(item.area) !== normalizeText(areaFilter)) return false;
      if (priorityFilter && item.priority !== priorityFilter) return false;
      if (q) {
        const hay = [item.title, item.cnjNumber, item.clientName, item.court, item.responsibleName, item.area]
          .map(normalizeText)
          .join(' ');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cases, search, areaFilter, priorityFilter]);

  const openCreateModal = () => {
    setEditingCase(null);
    setForm(EMPTY_CASE_FORM);
    setImportedTimeline([]);
    setImportedCnjMeta(null);
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingCase(item);
    setForm({
      title: item.title || '',
      cnjNumber: item.cnjNumber || '',
      clientId: item.clientId || '',
      responsibleId: item.responsibleId || '',
      area: item.area || 'Cível',
      court: item.court || '',
      stage: item.stage || 'distribuicao',
      priority: item.priority || 'media',
      caseValue: item.caseValue !== undefined && item.caseValue !== null ? String(item.caseValue) : '',
      notes: item.notes || '',
    });
    setImportedTimeline([]);
    setImportedCnjMeta(null);
    setModalOpen(true);
  };

  const handleLookupCnj = async () => {
    const rawCnj = form.cnjNumber.trim();
    if (!rawCnj) {
      toast.error('Informe o número CNJ antes de buscar.');
      return;
    }

    setLookingUpCnj(true);
    try {
      const data = await api.lookupCnj(rawCnj);
      if (!data?.found) {
        setImportedTimeline([]);
        setImportedCnjMeta(null);
        toast.info(data?.message || 'Processo não localizado na base pública do DataJud.');
        return;
      }

      const movements = Array.isArray(data.movements) ? data.movements : [];
      const tribunalLabel = String(data.tribunalAlias || '').trim().toUpperCase();
      const matchedArea = AREAS.find(
        (areaOption) => normalizeText(areaOption) === normalizeText(data.areaGuess)
      );

      let nextTitle = form.title;
      if (data.titleSuggested) {
        if (!form.title.trim()) {
          nextTitle = data.titleSuggested;
        } else if (form.title.trim() !== data.titleSuggested.trim()) {
          const replace = window.confirm(
            `Deseja substituir o título atual pela sugestão do CNJ?\n\nSugestão: "${data.titleSuggested}"`
          );
          if (replace) nextTitle = data.titleSuggested;
        }
      }

      setForm((prev) => ({
        ...prev,
        cnjNumber: data.cnjFormatted || prev.cnjNumber,
        title: nextTitle,
        court: data.court || prev.court,
        area: matchedArea || prev.area,
      }));

      setImportedTimeline(movements);
      setImportedCnjMeta({
        count: movements.length,
        tribunal: tribunalLabel || data.court || 'DataJud',
      });

      if (movements.length > 0) {
        toast.success(
          `Dados importados do DataJud${tribunalLabel ? ` (${tribunalLabel})` : ''}: ${movements.length} movimentaç${movements.length === 1 ? 'ão encontrada' : 'ões encontradas'}.`
        );
      } else {
        toast.success(
          `Dados básicos importados do DataJud${tribunalLabel ? ` (${tribunalLabel})` : ''}.`
        );
      }
    } catch (err) {
      toast.error(err?.message || 'Erro ao consultar o processo no DataJud.');
    } finally {
      setLookingUpCnj(false);
    }
  };

  const handleSyncCaseCnj = async (caseItem) => {
    if (!caseItem?.id || !caseItem?.cnjNumber || syncingCaseId === caseItem.id) return;
    setSyncingCaseId(caseItem.id);
    try {
      const res = await api.syncCaseCnj(caseItem.id);
      if (res?.found) {
        const nextTimeline = Array.isArray(res.timeline)
          ? res.timeline
          : Array.isArray(caseItem.timeline)
          ? caseItem.timeline
          : [];
        const nextCourt = res.court || caseItem.court;
        const updatedAt = new Date().toISOString();

        setCases((prev) =>
          prev.map((c) =>
            c.id === caseItem.id
              ? { ...c, timeline: nextTimeline, court: nextCourt, updatedAt }
              : c
          )
        );
        setSelectedCase((prev) =>
          prev && prev.id === caseItem.id
            ? { ...prev, timeline: nextTimeline, court: nextCourt, updatedAt }
            : prev
        );

        toast.success(
          res.message ||
            (res.addedCount > 0
              ? `${res.addedCount} movimentação(ões) sincronizada(s) do CNJ.`
              : 'Processo já está atualizado com o CNJ.')
        );
      } else {
        toast.info(res?.message || 'Nenhuma movimentação encontrada para este CNJ no DataJud.');
      }
    } catch (err) {
      toast.error(err?.message || 'Erro ao sincronizar movimentações no CNJ.');
    } finally {
      setSyncingCaseId(null);
    }
  };

  const handleSaveCase = async (e) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) {
      toast.error('Informe o título do processo.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title,
        cnjNumber: form.cnjNumber.trim() || null,
        clientId: form.clientId || null,
        responsibleId: form.responsibleId || null,
        area: form.area || null,
        court: form.court.trim() || null,
        stage: form.stage || 'distribuicao',
        priority: form.priority || 'media',
        caseValue: form.caseValue === '' ? 0 : Number(form.caseValue),
        notes: form.notes.trim(),
      };

      if (editingCase) {
        const updated = await api.updateCase(editingCase.id, payload);
        setCases((prev) => prev.map((c) => (c.id === editingCase.id ? updated : c)));
        if (selectedCase?.id === editingCase.id) setSelectedCase(updated);
        toast.success('Processo atualizado com sucesso!');
      } else {
        const createPayload =
          importedTimeline.length > 0 ? { ...payload, timeline: importedTimeline } : payload;
        const created = await api.createCase(createPayload);
        setCases((prev) => [created, ...prev]);
        toast.success('Processo cadastrado com sucesso!');
      }
      setImportedTimeline([]);
      setImportedCnjMeta(null);
      setModalOpen(false);
    } catch (err) {
      toast.error(err?.message || 'Erro ao salvar processo.');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStage = async (item, targetStage) => {
    if (!item || item.stage === targetStage || movingId === item.id) return;
    setMovingId(item.id);
    try {
      const updated = await api.updateCase(item.id, { stage: targetStage });
      setCases((prev) => prev.map((c) => (c.id === item.id ? updated : c)));
      if (selectedCase?.id === item.id) setSelectedCase(updated);
      toast.success(`Fase alterada para "${getStageMeta(targetStage).label}".`);
    } catch (err) {
      toast.error(err?.message || 'Erro ao mover fase do processo.');
    } finally {
      setMovingId(null);
    }
  };

  const handleDeleteCase = async (item) => {
    if (!item?.id) return;
    const confirmed = window.confirm(`Deseja realmente excluir o processo "${item.title}"?`);
    if (!confirmed) return;

    try {
      await api.deleteCase(item.id);
      setCases((prev) => prev.filter((c) => c.id !== item.id));
      if (selectedCase?.id === item.id) setSelectedCase(null);
      toast.success('Processo excluído.');
    } catch (err) {
      toast.error(err?.message || 'Erro ao excluir processo.');
    }
  };

  const handleAddTimeline = async (e) => {
    e.preventDefault();
    if (!selectedCase) return;
    const title = timelineForm.title.trim();
    if (!title) {
      toast.error('Informe o título do andamento.');
      return;
    }

    setAddingTimeline(true);
    try {
      const res = await api.addCaseTimeline(selectedCase.id, {
        title,
        type: timelineForm.type || 'andamento',
        date: timelineForm.date || new Date().toISOString().slice(0, 10),
        description: timelineForm.description.trim(),
      });
      const nextTimeline = Array.isArray(res?.timeline)
        ? res.timeline
        : [...(Array.isArray(selectedCase.timeline) ? selectedCase.timeline : []), res?.entry].filter(Boolean);

      const updatedCase = { ...selectedCase, timeline: nextTimeline, updatedAt: new Date().toISOString() };
      setSelectedCase(updatedCase);
      setCases((prev) => prev.map((c) => (c.id === selectedCase.id ? updatedCase : c)));
      setTimelineForm({
        ...EMPTY_TIMELINE_FORM,
        date: new Date().toISOString().slice(0, 10),
      });
      toast.success('Andamento adicionado à linha do tempo!');
    } catch (err) {
      toast.error(err?.message || 'Erro ao registrar andamento.');
    } finally {
      setAddingTimeline(false);
    }
  };

  const ensureShareToken = async (caseItem) => {
    if (!caseItem?.id) return null;
    if (caseItem.publicToken) return caseItem.publicToken;

    setSharingToken(true);
    try {
      const res = await api.generateCaseShareToken(caseItem.id);
      const token = res?.token;
      if (!token) throw new Error('Token de compartilhamento não retornado pelo servidor.');

      setCases((prev) =>
        prev.map((c) => (c.id === caseItem.id ? { ...c, publicToken: token } : c))
      );
      setSelectedCase((prev) =>
        prev && prev.id === caseItem.id ? { ...prev, publicToken: token } : prev
      );
      return token;
    } catch (err) {
      toast.error(err?.message || 'Erro ao gerar link do Portal do Cliente.');
      return null;
    } finally {
      setSharingToken(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!selectedCase) return;
    const token = await ensureShareToken(selectedCase);
    if (!token) return;
    const url = buildTrackUrl(token);
    const copied = await copyTextToClipboard(url);
    if (copied) {
      toast.success('Link do Portal do Cliente copiado!');
    } else {
      toast.info(`Copie o link manualmente: ${url}`);
    }
  };

  const handleOpenSharePortal = async () => {
    if (!selectedCase) return;
    const token = await ensureShareToken(selectedCase);
    if (!token) return;
    window.open(buildTrackUrl(token), '_blank', 'noopener,noreferrer');
  };

  const handleSendShareWhatsApp = async () => {
    if (!selectedCase) return;
    const token = await ensureShareToken(selectedCase);
    if (!token) return;

    const url = buildTrackUrl(token);
    const clientObj = clients.find((cl) => cl.id === selectedCase.clientId);
    const phone = normalizeWhatsAppPhone(clientObj?.phone || clientObj?.whatsapp);
    const greeting = selectedCase.clientName ? `Olá, ${selectedCase.clientName}!` : 'Olá!';
    const cnjPart = selectedCase.cnjNumber ? ` (CNJ: ${selectedCase.cnjNumber})` : '';
    const message = `${greeting} Você pode acompanhar o andamento do seu processo "${selectedCase.title}"${cnjPart} sem precisar de login pelo nosso Portal do Cliente:\n\n${url}`;
    const waBase = phone ? `https://wa.me/${phone}` : 'https://wa.me/';
    window.open(`${waBase}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  const sortedTimeline = useMemo(() => {
    const raw = Array.isArray(selectedCase?.timeline) ? selectedCase.timeline : [];
    return [...raw].reverse();
  }, [selectedCase?.timeline]);

  const currentShareUrl = selectedCase?.publicToken ? buildTrackUrl(selectedCase.publicToken) : '';
  const isSyncingSelected = Boolean(selectedCase && syncingCaseId === selectedCase.id);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Processos</h1>
          <p className="page-subtitle">
            {filteredCases.length} de {cases.length} processo{cases.length === 1 ? '' : 's'} na carteira
          </p>
        </div>
        <div className="page-actions" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadData(true)}>
            Atualizar
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
            + Novo Processo
          </button>
        </div>
      </div>

      {error && (
        <div className="card mb-4" style={{ borderColor: 'rgba(239, 68, 68, 0.35)', background: 'var(--red-soft)' }}>
          <span className="text-sm text-red" style={{ fontWeight: 600 }}>{error}</span>
        </div>
      )}

      {/* Filtros e Toggle Tabela/Kanban */}
      <div className="toolbar">
        <div className="toolbar-left">
          <div className="search-box" style={{ flex: '1 1 200px', minWidth: 0, maxWidth: '100%' }}>
            <span className="search-box-icon">
              <Icon name="search" size={15} />
            </span>
            <input
              type="search"
              className="input"
              placeholder="Buscar CNJ, título ou cliente..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="select"
            style={{ flex: '1 1 140px', maxWidth: '100%', minWidth: 0 }}
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            aria-label="Filtrar por área"
          >
            <option value="">Todas as áreas</option>
            {AREAS.map((area) => (
              <option key={area} value={area}>{area}</option>
            ))}
          </select>

          <select
            className="select"
            style={{ flex: '1 1 140px', maxWidth: '100%', minWidth: 0 }}
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Filtrar por prioridade"
          >
            <option value="">Todas as prioridades</option>
            {PRIORITIES.map((p) => (
              <option key={p.key} value={p.key}>{p.label}</option>
            ))}
          </select>
        </div>

        <div className="toolbar-right">
          <div className="segmented" role="group" aria-label="Modo de visualização">
            <button
              type="button"
              className={`segmented-btn ${viewMode === 'kanban' ? 'active' : ''}`}
              onClick={() => setViewMode('kanban')}
            >
              Kanban
            </button>
            <button
              type="button"
              className={`segmented-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => setViewMode('table')}
            >
              Tabela
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="loading-state">
          <span className="spinner" />
          <span>Carregando processos...</span>
        </div>
      ) : filteredCases.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <strong>Nenhum processo encontrado</strong>
            <p>Ajuste os filtros de busca ou cadastre um novo processo para iniciar a gestão.</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
              + Novo Processo
            </button>
          </div>
        </div>
      ) : viewMode === 'table' ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Processo / CNJ</th>
                <th>Cliente</th>
                <th>Área / Tribunal</th>
                <th>Fase</th>
                <th>Prioridade</th>
                <th>Valor da Causa</th>
                <th>Responsável</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredCases.map((item) => {
                const pr = getPriorityMeta(item.priority);
                return (
                  <tr
                    key={item.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedCase(item)}
                  >
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--text)' }}>{item.title}</div>
                      <div className="text-xs text-muted font-mono">{item.cnjNumber || 'Sem CNJ'}</div>
                    </td>
                    <td>{item.clientName || '—'}</td>
                    <td>
                      <div>{item.area || '—'}</div>
                      <div className="text-xs text-muted">{item.court || ''}</div>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <select
                        className="select"
                        style={{ padding: '5px 8px', fontSize: '0.8rem', minWidth: 130 }}
                        value={item.stage}
                        disabled={movingId === item.id}
                        onChange={(e) => handleMoveStage(item, e.target.value)}
                      >
                        {CASE_STAGES.map((st) => (
                          <option key={st.key} value={st.key}>{st.label}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <span className={`badge ${pr.badge}`}>{pr.label}</span>
                    </td>
                    <td style={{ fontWeight: 600, color: 'var(--text)' }}>
                      {formatCurrency(item.caseValue)}
                    </td>
                    <td>{item.responsibleName || '—'}</td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setSelectedCase(item)}
                        >
                          Dossiê
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openEditModal(item)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteCase(item)}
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
      ) : (
        <div className="kanban-board">
          {CASE_STAGES.map((stage, stageIdx) => {
            const itemsInStage = filteredCases.filter((c) => c.stage === stage.key);
            return (
              <div className="kanban-col" key={stage.key}>
                <div className="kanban-col-header">
                  <span className="flex items-center gap-2">
                    <span className={`badge ${stage.badge}`} style={{ padding: '2px 7px' }}>
                      {stage.label}
                    </span>
                  </span>
                  <span className="kanban-col-count">{itemsInStage.length}</span>
                </div>
                <div className="kanban-cards">
                  {itemsInStage.length === 0 ? (
                    <div className="text-xs text-muted" style={{ textAlign: 'center', padding: '18px 8px' }}>
                      Nenhum processo nesta fase
                    </div>
                  ) : (
                    itemsInStage.map((item) => {
                      const pr = getPriorityMeta(item.priority);
                      return (
                        <div
                          key={item.id}
                          className="kanban-card"
                          onClick={() => setSelectedCase(item)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`badge ${pr.badge}`}>{pr.label}</span>
                            {item.area && <span className="text-xs text-muted">{item.area}</span>}
                          </div>
                          <div className="kanban-card-title">{item.title}</div>
                          {item.cnjNumber && (
                            <div className="text-xs text-muted font-mono truncate">{item.cnjNumber}</div>
                          )}
                          <div className="kanban-card-meta">
                            <span className="truncate" style={{ minWidth: 0 }}>{item.clientName || 'Sem cliente'}</span>
                            <strong style={{ color: 'var(--text)' }}>{formatCurrency(item.caseValue)}</strong>
                          </div>
                          <div className="text-xs text-muted truncate">
                            Resp.: {item.responsibleName || '—'}
                          </div>
                          <div
                            className="flex items-center justify-between gap-1 kanban-card-actions"
                            style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              title="Fase anterior"
                              disabled={stageIdx === 0 || movingId === item.id}
                              onClick={() => handleMoveStage(item, CASE_STAGES[stageIdx - 1].key)}
                            >
                              <Icon name="arrowRight" size={15} style={{ transform: 'rotate(180deg)' }} />
                            </button>
                            <select
                              className="select"
                              style={{ padding: '4px 6px', fontSize: '0.74rem', flex: 1, minWidth: 0 }}
                              value={item.stage}
                              disabled={movingId === item.id}
                              onChange={(e) => handleMoveStage(item, e.target.value)}
                              aria-label="Mover processo de fase"
                            >
                              {CASE_STAGES.map((st) => (
                                <option key={st.key} value={st.key}>{st.label}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              title="Próxima fase"
                              disabled={stageIdx === CASE_STAGES.length - 1 || movingId === item.id}
                              onClick={() => handleMoveStage(item, CASE_STAGES[stageIdx + 1].key)}
                            >
                              <Icon name="arrowRight" size={15} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-out Drawer: Dossiê Completo + Linha do Tempo */}
      {selectedCase && (
        <div
          className="drawer-backdrop"
          onClick={(e) => e.target === e.currentTarget && setSelectedCase(null)}
        >
          <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="case-drawer-title">
            <div className="drawer-header">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="flex items-center gap-2 flex-wrap" style={{ marginBottom: 4 }}>
                  <span className={`badge ${getStageMeta(selectedCase.stage).badge}`}>
                    {getStageMeta(selectedCase.stage).label}
                  </span>
                  <span className={`badge ${getPriorityMeta(selectedCase.priority).badge}`}>
                    {getPriorityMeta(selectedCase.priority).label}
                  </span>
                </div>
                <h2 className="modal-title" id="case-drawer-title" style={{ wordBreak: 'break-word' }}>
                  {selectedCase.title}
                </h2>
                <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 4 }}>
                  <span className="text-xs text-muted font-mono">
                    {selectedCase.cnjNumber || 'Sem número CNJ'}
                  </span>
                  {selectedCase.cnjNumber && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={isSyncingSelected}
                      onClick={() => handleSyncCaseCnj(selectedCase)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '3px 9px',
                        fontSize: '0.75rem',
                      }}
                    >
                      {isSyncingSelected ? (
                        <span className="spinner spinner-sm" />
                      ) : (
                        <Icon name="zap" size={13} />
                      )}
                      {isSyncingSelected ? 'Sincronizando...' : 'Sincronizar no CNJ'}
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-label="Fechar dossiê"
                onClick={() => setSelectedCase(null)}
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            <div className="drawer-body">
              <div className="grid-2 mb-4" style={{ gap: 10 }}>
                <div style={{ padding: 12, borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                  <div className="text-xs text-muted">Valor da Causa</div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--text)' }}>
                    {formatCurrency(selectedCase.caseValue)}
                  </div>
                </div>
                <div style={{ padding: 12, borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                  <div className="text-xs text-muted">Mover Fase</div>
                  <select
                    className="select"
                    style={{ padding: '4px 8px', fontSize: '0.82rem', marginTop: 4 }}
                    value={selectedCase.stage}
                    disabled={movingId === selectedCase.id}
                    onChange={(e) => handleMoveStage(selectedCase, e.target.value)}
                  >
                    {CASE_STAGES.map((st) => (
                      <option key={st.key} value={st.key}>{st.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Card: Portal do Cliente (Sem Login) */}
              <div
                className="mb-4"
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--primary-soft)',
                  border: '1px solid var(--primary-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Icon name="shield" size={16} className="text-primary" />
                    <strong style={{ fontSize: '0.88rem', color: 'var(--text)' }}>
                      Portal do Cliente (Sem Login)
                    </strong>
                  </div>
                  {selectedCase.publicToken && (
                    <span className="badge badge-green" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                      Link ativo
                    </span>
                  )}
                </div>

                <p className="text-xs text-soft" style={{ margin: 0 }}>
                  Compartilhe um link seguro para que o cliente acompanhe fases, documentos pendentes e andamentos em tempo real.
                </p>

                {currentShareUrl && (
                  <div
                    className="font-mono text-xs truncate"
                    style={{
                      padding: '7px 10px',
                      borderRadius: 8,
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      color: 'var(--text-soft)',
                    }}
                    title={currentShareUrl}
                  >
                    {currentShareUrl}
                  </div>
                )}

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={sharingToken}
                    onClick={handleCopyShareLink}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <Icon name={selectedCase.publicToken ? 'copy' : 'link'} size={14} />
                    {sharingToken
                      ? 'Gerando...'
                      : selectedCase.publicToken
                      ? 'Copiar Link'
                      : 'Gerar / Copiar Link'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={sharingToken}
                    onClick={handleOpenSharePortal}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <Icon name="externalLink" size={14} />
                    Abrir Portal
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={sharingToken}
                    onClick={handleSendShareWhatsApp}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      borderColor: 'color-mix(in srgb, var(--green) 42%, var(--border))',
                      color: 'var(--green)',
                    }}
                  >
                    <Icon name="messageSquare" size={14} />
                    Enviar no WhatsApp
                  </button>
                </div>
              </div>

              <div className="grid-2 mb-4" style={{ gap: 12, fontSize: '0.85rem' }}>
                <div>
                  <div className="text-xs text-muted">Cliente</div>
                  <div style={{ fontWeight: 600, color: 'var(--text)' }}>{selectedCase.clientName || 'Não vinculado'}</div>
                </div>
                <div>
                  <div className="text-xs text-muted">Responsável</div>
                  <div style={{ fontWeight: 600, color: 'var(--text)' }}>{selectedCase.responsibleName || '—'}</div>
                </div>
                <div>
                  <div className="text-xs text-muted">Área</div>
                  <div style={{ fontWeight: 600, color: 'var(--text)' }}>{selectedCase.area || '—'}</div>
                </div>
                <div>
                  <div className="text-xs text-muted">Tribunal / Vara</div>
                  <div style={{ fontWeight: 600, color: 'var(--text)' }}>{selectedCase.court || '—'}</div>
                </div>
                <div>
                  <div className="text-xs text-muted">Cadastrado em</div>
                  <div className="text-soft">{formatDateTime(selectedCase.createdAt)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted">Última atualização</div>
                  <div className="text-soft">{formatDateTime(selectedCase.updatedAt)}</div>
                </div>
              </div>

              <div className="mb-4">
                <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: 4 }}>
                  Notas do Processo
                </div>
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    fontSize: '0.86rem',
                    color: selectedCase.notes ? 'var(--text-soft)' : 'var(--muted)',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {selectedCase.notes || 'Nenhuma nota registrada.'}
                </div>
              </div>

              <hr className="divider" />

              {/* Formulário inline: novo andamento */}
              <div className="mb-4">
                <h3 className="card-title mb-2">Adicionar Andamento</h3>
                <form
                  onSubmit={handleAddTimeline}
                  className="form-grid"
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="field">
                    <label className="label" htmlFor="tl-title">Título *</label>
                    <input
                      id="tl-title"
                      className="input"
                      required
                      placeholder="Ex.: Juntada de petição inicial / Audiência marcada"
                      value={timelineForm.title}
                      onChange={(e) => setTimelineForm((f) => ({ ...f, title: e.target.value }))}
                    />
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="tl-type">Tipo</label>
                      <select
                        id="tl-type"
                        className="select"
                        value={timelineForm.type}
                        onChange={(e) => setTimelineForm((f) => ({ ...f, type: e.target.value }))}
                      >
                        {TIMELINE_TYPES.map((t) => (
                          <option key={t.key} value={t.key}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="tl-date">Data</label>
                      <input
                        id="tl-date"
                        type="date"
                        className="input"
                        value={timelineForm.date}
                        onChange={(e) => setTimelineForm((f) => ({ ...f, date: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="tl-desc">Descrição</label>
                    <textarea
                      id="tl-desc"
                      className="textarea"
                      style={{ minHeight: 72 }}
                      placeholder="Detalhes do andamento processual..."
                      value={timelineForm.description}
                      onChange={(e) => setTimelineForm((f) => ({ ...f, description: e.target.value }))}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={addingTimeline}>
                    {addingTimeline ? 'Registrando...' : '+ Registrar Andamento'}
                  </button>
                </form>
              </div>

              {/* Linha do Tempo */}
              <div>
                <h3 className="card-title mb-3">
                  Linha do Tempo ({sortedTimeline.length})
                </h3>
                {sortedTimeline.length === 0 ? (
                  <p className="text-sm text-muted">Nenhum andamento registrado ainda.</p>
                ) : (
                  <div className="timeline">
                    {sortedTimeline.map((entry, idx) => (
                      <div className="timeline-item" key={entry.id || `${entry.date}-${idx}`}>
                        <span className="timeline-dot" />
                        <div className="timeline-content">
                          <div className="flex items-center gap-2 flex-wrap">
                            <strong>{entry.title}</strong>
                            {entry.type && (
                              <span className="badge badge-indigo" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                                {TIMELINE_TYPES.find((t) => t.key === entry.type)?.label || entry.type}
                              </span>
                            )}
                          </div>
                          {entry.description && (
                            <p style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{entry.description}</p>
                          )}
                        </div>
                        <div className="timeline-meta">{formatDate(entry.date)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="drawer-footer" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => handleDeleteCase(selectedCase)}
              >
                Excluir
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => openEditModal(selectedCase)}
              >
                Editar Processo
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedCase(null)}
              >
                Fechar
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Modal Novo / Editar Processo (acima do drawer) */}
      {modalOpen && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 90 }}
          onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}
        >
          <div className="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="case-modal-title">
            <div className="modal-header">
              <h2 className="modal-title" id="case-modal-title">
                {editingCase ? 'Editar Processo' : 'Novo Processo'}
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
            <form onSubmit={handleSaveCase} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label className="label" htmlFor="case-cnj">Número CNJ</label>
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        id="case-cnj"
                        className="input font-mono"
                        style={{ flex: '1 1 220px', minWidth: 0 }}
                        placeholder="0000000-00.0000.0.00.0000"
                        value={form.cnjNumber}
                        onChange={(e) => setForm((f) => ({ ...f, cnjNumber: e.target.value }))}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={lookingUpCnj}
                        onClick={handleLookupCnj}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', minHeight: 38 }}
                      >
                        <Icon name="search" size={14} />
                        {lookingUpCnj ? 'Buscando...' : 'Buscar no CNJ'}
                      </button>
                    </div>
                    {importedCnjMeta && (
                      <div
                        className="flex items-center gap-2 text-xs"
                        style={{
                          marginTop: 6,
                          padding: '6px 10px',
                          borderRadius: 8,
                          background: 'var(--green-soft)',
                          color: 'var(--green)',
                          border: '1px solid color-mix(in srgb, var(--green) 30%, transparent)',
                          fontWeight: 600,
                        }}
                      >
                        <Icon name="checkCircle" size={14} />
                        <span>
                          {importedCnjMeta.count > 0
                            ? `${importedCnjMeta.count} ${importedCnjMeta.count === 1 ? 'movimentação real importada' : 'movimentações reais importadas'} do DataJud (${importedCnjMeta.tribunal})`
                            : `Dados básicos consultados no DataJud (${importedCnjMeta.tribunal})`}
                          {editingCase && importedCnjMeta.count > 0 ? ' — aplicadas apenas em novos cadastros' : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="case-title">Título do Processo *</label>
                    <input
                      id="case-title"
                      className="input"
                      required
                      placeholder="Ex.: Reclamação Trabalhista — Horas Extras"
                      value={form.title}
                      onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    />
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="case-court">Tribunal / Vara</label>
                      <input
                        id="case-court"
                        className="input"
                        placeholder="Ex.: TRT-2 · 12ª Vara do Trabalho"
                        value={form.court}
                        onChange={(e) => setForm((f) => ({ ...f, court: e.target.value }))}
                      />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="case-area">Área Jurídica</label>
                      <select
                        id="case-area"
                        className="select"
                        value={form.area}
                        onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))}
                      >
                        {AREAS.map((area) => (
                          <option key={area} value={area}>{area}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="case-client">Cliente</label>
                      <select
                        id="case-client"
                        className="select"
                        value={form.clientId}
                        onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))}
                      >
                        <option value="">Sem cliente vinculado</option>
                        {clients.map((cl) => (
                          <option key={cl.id} value={cl.id}>{cl.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="case-resp">Advogado Responsável</label>
                      <select
                        id="case-resp"
                        className="select"
                        value={form.responsibleId}
                        onChange={(e) => setForm((f) => ({ ...f, responsibleId: e.target.value }))}
                      >
                        <option value="">Responsável automático</option>
                        {team.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name}{member.oab ? ` (${member.oab})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="case-stage">Fase Processual</label>
                      <select
                        id="case-stage"
                        className="select"
                        value={form.stage}
                        onChange={(e) => setForm((f) => ({ ...f, stage: e.target.value }))}
                      >
                        {CASE_STAGES.map((st) => (
                          <option key={st.key} value={st.key}>{st.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="case-priority">Prioridade</label>
                      <select
                        id="case-priority"
                        className="select"
                        value={form.priority}
                        onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p.key} value={p.key}>{p.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="case-value">Valor da Causa (R$)</label>
                    <input
                      id="case-value"
                      type="number"
                      step="0.01"
                      min="0"
                      className="input"
                      placeholder="0.00"
                      value={form.caseValue}
                      onChange={(e) => setForm((f) => ({ ...f, caseValue: e.target.value }))}
                    />
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="case-notes">Notas &amp; Estratégia</label>
                    <textarea
                      id="case-notes"
                      className="textarea"
                      placeholder="Resumo dos fatos, teses principais, observações internas..."
                      value={form.notes}
                      onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Salvando...' : editingCase ? 'Salvar Alterações' : 'Cadastrar Processo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
