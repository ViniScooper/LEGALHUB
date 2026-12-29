import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { Icon } from './Icons';

const MODULE_SHORTCUTS = [
  { id: 'dashboard', label: 'Dashboard', sub: 'Visão geral executiva', path: '/app', icon: 'dashboard' },
  { id: 'processos', label: 'Processos', sub: 'Gestão processual', path: '/app/processos', icon: 'scales' },
  { id: 'clientes', label: 'Clientes', sub: 'CRM jurídico', path: '/app/clientes', icon: 'users' },
  { id: 'prazos', label: 'Prazos', sub: 'Agenda e alertas', path: '/app/prazos', icon: 'clock' },
  { id: 'documentos', label: 'Documentos', sub: 'GED e coleta', path: '/app/documentos', icon: 'folder' },
  { id: 'financeiro', label: 'Financeiro', sub: 'Honorários e caixa', path: '/app/financeiro', icon: 'wallet' },
  { id: 'calculos', label: 'Cálculos', sub: 'Memória de cálculo', path: '/app/calculos', icon: 'calculator' },
  { id: 'equipe', label: 'Equipe', sub: 'Colaboradores e RBAC', path: '/app/equipe', icon: 'shield' },
  { id: 'legal-ai', label: 'Legal AI', sub: 'Assistente inteligente', path: '/app/legal-ai', icon: 'sparkles' },
  { id: 'jurisprudencia', label: 'Jurisprudência', sub: 'Precedentes e teses', path: '/app/jurisprudencia', icon: 'book' },
  { id: 'automacoes', label: 'Automações', sub: 'Fluxos automáticos', path: '/app/automacoes', icon: 'zap' },
  { id: 'analytics', label: 'Analytics', sub: 'BI e indicadores', path: '/app/analytics', icon: 'trending' },
];

function normalizeSearchResults(data) {
  if (!data || typeof data !== 'object') {
    return { clients: [], cases: [], deadlines: [], documents: [] };
  }
  return {
    clients: Array.isArray(data.clients) ? data.clients : [],
    cases: Array.isArray(data.cases) ? data.cases : [],
    deadlines: Array.isArray(data.deadlines) ? data.deadlines : [],
    documents: Array.isArray(data.documents) ? data.documents : [],
  };
}

export function CommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState({ clients: [], cases: [], deadlines: [], documents: [] });
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults({ clients: [], cases: [], deadlines: [], documents: [] });
      setActiveIndex(0);
      return;
    }
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults({ clients: [], cases: [], deadlines: [], documents: [] });
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const debounce = setTimeout(async () => {
      try {
        const res = await api.search(trimmed);
        if (!cancelled) {
          setResults(normalizeSearchResults(res));
          setActiveIndex(0);
        }
      } catch {
        if (!cancelled) {
          setResults({ clients: [], cases: [], deadlines: [], documents: [] });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(debounce);
    };
  }, [query, open]);

  const flatItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = [];

    const filteredModules = q
      ? MODULE_SHORTCUTS.filter(
          (m) => m.label.toLowerCase().includes(q) || m.sub.toLowerCase().includes(q)
        )
      : MODULE_SHORTCUTS;

    results.clients.forEach((c) => {
      items.push({
        group: 'Clientes',
        key: `client-${c.id}`,
        icon: 'users',
        label: c.name || c.nome || 'Cliente',
        sub: c.email || c.document || c.cpf_cnpj || 'CRM',
        path: `/app/clientes?q=${encodeURIComponent(c.name || c.nome || '')}`,
      });
    });

    results.cases.forEach((c) => {
      items.push({
        group: 'Processos',
        key: `case-${c.id}`,
        icon: 'scales',
        label: c.title || c.cnj || 'Processo',
        sub: c.cnj || c.court || c.status || 'Processo',
        path: `/app/processos?q=${encodeURIComponent(c.cnj || c.title || '')}`,
      });
    });

    results.deadlines.forEach((d) => {
      items.push({
        group: 'Prazos',
        key: `deadline-${d.id}`,
        icon: 'clock',
        label: d.title || 'Prazo',
        sub: d.due_date || d.dueDate || 'Agenda',
        path: `/app/prazos?q=${encodeURIComponent(d.title || '')}`,
      });
    });

    results.documents.forEach((doc) => {
      items.push({
        group: 'Documentos',
        key: `doc-${doc.id}`,
        icon: 'folder',
        label: doc.title || doc.name || doc.filename || 'Documento',
        sub: doc.category || doc.type || 'GED',
        path: `/app/documentos?q=${encodeURIComponent(doc.title || doc.name || '')}`,
      });
    });

    filteredModules.forEach((mod) => {
      items.push({
        group: 'Módulos',
        key: `mod-${mod.id}`,
        icon: mod.icon,
        label: mod.label,
        sub: mod.sub,
        path: mod.path,
      });
    });

    return items;
  }, [query, results]);

  const selectItem = (item) => {
    if (!item) return;
    onClose();
    navigate(item.path);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (flatItems.length ? (prev + 1) % flatItems.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          flatItems.length ? (prev - 1 + flatItems.length) % flatItems.length : 0
        );
      } else if (e.key === 'Enter' && flatItems[activeIndex]) {
        e.preventDefault();
        selectItem(flatItems[activeIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const grouped = flatItems.reduce((acc, item, index) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push({ ...item, index });
    return acc;
  }, {});

  return (
    <div className="cmd-backdrop no-print" onClick={onClose} role="dialog" aria-modal="true" aria-label="Busca rápida">
      <div className="cmd-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-input-wrap">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--muted)', flexShrink: 0 }}>
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            className="cmd-input"
            placeholder="Buscar clientes, processos, prazos, documentos ou módulos..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
          />
          {loading && <span className="spinner spinner-sm" aria-label="Buscando" />}
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Esc
          </button>
        </div>

        <div className="cmd-list">
          {flatItems.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 16px' }}>
              <span className="empty-state-icon"><Icon name="search" size={28} /></span>
              <strong>Nenhum resultado encontrado</strong>
              <p>Tente outro termo como nome do cliente, número CNJ ou nome de um módulo.</p>
            </div>
          ) : (
            Object.entries(grouped).map(([groupName, groupItems]) => (
              <div key={groupName}>
                <div className="cmd-group">{groupName}</div>
                {groupItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`cmd-item ${item.index === activeIndex ? 'active' : ''}`}
                    onMouseEnter={() => setActiveIndex(item.index)}
                    onClick={() => selectItem(item)}
                  >
                    <span className="cmd-item-main">
                      <Icon name={item.icon} size={16} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="cmd-item-sub">{item.sub}</span>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>

        <div className="cmd-footer">
          <span>↑↓ navegar • Enter abrir • Esc fechar</span>
          <span>LEGALHUB Search</span>
        </div>
      </div>
    </div>
  );
}

export default CommandPalette;
