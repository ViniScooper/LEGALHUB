import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';
import { Icon } from '../components/Icons';
import { BrandLogo } from '../components/BrandLogo';

const WHATSAPP_NUMBER = '5581995126839';

const HUB_MODULES = [
  {
    id: 'dashboard',
    icon: 'dashboard',
    name: 'Dashboard',
    sub: 'Visão geral',
    color: '#6366f1',
    desc: 'Painel executivo em tempo real com prazos críticos, resumo diário pronto para WhatsApp, receita mensal e produtividade da equipe.',
    highlights: [
      'Alertas de prazos fatais (48h e atrasados)',
      'Resumo diário de prazos em 1 clique no WhatsApp',
      'Visão consolidada de receita e processos ativos',
    ],
  },
  {
    id: 'processos',
    icon: 'scales',
    name: 'Processos',
    sub: 'DataJud CNJ & Sync',
    color: '#0ea5e9',
    desc: 'Gestão processual completa com busca automática pelo número CNJ no DataJud, sincronização contínua de andamentos, Kanban por fase e link público para o cliente.',
    highlights: [
      'Autopreenchimento e sync contínuo via DataJud / CNJ',
      'Linha do tempo oficial de movimentações do tribunal',
      'Portal Público do Cliente (/acompanhar/:token) sem login',
    ],
  },
  {
    id: 'clientes',
    icon: 'users',
    name: 'Clientes',
    sub: 'CRM 360° e PDF',
    color: '#10b981',
    desc: 'CRM jurídico 360° do primeiro contato até o contrato assinado, com ficha completa PF/PJ, processos vinculados e relatório executivo do cliente em PDF.',
    highlights: [
      'Relatório Executivo do Cliente em PDF pronto para envio',
      'Pipeline visual de captação e histórico de atendimentos',
      'Acesso integrado a processos, documentos e honorários',
    ],
  },
  {
    id: 'documentos',
    icon: 'folder',
    name: 'Documentos',
    sub: 'GED & DocCollect',
    color: '#f59e0b',
    desc: 'Gestão eletrônica de documentos com Coleta Inteligente DocCollect (/coleta/:token) no OCI Object Storage, modelos de contratos e peças sem caos no WhatsApp.',
    highlights: [
      'Link público DocCollect sem login para envio de arquivos',
      'Armazenamento seguro e escalável no OCI Object Storage',
      'Geração rápida de procurações, contratos e dossiês',
    ],
  },
  {
    id: 'legal-ai',
    icon: 'sparkles',
    name: 'Legal AI',
    sub: 'GPT-OSS 120B + PDF',
    color: '#a855f7',
    desc: 'Inteligência artificial real (openai/gpt-oss-120b) com upload de PDF/TXT para leitura de petições e contratos, resumo executivo e extração automática de prazos.',
    highlights: [
      'Leitura real de petições e contratos em PDF ou TXT',
      'Extração automática de prazos e pontos de risco',
      'Rascunho assistido de peças com sigilo e LGPD',
    ],
  },
  {
    id: 'prazos',
    icon: 'clock',
    name: 'Prazos',
    sub: 'DJEN / OAB & Alertas',
    color: '#ef4444',
    desc: 'Caixa de Intimações por OAB integrada ao DJEN oficial do CNJ, resumo por IA, criação de prazo em 1 clique e resumo diário da equipe no WhatsApp.',
    highlights: [
      'Publicações oficiais por OAB direto do DJEN / CNJ',
      'Resumo por IA e conversão em prazo com 1 clique',
      'Calendário de audiências e alertas diários no WhatsApp',
    ],
  },
  {
    id: 'calculos',
    icon: 'calculator',
    name: 'Cálculos',
    sub: 'Cálculos jurídicos',
    color: '#14b8a6',
    desc: 'Atualização monetária, juros e liquidação trabalhista, previdenciária e cível com memória de cálculo pronta para juntar nos autos.',
    highlights: [
      'Índices oficiais atualizados (IPCA, INPC, Selic)',
      'Relatório PDF com memória detalhada',
      'Simulações rápidas para acordos e audiências',
    ],
  },
  {
    id: 'financeiro',
    icon: 'wallet',
    name: 'Financeiro',
    sub: 'Parcelas & Pix',
    color: '#22c55e',
    desc: 'Honorários parcelados (1x–24x), êxito, sucumbência e custas processuais vinculadas a cada caso, com cobrança Pix pronta para enviar no WhatsApp.',
    highlights: [
      'Parcelamento automático de honorários (1x a 24x)',
      'Cobrança Pix com mensagem pronta para WhatsApp',
      'Fluxo de caixa, inadimplência e custas por processo',
    ],
  },
  {
    id: 'jurisprudencia',
    icon: 'book',
    name: 'Jurisprudência',
    sub: 'Pesquisa jurídica',
    color: '#3b82f6',
    desc: 'Busca organizada de precedentes, súmulas e decisões recentes nos tribunais superiores e estaduais com salvamento por tese jurídica.',
    highlights: [
      'Filtros por tribunal, relator e tema',
      'Banco interno de teses do escritório',
      'Citação formatada em 1 clique',
    ],
  },
  {
    id: 'automacoes',
    icon: 'zap',
    name: 'Automações',
    sub: 'Fluxos de trabalho',
    color: '#eab308',
    desc: 'Automatize rotinas operacionais conectando intimações, prazos, coleta de documentos e notificações no WhatsApp sem trabalho repetitivo.',
    highlights: [
      'Gatilhos automáticos por movimentação e prazo',
      'Cobrança organizada de documentos pendentes',
      'Alertas integrados para equipe e clientes',
    ],
  },
  {
    id: 'equipe',
    icon: 'shield',
    name: 'Equipe',
    sub: 'RBAC & Multi-Escritório',
    color: '#ec4899',
    desc: 'Gestão multi-escritório com aprovação manual de acessos pelo administrador, permissões granulares por perfil (RBAC) e trilha de auditoria.',
    highlights: [
      'Aprovação manual admin multi-escritório',
      'RBAC granular (Sócio, Advogado, Estagiário, Financeiro)',
      'Controle de carga e conformidade LGPD',
    ],
  },
  {
    id: 'analytics',
    icon: 'trending',
    name: 'Analytics',
    sub: 'Indicadores & BI',
    color: '#8b5cf6',
    desc: 'BI jurídico para decisões estratégicas: lucratividade por área, status da carteira, volume de prazos e indicadores financeiros em tempo real.',
    highlights: [
      'KPIs executivos em tempo real para sócios',
      'Distribuição por área, fase e rentabilidade',
      'Exportação limpa de relatórios gerenciais',
    ],
  },
];

