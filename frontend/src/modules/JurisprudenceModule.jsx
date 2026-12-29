import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, formatDate } from '../services/api';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const TRIBUNALS = ['Todos', 'STF', 'STJ', 'TST', 'TJPE', 'TRF5', 'TJSP'];
const CREATE_TRIBUNALS = ['STF', 'STJ', 'TST', 'TJPE', 'TRF5', 'TJSP'];

const TRIBUNAL_BADGES = {
  STF: 'badge-purple',
  STJ: 'badge-indigo',
  TST: 'badge-teal',
  TJPE: 'badge-amber',
  TRF5: 'badge-blue',
  TJSP: 'badge-green',
};

const EMPTY_FORM = {
  tribunal: 'STJ',
  processRef: '',
  relator: '',
  theme: '',
  summary: '',
  citation: '',
  tags: '',
};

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
  if (!ok) throw new Error('Falha ao copiar citação.');
}

function parseTags(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean);
  return String(raw)
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

export default function JurisprudenceModule() {
  const { toast } = useToast();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tribunal, setTribunal] = useState('Todos');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [togglingId, setTogglingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getJurisprudence({
        search: search.trim() || undefined,
        tribunal: tribunal !== 'Todos' ? tribunal : undefined,
        favorite: onlyFavorites ? 'true' : undefined,
      });
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || 'Erro ao carregar jurisprudências.');
    } finally {
      setLoading(false);
    }
  }, [search, tribunal, onlyFavorites, toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchItems();
    }, 220);
    return () => clearTimeout(timer);
  }, [fetchItems]);

  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const stats = useMemo(() => {
    const favCount = items.filter((i) => i.favorite).length;
    const tribunalSet = new Set(items.map((i) => i.tribunal).filter(Boolean));
    return { total: items.length, favorites: favCount, courts: tribunalSet.size };
  }, [items]);

  const handleToggleFavorite = async (item) => {
    setTogglingId(item.id);
    const nextFav = !item.favorite;
    try {
      const updated = await api.updateJurisprudence(item.id, { favorite: nextFav });
      setItems((prev) => {
        const mapped = prev.map((entry) =>
          entry.id === item.id ? { ...entry, ...(updated || {}), favorite: nextFav } : entry
        );
        return onlyFavorites ? mapped.filter((e) => e.favorite) : mapped;
      });
      toast.success(nextFav ? 'Adicionada às teses favoritas!' : 'Removida das favoritas.');
    } catch (err) {
      toast.error(err.message || 'Erro ao atualizar favorito.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleCopyCitation = async (item) => {
    const text =
      item.citation?.trim() ||
      `${item.tribunal}${item.processRef ? `, ${item.processRef}` : ''}${
        item.relator ? `, Rel. ${item.relator}` : ''
      } — ${item.theme}.`;
    try {
      await copyToClipboard(text);
      toast.success('Citação copiada! Pronta para colar na petição.');
    } catch {
      toast.error('Não foi possível copiar a citação.');
    }
  };

  const handleDelete = async (item) => {
    const confirmed = window.confirm(`Excluir a tese "${item.theme}"?`);
    if (!confirmed) return;

    setDeletingId(item.id);
    try {
      await api.deleteJurisprudence(item.id);
      setItems((prev) => prev.filter((e) => e.id !== item.id));
      toast.success('Precedente excluído do acervo.');
    } catch (err) {
      toast.error(err.message || 'Erro ao excluir jurisprudência.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.theme.trim()) {
      toast.error('Informe o tema da tese ou precedente.');
      return;
    }

    setSaving(true);
    try {
      const created = await api.createJurisprudence({
        tribunal: form.tribunal,
        processRef: form.processRef.trim(),
        relator: form.relator.trim(),
        theme: form.theme.trim(),
        summary: form.summary.trim(),
        citation: form.citation.trim(),
        tags: form.tags.trim(),
      });
      setModalOpen(false);
      setForm(EMPTY_FORM);
      toast.success('Nova tese salva no acervo de jurisprudência!');
      if (created && created.id && (tribunal === 'Todos' || tribunal === created.tribunal) && !onlyFavorites) {
        setItems((prev) => [created, ...prev]);
      } else {
        fetchItems();
      }
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar jurisprudência.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Acervo de Jurisprudência</h1>
          <p className="page-subtitle">
            Banco curado de súmulas, temas repetitivos e precedentes com cópia de citação em 1 clique.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setModalOpen(true)}
          >
            <Icon name="plus" size={16} />
            <span>Salvar Nova Tese</span>
          </button>
        </div>
      </div>

      {/* Quick Summary Pills */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))' }}>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Precedentes no Filtro</span>
            <span className="kpi-icon"><Icon name="scales" size={18} /></span>
          </div>
          <div className="kpi-value">{stats.total}</div>
          <div className="kpi-meta">Ementas e súmulas indexadas</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Teses Favoritas</span>
            <span className="kpi-icon" style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}><Icon name="starFilled" size={18} /></span>
          </div>
          <div className="kpi-value">{stats.favorites}</div>
          <div className="kpi-meta">Acesso rápido para peças recorrentes</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Tribunais Representados</span>
            <span className="kpi-icon" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}><Icon name="landmark" size={18} /></span>
          </div>
          <div className="kpi-value">{stats.courts}</div>
          <div className="kpi-meta">Superiores, regionais e estaduais</div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="card mb-4" style={{ padding: '14px 16px' }}>
        <div className="toolbar" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <div className="toolbar-left">
            <div className="search-box" style={{ width: '100%', maxWidth: 440, minWidth: 0 }}>
              <span className="search-box-icon" aria-hidden="true">
                <Icon name="search" size={15} />
              </span>
              <input
                type="search"
                className="input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por palavra-chave, tema, relator ou tag..."
              />
            </div>
          </div>

          <div className="toolbar-right">
            <label
              className="flex items-center gap-2"
              style={{ cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-soft)' }}
            >
              <span className="switch">
                <input
                  type="checkbox"
                  checked={onlyFavorites}
                  onChange={(e) => setOnlyFavorites(e.target.checked)}
                />
                <span className="switch-slider" />
              </span>
              <span className="flex items-center gap-1"><span>Somente Favoritas</span><Icon name="starFilled" size={15} style={{ color: 'var(--gold)' }} /></span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {TRIBUNALS.map((court) => {
            const active = tribunal === court;
            return (
              <button
                key={court}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setTribunal(court)}
              >
                {court}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cards Grid */}
      {loading ? (
        <div className="card loading-state">
          <div className="spinner" />
          <span>Buscando precedentes...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="card empty-state">
          <span className="empty-state-icon" style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon name="book" size={20} /></span>
          <strong>Nenhuma jurisprudência encontrada</strong>
          <p>
            Ajuste os filtros de tribunal/busca ou salve uma nova tese para montar a biblioteca jurídica do escritório.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm mt-2"
            onClick={() => setModalOpen(true)}
          >
            <Icon name="plus" size={15} />
            <span>Salvar Nova Tese</span>
          </button>
        </div>
      ) : (
        <div className="grid-2">
          {items.map((item) => {
            const tags = parseTags(item.tags);
            const courtBadge = TRIBUNAL_BADGES[item.tribunal?.toUpperCase()] || 'badge-gray';
            return (
              <article
                key={item.id}
                className="card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  minWidth: 0,
                  borderColor: item.favorite ? 'var(--gold)' : 'var(--border)',
                }}
              >
                <div className="flex items-start justify-between flex-wrap gap-2">
                  <div className="flex items-center flex-wrap gap-2" style={{ minWidth: 0 }}>
                    <span className={`badge ${courtBadge}`}>{item.tribunal || 'TRIB'}</span>
                    {item.processRef && (
                      <span className="text-xs font-mono text-soft" style={{ overflowWrap: 'anywhere' }}>{item.processRef}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm btn-icon ${item.favorite ? 'btn-warning' : 'btn-ghost'}`}
                    title={item.favorite ? 'Remover dos favoritos' : 'Favoritar tese'}
                    aria-label={item.favorite ? 'Remover dos favoritos' : 'Favoritar tese'}
                    disabled={togglingId === item.id}
                    onClick={() => handleToggleFavorite(item)}
                  >
                    <Icon name={item.favorite ? 'starFilled' : 'star'} size={17} />
                  </button>
                </div>

                <div>
                  <h3
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.02rem',
                      fontWeight: 700,
                      color: 'var(--text)',
                      marginBottom: 4,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {item.theme}
                  </h3>
                  {item.relator && (
                    <div className="text-xs text-muted">
                      Relator(a): <strong className="text-soft">{item.relator}</strong>
                      {item.createdAt ? ` · Salvo em ${formatDate(item.createdAt)}` : ''}
                    </div>
                  )}
                </div>

                {item.summary && (
                  <p className="text-sm text-soft" style={{ lineHeight: 1.58 }}>
                    {item.summary}
                  </p>
                )}

                {item.citation && (
                  <div
                    className="text-xs font-mono"
                    style={{
                      padding: '9px 11px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      color: 'var(--muted)',
                      lineHeight: 1.5,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {item.citation}
                  </div>
                )}

                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {tags.map((tag) => (
                      <span key={tag} className="badge badge-gray" style={{ fontSize: '0.68rem' }}>
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                <div
                  className="flex items-center justify-between flex-wrap gap-2 mt-auto"
                  style={{
                    marginTop: 'auto',
                    paddingTop: 12,
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleCopyCitation(item)}
                  >
                    <Icon name="copy" size={15} />
                    <span>Copiar Citação</span>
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

      {/* Modal: Save New Jurisprudence */}
      {modalOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="jur-modal-title">
            <div className="modal-header">
              <h2 className="modal-title" id="jur-modal-title">
                Salvar Nova Tese / Jurisprudência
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
                <div className="form-row-3">
                  <div className="field">
                    <label className="label" htmlFor="jur-tribunal">Tribunal</label>
                    <select
                      id="jur-tribunal"
                      className="select"
                      value={form.tribunal}
                      onChange={(e) => setForm((f) => ({ ...f, tribunal: e.target.value }))}
                    >
                      {CREATE_TRIBUNALS.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="jur-process">Processo / Referência</label>
                    <input
                      id="jur-process"
                      className="input"
                      value={form.processRef}
                      onChange={(e) => setForm((f) => ({ ...f, processRef: e.target.value }))}
                      placeholder="Ex.: REsp 1.116.399/BA (Tema 217)"
                    />
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="jur-relator">Relator(a)</label>
                    <input
                      id="jur-relator"
                      className="input"
                      value={form.relator}
                      onChange={(e) => setForm((f) => ({ ...f, relator: e.target.value }))}
                      placeholder="Ex.: Min. Benedito Gonçalves"
                    />
                  </div>
                </div>

                <div className="field">
                  <label className="label" htmlFor="jur-theme">Tema / Tese *</label>
                  <input
                    id="jur-theme"
                    className="input"
                    required
                    value={form.theme}
                    onChange={(e) => setForm((f) => ({ ...f, theme: e.target.value }))}
                    placeholder="Título objetivo da tese jurídica"
                  />
                </div>

                <div className="field">
                  <label className="label" htmlFor="jur-summary">Resumo / Ementa</label>
                  <textarea
                    id="jur-summary"
                    className="textarea"
                    rows={4}
                    value={form.summary}
                    onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
                    placeholder="Síntese do entendimento firmado pelo tribunal..."
                  />
                </div>

                <div className="field">
                  <label className="label" htmlFor="jur-citation">Citação pronta para petição</label>
                  <textarea
                    id="jur-citation"
                    className="textarea"
                    rows={2}
                    value={form.citation}
                    onChange={(e) => setForm((f) => ({ ...f, citation: e.target.value }))}
                    placeholder="Ex.: STJ, 1ª Seção, REsp 1.116.399/BA, Rel. Min. Benedito Gonçalves, j. 28/10/2009."
                  />
                </div>

                <div className="field">
                  <label className="label" htmlFor="jur-tags">Tags (separadas por vírgula)</label>
                  <input
                    id="jur-tags"
                    className="input"
                    value={form.tags}
                    onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
                    placeholder="tributario, irpj, tema217, repetitivo"
                  />
                </div>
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
                      Salvando...
                    </>
                  ) : (
                    'Salvar Tese'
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
