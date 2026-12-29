import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ROLE_LABELS } from '../services/api';
import { CommandPalette } from './CommandPalette';
import { Icon } from './Icons';
import { BrandLogo } from './BrandLogo';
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
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const newMenuRef = useRef(null);
  const userMenuRef = useRef(null);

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

  // Close mobile sidebar & dropdowns on navigation
  useEffect(() => {
    setMobileOpen(false);
    setNewMenuOpen(false);
    setUserMenuOpen(false);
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

  // Outside click for dropdowns
  useEffect(() => {
    if (!newMenuOpen && !userMenuOpen) return;
    const onClickOutside = (e) => {
      if (newMenuOpen && newMenuRef.current && !newMenuRef.current.contains(e.target)) {
        setNewMenuOpen(false);
      }
      if (userMenuOpen && userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [newMenuOpen, userMenuOpen]);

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
          <BrandLogo size={34} />
          <div className="sidebar-brand-info">
            <span className="sidebar-brand-name">LEGALHUB</span>
            <span className="sidebar-brand-sub">Legal Operations</span>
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

            {/* User Account Menu (Theme + Logout grouped) */}
            <div className="dropdown" ref={userMenuRef}>
              <button
                type="button"
                className="user-chip"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                style={{ cursor: 'pointer', background: 'var(--surface)', textAlign: 'left' }}
              >
                <div className="user-avatar" aria-hidden="true">
                  {getInitials(displayName)}
                </div>
                <div className="user-meta">
                  <strong title={displayName}>{displayName}</strong>
                  <span style={{ fontSize: '0.68rem', color: 'var(--muted)' }}>{roleLabel}</span>
                </div>
                <Icon
                  name="chevronRight"
                  size={14}
                  style={{
                    color: 'var(--muted)',
                    transform: userMenuOpen ? 'rotate(90deg)' : 'rotate(90deg)',
                    opacity: 0.7,
                  }}
                />
              </button>

              {userMenuOpen && (
                <div className="dropdown-menu" role="menu" style={{ minWidth: 230 }}>
                  <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)', marginBottom: 4 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text)' }}>{displayName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 2 }}>{user?.email}</div>
                    <div className="flex items-center gap-2" style={{ marginTop: 6 }}>
                      <span className={`badge ${roleBadgeClass}`} style={{ padding: '1px 7px', fontSize: '0.66rem' }}>
                        {roleLabel}
                      </span>
                      <span className="text-xs text-muted truncate">{firmName}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={() => {
                      toggleTheme();
                      setUserMenuOpen(false);
                    }}
                  >
                    <Icon name={isDark ? 'sun' : 'moon'} size={15} />
                    <span>{isDark ? 'Usar tema claro' : 'Usar tema escuro'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={handleLogout}
                    style={{ color: 'var(--red)' }}
                  >
                    <Icon name="logOut" size={15} />
                    <span>Sair da conta</span>
                  </button>
                </div>
              )}
            </div>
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