const DIFFERENTIALS = [
  {
    id: 'djen',
    icon: 'bell',
    tag: 'DJEN / CNJ',
    title: 'Intimações DJEN por OAB',
    desc: 'Busca automática de publicações oficiais do CNJ vinculadas à sua OAB, com resumo por IA e criação de prazo em 1 clique.',
  },
  {
    id: 'datajud',
    icon: 'scales',
    tag: 'DataJud API',
    title: 'DataJud CNJ & Sync',
    desc: 'Autopreenchimento pelo número CNJ e atualização contínua dos andamentos direto na linha do tempo de cada processo.',
  },
  {
    id: 'legal-ai',
    icon: 'sparkles',
    tag: 'gpt-oss-120b',
    title: 'Legal AI 120B + PDF',
    desc: 'Leitura real de petições e contratos em PDF ou TXT com resumo executivo, análise de riscos e extração automática de prazos.',
  },
  {
    id: 'portal',
    icon: 'link',
    tag: 'OCI Storage',
    title: 'Portal do Cliente & DocCollect',
    desc: 'Seu cliente acompanha o processo por link público e envia documentos direto para o OCI Object Storage, sem login e sem caos no WhatsApp.',
  },
  {
    id: 'financeiro',
    icon: 'wallet',
    tag: '1x–24x · Pix',
    title: 'Honorários Parcelados & Pix',
    desc: 'Parcelamento automático de honorários (1x–24x), cobrança Pix no WhatsApp e resumo diário de prazos da equipe em um clique.',
  },
  {
    id: 'relatorio',
    icon: 'fileText',
    tag: 'PDF & RBAC',
    title: 'Relatório PDF & Multi-Escritório',
    desc: 'Dossiê executivo 360° do cliente em PDF, permissões granulares por perfil e aprovação manual de usuários pelo administrador.',
  },
];

