import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ROLE_LABELS } from '../services/api';
import { CommandPalette } from './CommandPalette';
import { Icon } from './Icons';
import { api } from '../services/api';

const NAV_GROUPS = [
  {
    label: 'Operação',
    items: [
      { to: '/app', end: true, label: 'Dashboard', icon: 'dashboard' },
      { to: '/app/processos', label: 'Processos', icon: 'scales' },
      { to: '/app/clientes', label: 'Clientes', icon: 'users' },
      { to: '/app/prazos', label: 'Prazos', icon: 'clock' },
      { to: '/app/documentos', label: 'Documentos', icon: 'folder' },
    ],
  },
  {
    label: 'Gestão',
    items: [
      { to: '/app/financeiro', label: 'Financeiro', icon: 'wallet' },
      { to: '/app/calculos', label: 'Cálculos', icon: 'calculator' },
      { to: '/app/equipe', label: 'Equipe', icon: 'shield' },
    ],
  },
  {
    label: 'Inteligência',
    items: [
      { to: '/app/legal-ai', label: 'Legal AI', icon: 'sparkles' },
      { to: '/app/jurisprudencia', label: 'Jurisprudência', icon: 'book' },
      { to: '/app/automacoes', label: 'Automações', icon: 'zap' },
      { to: '/app/analytics', label: 'Analytics', icon: 'trending' },
    ],
  },
];

const QUICK_CREATE_OPTIONS = [
  { label: 'Novo Processo', icon: 'scales', path: '/app/processos?novo=1' },
  { label: 'Novo Cliente', icon: 'users', path: '/app/clientes?novo=1' },
  { label: 'Novo Prazo', icon: 'clock', path: '/app/prazos?novo=1' },
  { label: 'Novo Documento', icon: 'folder', path: '/app/documentos?novo=1' },
  { label: 'Novo Lançamento', icon: 'wallet', path: '/app/financeiro?novo=1' },
  { label: 'Novo Cálculo', icon: 'calculator', path: '/app/calculos?novo=1' },
  { label: 'Nova Automação', icon: 'zap', path: '/app/automacoes?novo=1' },
];

