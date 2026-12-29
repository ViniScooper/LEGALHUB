import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const DEMO_ACCOUNTS = [
  {
    role: 'Sócio',
    subtitle: 'Acesso total',
    email: 'admin@legalhub.com.br',
    password: 'LegalHub#2026',
  },
  {
    role: 'Advogada',
    subtitle: 'Operacional',
    email: 'dra.camila@legalhub.com.br',
    password: 'Adv#2026',
  },
  {
    role: 'Estagiário',
    subtitle: 'Consulta & apoio',
    email: 'lucas.estagio@legalhub.com.br',
    password: 'Estagio#2026',
  },
];

export function LoginPage() {
  const { isAuthenticated, loading: authLoading, login, register } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isDemoQuery = searchParams.get('demo') === '1';

  const [mode, setMode] = useState('login');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [loginForm, setLoginForm] = useState({
    email: isDemoQuery ? DEMO_ACCOUNTS[0].email : '',
    password: isDemoQuery ? DEMO_ACCOUNTS[0].password : '',
  });

  const [registerForm, setRegisterForm] = useState({
    firmName: '',
    name: '',
    oab: '',
    email: '',
    password: '',
  });

  useEffect(() => {
    if (isDemoQuery) {
      setMode('login');
      setLoginForm({
        email: DEMO_ACCOUNTS[0].email,
        password: DEMO_ACCOUNTS[0].password,
      });
    }
  }, [isDemoQuery]);

  if (!authLoading && isAuthenticated) {
    return <Navigate to="/app" replace />;
  }

  const handleQuickFill = (acc) => {
    setMode('login');
    setError('');
    setLoginForm({ email: acc.email, password: acc.password });
    toast.info(`Credenciais de ${acc.role} preenchidas. Clique em Entrar.`);
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(loginForm.email.trim(), loginForm.password);
      toast.success('Bem-vindo ao LEGALHUB!');
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err.message || 'Falha ao autenticar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (registerForm.password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    setSubmitting(true);
    try {
      await register({
        firmName: registerForm.firmName.trim(),
        name: registerForm.name.trim(),
        oab: registerForm.oab.trim(),
        email: registerForm.email.trim(),
        password: registerForm.password,
      });
      toast.success('Escritório criado com sucesso!');
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err.message || 'Não foi possível criar o escritório.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        {/* Left brand panel */}
        <div className="auth-brand-panel">
          <div>
            <Link to="/" className="lh-brand" style={{ width: 'fit-content' }}>
              <div className="lh-logo-mark" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                  <path d="M12 3V19M5 7H19M7 19H17" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />
                  <path d="M5 7L3 13C3 14.5 4.2 15.5 5.5 15.5C6.8 15.5 8 14.5 8 13L5 7Z" stroke="#fbbf24" strokeWidth="1.6" strokeLinejoin="round" />
                  <path d="M19 7L16 13C16 14.5 17.2 15.5 18.5 15.5C19.8 15.5 21 14.5 21 13L19 7Z" stroke="#fbbf24" strokeWidth="1.6" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="lh-brand-text">
                <div className="lh-brand-row">
                  <strong>LEGALHUB</strong>
                  <span className="lh-online-pill">
                    <span className="lh-pulse" /> ONLINE
                  </span>
                </div>
                <span className="lh-tagline">Everything for Legal Operations</span>
              </div>
            </Link>

            <h1>Seu escritório. Um só lugar.</h1>
            <p>
              Acesse todos os 12 módulos integrados: Processos, Clientes, Prazos, Documentos, Financeiro,
              Cálculos, Legal AI, Jurisprudência, Automações, Equipe e Analytics.
            </p>
          </div>

          <ul className="auth-feature-list">
            <li>Ambiente multi-escritório isolado e em conformidade com a LGPD</li>
            <li>Permissões granulares por perfil (RBAC)</li>
            <li>Portal público de coleta de documentos sem login para o cliente</li>
          </ul>

          <div>
            <Link to="/" className="lh-btn lh-btn-ghost lh-btn-sm">
              ← Voltar para a página inicial
            </Link>
          </div>
        </div>

        {/* Right form panel */}
        <div className="auth-form-panel">
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Entrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Criar Escritório
            </button>
          </div>

          {isDemoQuery && mode === 'login' && (
            <div className="badge badge-indigo" style={{ width: 'fit-content', padding: '6px 12px', whiteSpace: 'normal' }}>
              Modo demonstração: credenciais de Sócio pré-preenchidas. Escolha qualquer perfil abaixo.
            </div>
          )}

          {error && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                color: '#fca5a5',
                fontSize: '0.85rem',
                fontWeight: 500,
              }}
            >
              {error}
            </div>
          )}

          {mode === 'login' ? (
            <form className="form-grid" onSubmit={handleLoginSubmit}>
              <div className="field">
                <label className="label" htmlFor="login-email" style={{ color: '#cbd5e1' }}>
                  E-mail profissional
                </label>
                <input
                  id="login-email"
                  type="email"
                  className="input"
                  style={{ background: 'rgba(7,11,20,0.75)', color: '#f8fafc', borderColor: 'rgba(255,255,255,0.14)' }}
                  placeholder="voce@seuescritorio.com.br"
                  autoComplete="email"
                  required
                  value={loginForm.email}
                  onChange={(e) => setLoginForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="login-password" style={{ color: '#cbd5e1' }}>
                  Senha
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="input"
                  style={{ background: 'rgba(7,11,20,0.75)', color: '#f8fafc', borderColor: 'rgba(255,255,255,0.14)' }}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  value={loginForm.password}
                  onChange={(e) => setLoginForm((p) => ({ ...p, password: e.target.value }))}
                />
              </div>

              <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={submitting}>
                {submitting ? 'Entrando...' : 'Entrar na Plataforma →'}
              </button>

              <div className="auth-demo-box">
                <span>Acesso rápido Demo (RBAC)</span>
                <div className="auth-demo-grid">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      className="auth-demo-btn"
                      onClick={() => handleQuickFill(acc)}
                    >
                      {acc.role}
                      <small>{acc.subtitle}</small>
                    </button>
                  ))}
                </div>
              </div>
            </form>
          ) : (
            <form className="form-grid" onSubmit={handleRegisterSubmit}>
              <div className="field">
                <label className="label" htmlFor="reg-firm" style={{ color: '#cbd5e1' }}>
                  Nome do escritório
                </label>
                <input
                  id="reg-firm"
                  type="text"
                  className="input"
                  style={{ background: 'rgba(7,11,20,0.75)', color: '#f8fafc', borderColor: 'rgba(255,255,255,0.14)' }}
                  placeholder="Ex: Silva & Associados Advocacia"
                  required
                  value={registerForm.firmName}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, firmName: e.target.value }))}
                />
              </div>

              <div className="form-row">
                <div className="field">
                  <label className="label" htmlFor="reg-name" style={{ color: '#cbd5e1' }}>
                    Seu nome completo
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    className="input"
                    style={{ background: 'rgba(7,11,20,0.75)', color: '#f8fafc', borderColor: 'rgba(255,255,255,0.14)' }}
                    placeholder="Dr(a). Nome Sobrenome"
                    required
                    value={registerForm.name}
                    onChange={(e) => setRegisterForm((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="reg-oab" style={{ color: '#cbd5e1' }}>
                    OAB (opcional)
                  </label>
                  <input
                    id="reg-oab"
                    type="text"
                    className="input"
                    style={{ background: 'rgba(7,11,20,0.75)', color: '#f8fafc', borderColor: 'rgba(255,255,255,0.14)' }}
                    placeholder="Ex: OAB/SP 123.456"
                    value={registerForm.oab}
                    onChange={(e) => setRegisterForm((p) => ({ ...p, oab: e.target.value }))}
                  />
                </div>
              </div>

              <div className="field">
                <label className="label" htmlFor="reg-email" style={{ color: '#cbd5e1' }}>
                  E-mail profissional
                </label>
                <input
                  id="reg-email"
                  type="email"
                  className="input"
                  style={{ background: 'rgba(7,11,20,0.75)', color: '#f8fafc', borderColor: 'rgba(255,255,255,0.14)' }}
                  placeholder="socio@seuescritorio.com.br"
                  autoComplete="email"
                  required
                  value={registerForm.email}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="reg-password" style={{ color: '#cbd5e1' }}>
                  Crie uma senha
                </label>
                <input
                  id="reg-password"
                  type="password"
                  className="input"
                  style={{ background: 'rgba(7,11,20,0.75)', color: '#f8fafc', borderColor: 'rgba(255,255,255,0.14)' }}
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={registerForm.password}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, password: e.target.value }))}
                />
              </div>

              <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={submitting}>
                {submitting ? 'Criando ambiente...' : 'Criar Escritório e Acessar →'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default LoginPage;