const SHOWCASE_ITEMS = [
  {
    id: 'dashboard',
    label: 'Dashboard Executivo',
    icon: 'dashboard',
    image: '/showcase/legalhub_dashboard.png',
    alt: 'Captura de tela real do Dashboard Executivo do LEGALHUB',
    caption: 'Visão executiva consolidada em tempo real',
    description:
      'Acompanhe prazos fatais das próximas 48 horas, resumo diário no WhatsApp, processos ativos e receita mensal sem alternar entre planilhas.',
  },
  {
    id: 'processos',
    label: 'Processos Kanban',
    icon: 'scales',
    image: '/showcase/legalhub_processos.png',
    alt: 'Captura de tela real da gestão de Processos em Kanban do LEGALHUB',
    caption: 'Fluxo processual visual por fase com DataJud CNJ',
    description:
      'Organize toda a carteira em colunas claras — de distribuição e instrução até sentença e recurso — com consulta CNJ, sync de andamentos e link do cliente.',
  },
  {
    id: 'analytics',
    label: 'Analytics & BI',
    icon: 'barChart',
    image: '/showcase/legalhub_analytics.png',
    alt: 'Captura de tela real do painel Analytics e BI do LEGALHUB',
    caption: 'Indicadores estratégicos para sócios',
    description:
      'Tome decisões baseadas em dados com visão clara da distribuição por área, performance financeira e eficiência operacional do escritório.',
  },
];

const HOURLY_LEGAL_RATE = 110;

const PLANS = [
  {
    id: 'LEGALHUB Start — R$ 149/mês',
    name: 'Start',
    badge: 'Autônomos & Boutiques',
    price: '149',
    period: '/mês',
    desc: 'Para advogados e pequenos escritórios centralizarem toda a operação jurídica.',
    features: [
      'Até 3 usuários com aprovação admin e RBAC',
      'Busca DataJud CNJ & sync de andamentos',
      'Intimações DJEN por OAB + agenda de prazos',
      'Portal do Cliente & DocCollect (OCI Storage)',
      'Honorários parcelados (1x–24x) e cobrança Pix',
      'Cálculos jurídicos, CRM 360° e Relatório PDF',
    ],
    featured: false,
  },
  {
    id: 'LEGALHUB Pro — R$ 349/mês',
    name: 'Pro',
    badge: 'Mais Escolhido',
    price: '349',
    period: '/mês',
    desc: 'Todos os 12 módulos liberados com Legal AI 120B, DJEN com IA e Automações.',
    features: [
      'Até 10 usuários e todos os 12 módulos',
      'Legal AI 120B real com upload de PDF/TXT',
      'Resumo IA de intimações DJEN & prazo em 1 clique',
      'Resumo diário de prazos e cobrança Pix no WhatsApp',
      'Portal do Cliente, DocCollect & Automações',
      'Jurisprudência, Analytics & BI e migração assistida',
    ],
    featured: true,
  },
  {
    id: 'LEGALHUB Enterprise — Sob consulta',
    name: 'Enterprise',
    badge: 'Bancas & Departamentos',
    price: 'Sob consulta',
    period: '',
    desc: 'Infraestrutura dedicada em nuvem, gestão multi-escritório e SLA prioritário.',
    features: [
      'Usuários ilimitados e gestão multi-escritório',
      'DataJud CNJ, DJEN por OAB e Legal AI 120B sem fila',
      'OCI Object Storage dedicado + LGPD avançada',
      'API REST, Webhooks e SSO corporativo',
      'Treinamento ao vivo e gerente de conta dedicado',
    ],
    featured: false,
  },
];