function getInitials(name) {
  if (!name) return 'LH';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell() {
  const { user, firm, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const newMenuRef = useRef(null);

  useEffect(() => {
    if (!user?.isPlatformAdmin) {
      setPendingApprovals(0);
      return;
    }
    let active = true;
    const fetchPending = async () => {
      try {
        const res = await api.getAdminRequests({ status: 'pending' });
        if (active) setPendingApprovals(Number(res?.counts?.pending || 0));
      } catch {
        // ignore silent badge fetch error
      }
    };
    fetchPending();
    const onUpdated = () => fetchPending();
    window.addEventListener('legalhub:admin-updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('legalhub:admin-updated', onUpdated);
    };
  }, [user?.isPlatformAdmin]);

  // Close mobile sidebar & quick create dropdown on navigation
  useEffect(() => {
    setMobileOpen(false);
    setNewMenuOpen(false);
  }, [location.pathname, location.search]);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Outside click for + Novo dropdown
  useEffect(() => {
    if (!newMenuOpen) return;
    const onClickOutside = (e) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target)) {
        setNewMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [newMenuOpen]);

  const handleToggleSidebar = () => {
    if (window.innerWidth <= 860) {
      setMobileOpen((prev) => !prev);
    } else {
      setCollapsed((prev) => !prev);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const roleKey = String(user?.role || '').toLowerCase();
  const roleLabel = ROLE_LABELS[roleKey] || user?.role || 'Membro';
  const displayName = user?.name || user?.email || 'Usuário';
  const firmName = firm?.name || user?.firmName || 'Escritório LEGALHUB';

  const roleBadgeClass =
    roleKey === 'socio' || roleKey === 'admin'
      ? 'badge-amber'
      : roleKey === 'advogado'
      ? 'badge-indigo'
      : 'badge-green';

  return (
    <div className={`app-shell ${collapsed ? 'is-collapsed' : ''}`}>
      {/* Sidebar */}
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-logo-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M12 3V19M5 7H19M7 19H17" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />
              <path d="M5 7L3 13C3 14.5 4.2 15.5 5.5 15.5C6.8 15.5 8 14.5 8 13L5 7Z" stroke="#fbbf24" strokeWidth="1.6" strokeLinejoin="round" />
              <path d="M19 7L16 13C16 14.5 17.2 15.5 18.5 15.5C19.8 15.5 21 14.5 21 13L19 7Z" stroke="#fbbf24" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="sidebar-brand-info">
            <div className="sidebar-brand-row">
              <span className="sidebar-brand-name">LEGALHUB</span>
              <span className="lh-online-pill">
                <span className="lh-pulse" /> ONLINE
              </span>
            </div>
            <span className="sidebar-brand-sub">Legal Operations OS</span>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Navegação principal">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="sidebar-group">
              <span className="sidebar-label">{group.label}</span>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <span className="nav-item-icon" aria-hidden="true">
                    <Icon name={item.icon} size={18} />
                  </span>
                  <span className="nav-item-text">{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}

          {user?.isPlatformAdmin && (
            <div className="sidebar-group">
              <span className="sidebar-label">Administração</span>
              <NavLink
                to="/app/admin-escritorios"
                title={collapsed ? 'Aprovações & Escritórios' : undefined}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <span className="nav-item-icon" aria-hidden="true">
                  <Icon name="building" size={18} />
                </span>
                <span className="nav-item-text" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flex: 1, minWidth: 0 }}>
                  <span className="truncate">Aprovações</span>
                  {pendingApprovals > 0 && (
                    <span className="badge badge-red" style={{ padding: '1px 6px', fontSize: '0.68rem' }}>
                      {pendingApprovals}
                    </span>
                  )}
                </span>
              </NavLink>
            </div>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-firm-card">
            <strong title={firmName}>{firmName}</strong>
            <span>{firm?.plan ? `Plano ${firm.plan}` : 'Ambiente seguro • LGPD'}</span>
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      <div
        className={`sidebar-overlay ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      {/* Body */}
      <div className="app-body">
        <header className="topbar no-print">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={handleToggleSidebar}
              aria-label="Alternar menu lateral"
              title="Alternar menu lateral"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <button
              type="button"
              className="topbar-search-btn"
              onClick={() => setCmdOpen(true)}
              aria-label="Buscar no escritório (Ctrl+K)"
            >
              <span className="topbar-search-label">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <span>Buscar no escritório...</span>
              </span>
              <span className="topbar-kbd">Ctrl+K</span>
            </button>
          </div>

          <div className="topbar-right">
            {/* Quick create dropdown */}
            <div className="dropdown" ref={newMenuRef}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setNewMenuOpen((prev) => !prev)}
                aria-expanded={newMenuOpen}
                aria-haspopup="menu"
              >
                + Novo
              </button>
              {newMenuOpen && (
                <div className="dropdown-menu" role="menu">
                  {QUICK_CREATE_OPTIONS.map((opt) => (
                    <button
                      key={opt.path}
                      type="button"
                      role="menuitem"
                      className="dropdown-item"
                      onClick={() => {
                        setNewMenuOpen(false);
                        navigate(opt.path);
                      }}
                    >
                      <Icon name={opt.icon} size={16} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <span className="lh-online-pill topbar-online">
              <span className="lh-pulse" /> ONLINE
            </span>

            <button
              type="button"
              className="btn btn-ghost btn-icon btn-sm"
              onClick={toggleTheme}
              aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
              title={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
            >
              {isDark ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2m-7.07-14.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              )}
            </button>

            <div className="user-chip">
              <div className="user-avatar" aria-hidden="true">
                {getInitials(displayName)}
              </div>
              <div className="user-meta">
                <strong title={displayName}>{displayName}</strong>
                <span className={`badge ${roleBadgeClass}`} style={{ padding: '1px 6px', fontSize: '0.62rem', width: 'fit-content', marginTop: 2 }}>
                  {roleLabel}
                </span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleLogout}
              title="Sair da plataforma"
            >
              Sair
            </button>
          </div>
        </header>

        <main className="main-content">
          <Outlet />
        </main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}

export default AppShell;
