import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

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
  const { isDark, toggleTheme } = useTheme();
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
    cnpj: '',
    name: '',
    oab: '',
    phone: '',
    plan: 'Pro',
    email: '',
    password: '',
  });
  const [submittedRequest, setSubmittedRequest] = useState(null);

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
      const res = await register({
        firmName: registerForm.firmName.trim(),
        cnpj: registerForm.cnpj.trim(),
        name: registerForm.name.trim(),
        oab: registerForm.oab.trim(),
        phone: registerForm.phone.trim(),
        plan: registerForm.plan,
        email: registerForm.email.trim(),
        password: registerForm.password,
      });
      if (res?.pendingApproval) {
        setSubmittedRequest(
          res.request || {
            firmName: registerForm.firmName.trim(),
            email: registerForm.email.trim(),
            plan: registerForm.plan,
          }
        );
        toast.info('Solicitação enviada! Aguarde a aprovação do administrador.');
        return;
      }
      toast.success('Escritório criado com sucesso!');
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err.message || 'Não foi possível enviar a solicitação.');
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

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <Link to="/" className="lh-btn lh-btn-ghost lh-btn-sm">
              ← Voltar para a página inicial
            </Link>
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-sm"
              onClick={toggleTheme}
              aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
            >
              <Icon name={isDark ? 'sun' : 'moon'} size={16} />
            </button>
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
                setSubmittedRequest(null);
                setError('');
              }}
            >
              Solicitar Acesso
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
                background: 'var(--red-soft)',
                border: '1px solid var(--red-border)',
                color: 'var(--red)',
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
                <label className="label" htmlFor="login-email">
                  E-mail profissional
                </label>
                <input
                  id="login-email"
                  type="email"
                  className="input"
                  placeholder="voce@seuescritorio.com.br"
                  autoComplete="email"
                  required
                  value={loginForm.email}
                  onChange={(e) => setLoginForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="login-password">
                  Senha
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="input"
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
          ) : submittedRequest ? (
            <div className="empty-state" style={{ padding: '24px 12px', gap: 12 }}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: '50%',
                  background: 'var(--gold-soft)',
                  color: 'var(--gold)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="clock" size={28} />
              </div>
              <strong style={{ fontSize: '1.15rem', color: 'var(--text)' }}>
                Solicitação Recebida — Aguardando Aprovação
              </strong>
              <p style={{ fontSize: '0.88rem', color: 'var(--muted)', maxWidth: 400 }}>
                Recebemos o pedido de cadastro do escritório{' '}
                <strong style={{ color: 'var(--text)' }}>{submittedRequest.firmName}</strong> para o
                e-mail <strong style={{ color: 'var(--text)' }}>{submittedRequest.email}</strong>.
                Assim que o administrador aprovar, você poderá entrar com sua senha.
              </p>
              <span className="badge badge-amber">
                Plano solicitado: {submittedRequest.plan || 'Pro'}
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm mt-2"
                onClick={() => {
                  setSubmittedRequest(null);
                  setMode('login');
                  setLoginForm({ email: submittedRequest.email || '', password: '' });
                }}
              >
                Voltar para o Login
              </button>
            </div>
          ) : (
            <form className="form-grid" onSubmit={handleRegisterSubmit}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--primary-soft)',
                  border: '1px solid var(--primary-border)',
                  fontSize: '0.82rem',
                  color: 'var(--text-soft)',
                }}
              >
                <Icon name="shield" size={16} style={{ color: 'var(--primary)', marginTop: 2 }} />
                <span>
                  Novos escritórios passam por <strong>aprovação manual do administrador</strong>{' '}
                  antes da liberação do acesso.
                </span>
              </div>

              <div className="form-row">
                <div className="field">
                  <label className="label" htmlFor="reg-firm">
                    Nome do escritório
                  </label>
                  <input
                    id="reg-firm"
                    type="text"
                    className="input"
                    placeholder="Ex: Silva & Associados Advocacia"
                    required
                    value={registerForm.firmName}
                    onChange={(e) => setRegisterForm((p) => ({ ...p, firmName: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="reg-cnpj">
                    CNPJ (opcional)
                  </label>
                  <input
                    id="reg-cnpj"
                    type="text"
                    className="input"
                    placeholder="00.000.000/0001-00"
                    value={registerForm.cnpj}
                    onChange={(e) => setRegisterForm((p) => ({ ...p, cnpj: e.target.value }))}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="field">
                  <label className="label" htmlFor="reg-name">
                    Nome do responsável
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    className="input"
                    placeholder="Dr(a). Nome Sobrenome"
                    required
                    value={registerForm.name}
                    onChange={(e) => setRegisterForm((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="reg-oab">
                    OAB (opcional)
                  </label>
                  <input
                    id="reg-oab"
                    type="text"
                    className="input"
                    placeholder="Ex: OAB/SP 123.456"
                    value={registerForm.oab}
                    onChange={(e) => setRegisterForm((p) => ({ ...p, oab: e.target.value }))}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="field">
                  <label className="label" htmlFor="reg-phone">
                    WhatsApp (opcional)
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    className="input"
                    placeholder="(81) 99999-0000"
                    value={registerForm.phone}
                    onChange={(e) => setRegisterForm((p) => ({ ...p, phone: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="reg-plan">
                    Plano de interesse
                  </label>
                  <select
                    id="reg-plan"
                    className="select"
                    value={registerForm.plan}
                    onChange={(e) => setRegisterForm((p) => ({ ...p, plan: e.target.value }))}
                  >
                    <option value="Start">Start</option>
                    <option value="Pro">Pro</option>
                    <option value="Enterprise">Enterprise</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label className="label" htmlFor="reg-email">
                  E-mail profissional
                </label>
                <input
                  id="reg-email"
                  type="email"
                  className="input"
                  placeholder="socio@seuescritorio.com.br"
                  autoComplete="email"
                  required
                  value={registerForm.email}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="reg-password">
                  Crie uma senha
                </label>
                <input
                  id="reg-password"
                  type="password"
                  className="input"
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={registerForm.password}
                  onChange={(e) => setRegisterForm((p) => ({ ...p, password: e.target.value }))}
                />
              </div>

              <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={submitting}>
                {submitting ? 'Enviando solicitação...' : 'Enviar Solicitação de Acesso'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default LoginPage;