const FAQS = [
  {
    q: 'Os 12 módulos e os portais externos funcionam no mesmo login?',
    a: 'Sim! Ao cadastrar um cliente no CRM 360°, ele já fica disponível em Processos, Prazos, Documentos (GED), Financeiro, Legal AI e Analytics. Além disso, você gera links seguros de acompanhamento (/acompanhar/:token) e coleta de documentos (/coleta/:token) sem exigir login do cliente.',
  },
  {
    q: 'Como funcionam as intimações DJEN por OAB e a busca DataJud CNJ?',
    a: 'Basta informar o número CNJ para autopreencher os dados e sincronizar andamentos oficiais do DataJud. Na Caixa de Intimações, o sistema consulta publicações oficiais do DJEN/CNJ pela sua OAB, resume o teor com IA e permite criar o prazo processual em 1 clique.',
  },
  {
    q: 'O Legal AI com PDF e o DocCollect garantem sigilo dos dados?',
    a: 'Sim. As análises com Legal AI (openai/gpt-oss-120b) e os uploads do DocCollect no OCI Object Storage operam com isolamento por escritório, autenticação RBAC e aprovação manual do administrador, em conformidade com a LGPD.',
  },
  {
    q: 'Vocês ajudam na migração e implantação do escritório?',
    a: 'Sim. Nossa equipe faz a importação assistida de clientes, processos e modelos para seu escritório começar operando rapidamente. Preencha o formulário abaixo para agendar uma apresentação guiada.',
  },
];

function formatBRL(value) {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  });
}

export function LandingPage() {
  const { isDark, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('processos');
  const [showcaseId, setShowcaseId] = useState('dashboard');
  const [lawyers, setLawyers] = useState(5);
  const [activeCases, setActiveCases] = useState(180);
  const [openFaq, setOpenFaq] = useState(0);
  const [form, setForm] = useState({
    nome: '',
    escritorio: '',
    equipe: '3 a 10 colaboradores',
    plano: PLANS[1].id,
    whatsapp: '',
  });
  const [feedback, setFeedback] = useState('');

  const activeModule = HUB_MODULES.find((m) => m.id === selectedId) || HUB_MODULES[0];
  const activeShowcase = SHOWCASE_ITEMS.find((s) => s.id === showcaseId) || SHOWCASE_ITEMS[0];

  const savedHoursPerMonth = Math.round(lawyers * 12 + activeCases * 0.18);
  const estimatedMonthlySavings = savedHoursPerMonth * HOURLY_LEGAL_RATE;

  const lawyersProgress = ((lawyers - 1) / (30 - 1)) * 100;
  const casesProgress = ((activeCases - 20) / (1000 - 20)) * 100;

  const handleChoosePlan = (planId) => {
    setForm((prev) => ({ ...prev, plano: planId }));
    document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const texto =
      `Olá! Quero agendar uma demonstração do LEGALHUB.\n\n` +
      `• Nome: ${form.nome.trim()}\n` +
      `• Escritório: ${form.escritorio.trim()}\n` +
      `• Equipe: ${form.equipe}\n` +
      `• Plano de interesse: ${form.plano}\n` +
      `• WhatsApp: ${form.whatsapp.trim()}`;

    const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(texto)}`;
    setFeedback('Abrindo o WhatsApp para agendar sua demonstração...');
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="lh-root">
      {/* NAVBAR */}
      <header className="lh-navbar">
        <div className="lh-container lh-nav-inner">
          <a href="#inicio" className="lh-brand">
            <BrandLogo size={38} />
            <div className="lh-brand-text">
              <div className="lh-brand-row">
                <strong>LEGALHUB</strong>
              </div>
              <span className="lh-tagline">Everything for Legal Operations</span>
            </div>
          </a>

          <nav className={`lh-nav-links ${menuOpen ? 'open' : ''}`}>
            <a href="#ecossistema" onClick={() => setMenuOpen(false)}>Módulos</a>
            <a href="#diferenciais" onClick={() => setMenuOpen(false)}>Diferenciais</a>
            <a href="#por-dentro" onClick={() => setMenuOpen(false)}>Por dentro</a>
            <a href="#roi" onClick={() => setMenuOpen(false)}>ROI</a>
            <a href="#planos" onClick={() => setMenuOpen(false)}>Planos</a>
            <a href="#faq" onClick={() => setMenuOpen(false)}>Dúvidas</a>
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-sm"
              onClick={toggleTheme}
              aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
            >
              <Icon name={isDark ? 'sun' : 'moon'} size={16} />
            </button>
            <Link to="/login" className="lh-btn lh-btn-primary lh-btn-sm" onClick={() => setMenuOpen(false)}>
              Entrar na Plataforma
            </Link>
          </nav>

          <button
            type="button"
            className="lh-menu-toggle"
            aria-label="Abrir menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span /><span /><span />
          </button>
        </div>
      </header>

      {/* HERO + LAUNCHER INTERATIVO DOS 12 MÓDULOS */}
      <section className="lh-hero" id="inicio">
        <div className="lh-container">
          <div className="lh-hero-top">
            <span className="lh-eyebrow">
              <span className="lh-pulse" /> DataJud CNJ · DJEN · Legal AI 120B · DocCollect
            </span>
            <h1>Seu escritório. Um só lugar.</h1>
            <p className="lh-hero-sub">
              Intimações DJEN por OAB, sincronização DataJud CNJ, Legal AI com leitura de PDF, Portal do Cliente, Coleta DocCollect na nuvem e honorários parcelados com Pix — integrados em uma única plataforma.
            </p>
            <div className="lh-hero-actions">
              <Link to="/login" className="lh-btn lh-btn-primary">
                <span>Entrar na Plataforma</span>
                <Icon name="arrowRight" size={16} />
              </Link>
              <a href="#planos" className="lh-btn lh-btn-ghost">
                Ver Planos
              </a>
            </div>
          </div>

          {/* GRADE INTERATIVA DOS 12 MÓDULOS */}
          <div className="lh-hub-shell" id="ecossistema">
            <div className="lh-hub-bar">
              <span className="lh-hub-title" style={{ fontWeight: 600, color: 'var(--text)' }}>
                Plataforma Integrada · 12 Módulos
              </span>
              <span className="lh-online-pill"><span className="lh-pulse" /> ONLINE</span>
            </div>

            <div className="lh-hub-grid">
              {HUB_MODULES.map((mod) => {
                const isSelected = mod.id === activeModule.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    className={`lh-module-tile ${isSelected ? 'active' : ''}`}
                    style={{ '--mod-color': 'var(--primary)' }}
                    onClick={() => setSelectedId(mod.id)}
                  >
                    <span
                      className="lh-tile-icon"
                      style={{
                        color: isSelected ? 'var(--primary)' : 'var(--text-soft)',
                        background: isSelected ? 'var(--primary-soft)' : 'var(--surface-2)',
                      }}
                    >
                      <Icon name={mod.icon} size={20} strokeWidth={1.8} />
                    </span>
                    <strong>{mod.name}</strong>
                    <span>{mod.sub}</span>
                  </button>
                );
              })}
            </div>

            {/* PAINEL DE DETALHE DO MÓDULO SELECIONADO */}
            <div className="lh-module-inspector" style={{ '--mod-color': 'var(--primary)' }}>
              <div className="lh-inspector-main">
                <div className="lh-inspector-head">
                  <span className="lh-inspector-icon" style={{ color: 'var(--primary)' }}>
                    <Icon name={activeModule.icon} size={22} strokeWidth={1.8} />
                  </span>
                  <div>
                    <span className="lh-inspector-sub">{activeModule.sub}</span>
                    <h3>{activeModule.name}</h3>
                  </div>
                </div>
                <p>{activeModule.desc}</p>
              </div>

              <div className="lh-inspector-side">
                <ul>
                  {activeModule.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
                <a href="#demo" className="lh-btn lh-btn-primary lh-btn-sm">
                  <span>Agendar demonstração de {activeModule.name}</span>
                  <Icon name="arrowRight" size={14} />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MÉTRICAS */}
      <section className="lh-stats">
        <div className="lh-container lh-stats-grid">
          <div className="lh-stat"><strong>12</strong><span>Módulos nativos integrados</span></div>
          <div className="lh-stat"><strong>1 clique</strong><span>De intimação DJEN para prazo</span></div>
          <div className="lh-stat"><strong>100%</strong><span>Em nuvem (OCI) e LGPD</span></div>
          <div className="lh-stat"><strong>24h</strong><span>Implantação assistida</span></div>
        </div>
      </section>

      {/* DIFERENCIAIS */}
      <section className="lh-section" id="diferenciais">
        <div className="lh-container">
          <div className="lh-section-header">
            <span className="lh-section-tag">Recursos Reais em Produção</span>
            <h2>Diferenciais que substituem 4 ferramentas</h2>
            <p>
              Intimações oficiais, inteligência artificial real, portal do cliente, cobrança Pix e relatórios executivos — além de Cálculos Jurídicos, Jurisprudência, Automações e Analytics &amp; BI no mesmo login.
            </p>
          </div>

          <div className="lh-diff-grid">
            {DIFFERENTIALS.map((item) => (
              <article key={item.id} className="lh-diff-card">
                <div className="lh-diff-head">
                  <span className="lh-diff-icon">
                    <Icon name={item.icon} size={20} strokeWidth={1.85} />
                  </span>
                  <span className="lh-diff-tag">{item.tag}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* VEJA O LEGALHUB POR DENTRO (SHOWCASE REAL) */}
      <section className="lh-section lh-section-alt" id="por-dentro">
        <div className="lh-container">
          <div className="lh-section-header">
            <span className="lh-section-tag">Interface Real</span>
            <h2>Veja o LEGALHUB por dentro</h2>
            <p>
              Telas limpas, rápidas e pensadas para a rotina de escritórios que exigem clareza operacional.
            </p>
          </div>

          <div className="lh-showcase-controls" role="tablist" aria-label="Visualizações do sistema">
            {SHOWCASE_ITEMS.map((item) => {
              const isActive = item.id === activeShowcase.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`lh-showcase-tab ${isActive ? 'active' : ''}`}
                  onClick={() => setShowcaseId(item.id)}
                >
                  <Icon name={item.icon} size={15} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="lh-showcase-frame">
            <div className="lh-showcase-viewport">
              <img
                src={activeShowcase.image}
                alt={activeShowcase.alt}
                className="lh-showcase-img"
                loading="lazy"
              />
            </div>
            <div className="lh-showcase-caption">
              <div className="lh-showcase-caption-head">
                <span className="lh-showcase-caption-icon">
                  <Icon name={activeShowcase.icon} size={17} />
                </span>
                <div>
                  <strong>{activeShowcase.caption}</strong>
                  <span className="lh-showcase-caption-label">{activeShowcase.label}</span>
                </div>
              </div>
              <p>{activeShowcase.description}</p>
            </div>
          </div>
        </div>
      </section>

      {/* CALCULADORA INTERATIVA DE ECONOMIA (ROI) */}
      <section className="lh-section" id="roi">
        <div className="lh-container">
          <div className="lh-section-header">
            <span className="lh-section-tag">Simulador de ROI</span>
            <h2>Quanto tempo e dinheiro seu escritório economiza por mês</h2>
            <p>
              Ajuste o tamanho da sua equipe e o volume da carteira para estimar o retorno operacional com o LEGALHUB.
            </p>
          </div>

          <div className="lh-roi-card">
            <div className="lh-roi-inputs">
              <div className="lh-roi-control">
                <div className="lh-roi-control-head">
                  <label htmlFor="roi-lawyers">
                    <Icon name="users" size={16} />
                    <span>Advogados na equipe</span>
                  </label>
                  <strong className="lh-roi-pill">{lawyers} {lawyers === 1 ? 'advogado' : 'advogados'}</strong>
                </div>
                <input
                  id="roi-lawyers"
                  type="range"
                  min={1}
                  max={30}
                  step={1}
                  value={lawyers}
                  onChange={(e) => setLawyers(Number(e.target.value))}
                  className="lh-range"
                  style={{ '--range-pct': `${lawyersProgress}%` }}
                />
                <div className="lh-roi-scale">
                  <span>1</span>
                  <span>15</span>
                  <span>30</span>
                </div>
              </div>

              <div className="lh-roi-control">
                <div className="lh-roi-control-head">
                  <label htmlFor="roi-cases">
                    <Icon name="scales" size={16} />
                    <span>Processos ativos</span>
                  </label>
                  <strong className="lh-roi-pill">{activeCases.toLocaleString('pt-BR')} processos</strong>
                </div>
                <input
                  id="roi-cases"
                  type="range"
                  min={20}
                  max={1000}
                  step={10}
                  value={activeCases}
                  onChange={(e) => setActiveCases(Number(e.target.value))}
                  className="lh-range"
                  style={{ '--range-pct': `${casesProgress}%` }}
                />
                <div className="lh-roi-scale">
                  <span>20</span>
                  <span>500</span>
                  <span>1.000</span>
                </div>
              </div>

              <p className="lh-roi-note">
                <Icon name="clock" size={14} />
                <span>
                  Estimativa calculada com base em <strong>R$ 110/hora técnica jurídica</strong> e redução de tarefas repetitivas (prazos, intimações, peças, cobranças e coleta de documentos).
                </span>
              </p>
            </div>

            <div className="lh-roi-results">
              <div className="lh-roi-metric">
                <span className="lh-roi-metric-label">Horas economizadas/mês</span>
                <strong className="lh-roi-metric-value">
                  {savedHoursPerMonth.toLocaleString('pt-BR')} h
                </strong>
                <span className="lh-roi-metric-sub">
                  Mais tempo estratégico para clientes e teses
                </span>
              </div>

              <div className="lh-roi-divider" />

              <div className="lh-roi-metric">
                <span className="lh-roi-metric-label">Economia estimada/mês</span>
                <strong className="lh-roi-metric-value lh-roi-accent">
                  {formatBRL(estimatedMonthlySavings)}
                </strong>
                <span className="lh-roi-metric-sub">
                  Equivalente a {formatBRL(estimatedMonthlySavings * 12)} por ano
                </span>
              </div>

              <a href="#demo" className="lh-btn lh-btn-primary lh-btn-full">
                <span>Solicitar demonstração</span>
                <Icon name="arrowRight" size={16} />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* PLANOS */}
      <section className="lh-section lh-section-alt" id="planos">
        <div className="lh-container">
          <div className="lh-section-header">
            <span className="lh-section-tag">Planos Transparentes</span>
            <h2>Escolha o plano ideal para o seu escritório</h2>
            <p>Comece rápido, migre sem dor de cabeça e escale conforme sua equipe cresce.</p>
          </div>

          <div className="lh-pricing-grid">
            {PLANS.map((plan) => (
              <div key={plan.id} className={`lh-pricing-card ${plan.featured ? 'featured' : ''}`}>
                <span className="lh-pricing-badge">{plan.badge}</span>
                <h3>{plan.name}</h3>
                <p className="lh-pricing-desc">{plan.desc}</p>
                <div className="lh-pricing-value">
                  {plan.period ? (
                    <>
                      <span className="currency">R$</span>
                      <strong>{plan.price}</strong>
                      <span className="period">{plan.period}</span>
                    </>
                  ) : (
                    <strong className="custom">{plan.price}</strong>
                  )}
                </div>

                <ul className="lh-pricing-list">
                  {plan.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>

                <button
                  type="button"
                  className={`lh-btn lh-btn-full ${plan.featured ? 'lh-btn-primary' : 'lh-btn-ghost'}`}
                  onClick={() => handleChoosePlan(plan.id)}
                >
                  <span>{plan.period ? 'Agendar Demonstração' : 'Falar com Consultor'}</span>
                  <Icon name="arrowRight" size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="lh-section" id="faq">
        <div className="lh-container lh-faq-wrap">
          <div className="lh-section-header">
            <span className="lh-section-tag">Perguntas Frequentes</span>
            <h2>Dúvidas sobre o LEGALHUB</h2>
          </div>

          <div className="lh-faq-list">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className={`lh-faq-item ${isOpen ? 'open' : ''}`}>
                  <button
                    type="button"
                    className="lh-faq-q"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  >
                    <span>{item.q}</span>
                    <span className="lh-faq-icon">+</span>
                  </button>
                  <div className="lh-faq-a">
                    <p>{item.a}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* DEMONSTRAÇÃO / CONTATO */}
      <section className="lh-section lh-section-alt" id="demo">
        <div className="lh-container lh-contact-grid">
          <div className="lh-contact-info">
            <span className="lh-section-tag">Demonstração Guiada</span>
            <h2>Leve o LEGALHUB para o seu escritório</h2>
            <p>Agende uma demonstração gratuita de 15 minutos e veja na prática DataJud CNJ, DJEN por OAB, Legal AI 120B, Portal do Cliente e DocCollect funcionando juntos.</p>

            <div className="lh-contact-meta">
              <div>
                <strong>Comercial WhatsApp</strong>
                <span>(81) 99512-6839</span>
              </div>
              <div>
                <strong>E-mail</strong>
                <span>comercial@legalhub.com.br</span>
              </div>
              <div>
                <strong>Atendimento</strong>
                <span>Escritórios e Departamentos Jurídicos em todo o Brasil</span>
              </div>
            </div>
          </div>

          <form className="lh-form" onSubmit={handleSubmit}>
            <div className="lh-form-row">
              <div className="lh-field">
                <label htmlFor="nome">Seu nome</label>
                <input
                  id="nome"
                  type="text"
                  placeholder="Dr(a). Nome"
                  required
                  value={form.nome}
                  onChange={(e) => setForm({ ...form, nome: e.target.value })}
                />
              </div>
              <div className="lh-field">
                <label htmlFor="escritorio">Escritório</label>
                <input
                  id="escritorio"
                  type="text"
                  placeholder="Nome do escritório"
                  required
                  value={form.escritorio}
                  onChange={(e) => setForm({ ...form, escritorio: e.target.value })}
                />
              </div>
            </div>

            <div className="lh-form-row">
              <div className="lh-field">
                <label htmlFor="whatsapp">WhatsApp</label>
                <input
                  id="whatsapp"
                  type="tel"
                  placeholder="(00) 90000-0000"
                  required
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                />
              </div>
              <div className="lh-field">
                <label htmlFor="equipe">Tamanho da equipe</label>
                <select
                  id="equipe"
                  value={form.equipe}
                  onChange={(e) => setForm({ ...form, equipe: e.target.value })}
                >
                  <option value="1 a 2 advogados">1 a 2 advogados</option>
                  <option value="3 a 10 colaboradores">3 a 10 colaboradores</option>
                  <option value="11 a 30 colaboradores">11 a 30 colaboradores</option>
                  <option value="Mais de 30 colaboradores">Mais de 30 colaboradores</option>
                </select>
              </div>
            </div>

            <div className="lh-field">
              <label htmlFor="plano">Plano de interesse</label>
              <select
                id="plano"
                value={form.plano}
                onChange={(e) => setForm({ ...form, plano: e.target.value })}
              >
                {PLANS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id}
                  </option>
                ))}
              </select>
            </div>

            <button type="submit" className="lh-btn lh-btn-primary lh-btn-full">
              <span>Agendar Demonstração pelo WhatsApp</span>
              <Icon name="arrowRight" size={16} />
            </button>
            <p className="lh-feedback" role="status" aria-live="polite">{feedback}</p>
          </form>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="lh-footer">
        <div className="lh-container lh-footer-inner">
          <div>
            <strong>LEGALHUB — Everything for Legal Operations</strong>
            <p>Seu escritório. Um só lugar.</p>
          </div>
          <span>© {new Date().getFullYear()} LEGALHUB. Todos os direitos reservados.</span>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
