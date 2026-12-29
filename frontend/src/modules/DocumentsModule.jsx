import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, formatDate, formatDateTime } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const CATEGORY_OPTIONS = [
  { value: 'peticao', label: 'Petição' },
  { value: 'contrato', label: 'Contrato' },
  { value: 'procuracao', label: 'Procuração' },
  { value: 'prova', label: 'Prova / Laudo' },
  { value: 'identificacao', label: 'Identificação' },
  { value: 'modelo', label: 'Modelo' },
  { value: 'coleta', label: 'Coleta (DocCollect)' },
  { value: 'outro', label: 'Outro' },
];

const CATEGORY_LABELS = {
  peticao: 'Petição',
  contrato: 'Contrato',
  procuracao: 'Procuração',
  prova: 'Prova / Laudo',
  identificacao: 'Identificação',
  modelo: 'Modelo',
  coleta: 'Coleta',
  outro: 'Outro',
  geral: 'Geral',
};

const CATEGORY_BADGES = {
  peticao: 'badge-indigo',
  contrato: 'badge-blue',
  procuracao: 'badge-purple',
  prova: 'badge-teal',
  identificacao: 'badge-amber',
  modelo: 'badge-gray',
  coleta: 'badge-amber',
  outro: 'badge-gray',
  geral: 'badge-gray',
};

const STATUS_OPTIONS = [
  { value: 'ativo', label: 'Ativo / Enviado' },
  { value: 'recebido', label: 'Recebido' },
  { value: 'pendente', label: 'Pendente' },
  { value: 'modelo', label: 'Modelo' },
];

const STATUS_LABELS = {
  ativo: 'Ativo',
  recebido: 'Recebido',
  pendente: 'Pendente',
  modelo: 'Modelo',
};

const STATUS_BADGES = {
  ativo: 'badge-green',
  recebido: 'badge-teal',
  pendente: 'badge-amber',
  modelo: 'badge-indigo',
};

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;

function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '—';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function getSafeHref(url) {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function buildTemplates() {
  return [
    {
      id: 'contrato-honorarios',
      name: 'Contrato de Honorários Advocatícios',
      category: 'contrato',
      description: 'Contrato padrão com pro labore fixo, honorários de êxito, cláusula LGPD e foro.',
      body: [
        'CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS E HONORÁRIOS',
        '',
        'CONTRATANTE: {{CLIENTE_NOME}}, {{CLIENTE_TIPO}}, inscrito(a) no CPF/CNPJ sob o nº {{CLIENTE_DOCUMENTO}}, e-mail {{CLIENTE_EMAIL}}, telefone {{CLIENTE_TELEFONE}}.',
        '',
        'CONTRATADO: {{ESCRITORIO_NOME}}, representado por {{ADVOGADO_NOME}}{{ADVOGADO_OAB}}.',
        '',
        'CLÁUSULA 1ª — DO OBJETO',
        'O presente contrato tem por objeto a prestação de serviços jurídicos especializados na demanda: {{PROCESSO_TITULO}}{{PROCESSO_CNJ}}.',
        '',
        'CLÁUSULA 2ª — DOS HONORÁRIOS',
        'Pelos serviços prestados, o(a) CONTRATANTE pagará ao CONTRATADO o valor fixo de R$ _______________ (______________________________), a título de pro labore, acrescido de honorários de êxito equivalentes a 20% (vinte por cento) sobre o proveito econômico obtido na demanda.',
        '',
        'CLÁUSULA 3ª — DAS DESPESAS E CUSTAS PROCESSUAIS',
        'Todas as custas judiciais, taxas, emolumentos, perícias, cópias autenticadas e despesas de locomoção correrão por conta exclusiva do(a) CONTRATANTE, mediante comprovação.',
        '',
        'CLÁUSULA 4ª — DA CONFIDENCIALIDADE E LGPD',
        'As partes obrigam-se a manter absoluto sigilo sobre os documentos e informações compartilhados, observando integralmente a Lei nº 13.709/2018 (LGPD) e o Código de Ética e Disciplina da OAB.',
        '',
        'CLÁUSULA 5ª — DO FORO',
        'Para dirimir quaisquer controvérsias oriundas deste instrumento, as partes elegem o foro da comarca do domicílio do CONTRATADO, com renúncia a qualquer outro, por mais privilegiado que seja.',
        '',
        'Local e data: ________________________, {{DATA_HOJE}}.',
        '',
        '',
        '_________________________________________          _________________________________________',
        '{{CLIENTE_NOME}}                                   {{ESCRITORIO_NOME}}',
        'CONTRATANTE                                        CONTRATADO',
      ].join('\n'),
    },
    {
      id: 'procuracao-ad-judicia',
      name: 'Procuração Ad Judicia et Extra',
      category: 'procuracao',
      description: 'Outorga de poderes amplos para atuação judicial e extrajudicial em qualquer instância.',
      body: [
        'PROCURAÇÃO "AD JUDICIA ET EXTRA"',
        '',
        'OUTORGANTE: {{CLIENTE_NOME}}, {{CLIENTE_TIPO}}, inscrito(a) no CPF/CNPJ sob o nº {{CLIENTE_DOCUMENTO}}, e-mail {{CLIENTE_EMAIL}}, telefone {{CLIENTE_TELEFONE}}.',
        '',
        'OUTORGADO(A): {{ADVOGADO_NOME}}{{ADVOGADO_OAB}}, integrante da sociedade {{ESCRITORIO_NOME}}.',
        '',
        'PODERES:',
        'Por este instrumento particular de procuração, o(a) OUTORGANTE nomeia e constitui o(a) OUTORGADO(A) seu(sua) bastante procurador(a), conferindo-lhe amplos poderes da cláusula "ad judicia et extra", para o foro em geral, em qualquer Juízo, Instância ou Tribunal, bem como perante órgãos públicos e entidades privadas.',
        '',
        'Poderá, especialmente, atuar em relação à demanda {{PROCESSO_TITULO}}{{PROCESSO_CNJ}}, propor ações, apresentar defesas, interpor recursos, requerer diligências, desistir, transigir, firmar compromissos, receber e dar quitação, levantar alvarás, requerer justiça gratuita e substabelecer com ou sem reserva de poderes.',
        '',
        'Local e data: ________________________, {{DATA_HOJE}}.',
        '',
        '',
        '_________________________________________',
        '{{CLIENTE_NOME}}',
        'CPF/CNPJ: {{CLIENTE_DOCUMENTO}}',
      ].join('\n'),
    },
    {
      id: 'declaracao-hipossuficiencia',
      name: 'Declaração de Hipossuficiência',
      category: 'outro',
      description: 'Declaração para pedido de gratuidade de justiça nos termos do art. 98 e 99 do CPC.',
      body: [
        'DECLARAÇÃO DE HIPOSSUFICIÊNCIA ECONÔMICA',
        '',
        'Eu, {{CLIENTE_NOME}}, inscrito(a) no CPF/CNPJ sob o nº {{CLIENTE_DOCUMENTO}}, contato {{CLIENTE_TELEFONE}} / {{CLIENTE_EMAIL}}, DECLARO, sob as penas da lei e para os devidos fins do art. 98 e seguintes do Código de Processo Civil (Lei nº 13.105/2015), não possuir condições financeiras de arcar com as custas processuais, despesas e honorários advocatícios sem prejuízo do próprio sustento e de minha família.',
        '',
        'Por ser expressão da verdade, firmo a presente declaração para que produza seus efeitos legais no processo {{PROCESSO_TITULO}}{{PROCESSO_CNJ}}.',
        '',
        'Local e data: ________________________, {{DATA_HOJE}}.',
        '',
        '',
        '_________________________________________',
        '{{CLIENTE_NOME}}',
        'CPF/CNPJ: {{CLIENTE_DOCUMENTO}}',
      ].join('\n'),
    },
  ];
}

function interpolateTemplate(templateText, { client, legalCase, user, firm }) {
  const today = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const replacements = {
    CLIENTE_NOME: client?.name || '[NOME DO CLIENTE]',
    CLIENTE_TIPO: client?.type === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física',
    CLIENTE_DOCUMENTO: client?.document || '[CPF/CNPJ]',
    CLIENTE_EMAIL: client?.email || '[E-MAIL]',
    CLIENTE_TELEFONE: client?.phone || '[TELEFONE]',
    CLIENTE_QUALIFICACAO: client?.type === 'PJ' ? 'pessoa jurídica de direito privado' : 'brasileiro(a)',
    PROCESSO_TITULO: legalCase?.title || '[DESCRIÇÃO DA DEMANDA]',
    PROCESSO_CNJ: legalCase?.cnjNumber ? ` (Processo nº ${legalCase.cnjNumber})` : '',
    ESCRITORIO_NOME: firm?.name || 'Escritório de Advocacia',
    ADVOGADO_NOME: user?.name || '[NOME DO ADVOGADO]',
    ADVOGADO_OAB: user?.oab ? `, ${user.oab}` : '',
    DATA_HOJE: today,
    VALOR_FIXO: '__________',
  };

  return String(templateText || '').replace(/\{\{([A-Z0-9_]+)\}\}/g, (_match, key) => {
    return Object.prototype.hasOwnProperty.call(replacements, key) ? replacements[key] : _match;
  });
}

export default function DocumentsModule() {
  const { user, firm } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState('ged');
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState([]);
  const [clients, setClients] = useState([]);
  const [cases, setCases] = useState([]);

  // Filtros GED
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modal de Upload
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadForm, setUploadForm] = useState({
    title: '',
    category: 'prova',
    clientId: '',
    caseId: '',
    contentText: '',
    file: null,
  });

  // Modal DocCollect
  const [collectOpen, setCollectOpen] = useState(false);
  const [creatingCollect, setCreatingCollect] = useState(false);
  const [collectForm, setCollectForm] = useState({
    title: '',
    category: 'coleta',
    clientId: '',
    caseId: '',
    contentText: '',
  });
  const [createdCollectDoc, setCreatedCollectDoc] = useState(null);

  // Modal de visualização de documento (conteúdo / detalhes)
  const [previewDoc, setPreviewDoc] = useState(null);

  // Modelos & Procurações
  const builtInTemplates = useMemo(() => buildTemplates(), []);
  const [selectedTemplateId, setSelectedTemplateId] = useState(builtInTemplates[0].id);
  const [tplClientId, setTplClientId] = useState('');
  const [tplCaseId, setTplCaseId] = useState('');
  const [tplTitle, setTplTitle] = useState(builtInTemplates[0].name);
  const [tplText, setTplText] = useState(() =>
    interpolateTemplate(builtInTemplates[0].body, { client: null, legalCase: null, user, firm })
  );
  const [savingTpl, setSavingTpl] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, clientsRes, casesRes] = await Promise.all([
        api.getDocuments(),
        api.getClients(),
        api.getCases(),
      ]);
      setDocuments(Array.isArray(docsRes) ? docsRes : []);
      setClients(Array.isArray(clientsRes) ? clientsRes : []);
      setCases(Array.isArray(casesRes) ? casesRes : []);
    } catch (err) {
      toast.error(err.message || 'Erro ao carregar documentos.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Suporta ?novo=1 vindo do botão rápido da topbar/sidebar
  useEffect(() => {
    if (searchParams.get('novo') === '1') {
      setUploadOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('novo');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Combina templates built-in com modelos salvos no Oracle
  const allTemplates = useMemo(() => {
    const dbTemplates = documents
      .filter((d) => d.category === 'modelo' && d.contentText)
      .map((d) => ({
        id: `db-${d.id}`,
        name: d.title,
        category: 'modelo',
        description: 'Modelo salvo no GED do escritório.',
        body: d.contentText,
      }));
    return [...builtInTemplates, ...dbTemplates];
  }, [builtInTemplates, documents]);

  // Regenera texto ao trocar modelo/cliente/processo
  const applyTemplate = useCallback(
    (templateId, clientId, caseId) => {
      const tpl = allTemplates.find((t) => t.id === templateId) || allTemplates[0];
      const client = clients.find((c) => c.id === clientId) || null;
      const legalCase = cases.find((c) => c.id === caseId) || null;
      setSelectedTemplateId(tpl.id);
      setTplTitle(client ? `${tpl.name} — ${client.name}` : tpl.name);
      setTplText(interpolateTemplate(tpl.body, { client, legalCase, user, firm }));
    },
    [allTemplates, clients, cases, user, firm]
  );

  // Filtragem search-first do GED
  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((doc) => {
      if (categoryFilter && doc.category !== categoryFilter) return false;
      if (statusFilter) {
        if (statusFilter === 'modelo') {
          if (doc.status !== 'modelo' && doc.category !== 'modelo') return false;
        } else if (doc.status !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return [doc.title, doc.fileName, doc.clientName, doc.caseTitle, doc.category]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q));
    });
  }, [documents, search, categoryFilter, statusFilter]);

  const collectDocs = useMemo(
    () => documents.filter((d) => Boolean(d.collectToken)),
    [documents]
  );

  const stats = useMemo(() => {
    const total = documents.length;
    const pendingCollect = collectDocs.filter((d) => d.status === 'pendente').length;
    const received = documents.filter((d) => d.status === 'recebido').length;
    const models = documents.filter((d) => d.category === 'modelo' || d.status === 'modelo').length;
    return { total, pendingCollect, received, models };
  }, [documents, collectDocs]);

  const copyToClipboard = async (text, label = 'Link') => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copiado para a área de transferência.`);
    } catch {
      toast.error('Não foi possível copiar automaticamente.');
    }
  };

  const getCollectUrl = (token) => `${window.location.origin}/coleta/${encodeURIComponent(token)}`;

  const getWhatsAppShareUrl = (doc) => {
    const url = getCollectUrl(doc.collectToken);
    const clientName = doc.clientName ? `Olá, ${doc.clientName}!` : 'Olá!';
    const firmLabel = firm?.name ? ` (${firm.name})` : '';
    const message = `${clientName} Aqui é do escritório${firmLabel}. Precisamos que você envie o documento "${doc.title}" pelo nosso portal seguro DocCollect:\n\n${url}\n\nQualquer dúvida, estamos à disposição.`;
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (file && file.size > MAX_FILE_SIZE_BYTES) {
      toast.error('O arquivo excede o limite máximo de 15 MB.');
      e.target.value = '';
      return;
    }
    setUploadForm((prev) => ({
      ...prev,
      file,
      title: prev.title.trim() ? prev.title : file ? file.name.replace(/\.[^.]+$/, '') : '',
    }));
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!uploadForm.file) {
      toast.error('Selecione um arquivo para enviar.');
      return;
    }
    if (!uploadForm.title.trim()) {
      toast.error('Informe o título do documento.');
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', uploadForm.file);
      fd.append('title', uploadForm.title.trim());
      fd.append('category', uploadForm.category);
      if (uploadForm.clientId) fd.append('clientId', uploadForm.clientId);
      if (uploadForm.caseId) fd.append('caseId', uploadForm.caseId);
      if (uploadForm.contentText.trim()) fd.append('contentText', uploadForm.contentText.trim());

      const created = await api.uploadDocument(fd);
      setDocuments((prev) => [created, ...prev]);
      const storageLabel = created?.storage === 'oci' ? 'OCI Object Storage' : 'armazenamento seguro';
      toast.success(`Documento enviado com sucesso (${storageLabel}).`);
      setUploadOpen(false);
      setUploadForm({
        title: '',
        category: 'prova',
        clientId: '',
        caseId: '',
        contentText: '',
        file: null,
      });
    } catch (err) {
      toast.error(err.message || 'Falha ao enviar documento.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateCollect = async (e) => {
    e.preventDefault();
    if (!collectForm.title.trim()) {
      toast.error('Descreva qual documento será solicitado ao cliente.');
      return;
    }

    setCreatingCollect(true);
    try {
      // Backend espera generateCollectLink: true (e/ou category: 'coleta') para gerar o token DocCollect
      const created = await api.createDocument({
        title: collectForm.title.trim(),
        category: collectForm.category || 'coleta',
        clientId: collectForm.clientId || null,
        caseId: collectForm.caseId || null,
        status: 'pendente',
        generateCollectLink: true,
        contentText: collectForm.contentText.trim(),
      });
      setDocuments((prev) => [created, ...prev]);
      setCreatedCollectDoc(created);
      toast.success('Link DocCollect gerado com sucesso!');
    } catch (err) {
      toast.error(err.message || 'Erro ao gerar link de coleta.');
    } finally {
      setCreatingCollect(false);
    }
  };

  const closeCollectModal = () => {
    setCollectOpen(false);
    setCreatedCollectDoc(null);
    setCollectForm({
      title: '',
      category: 'coleta',
      clientId: '',
      caseId: '',
      contentText: '',
    });
  };

  const handleDeleteDocument = async (doc) => {
    const confirmed = window.confirm(`Deseja remover permanentemente "${doc.title}"?`);
    if (!confirmed) return;

    try {
      await api.deleteDocument(doc.id);
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
      toast.success('Documento removido.');
    } catch (err) {
      toast.error(err.message || 'Erro ao remover documento.');
    }
  };

  const handleSaveTemplateToGed = async () => {
    if (!tplTitle.trim() || !tplText.trim()) {
      toast.error('Informe título e conteúdo do documento.');
      return;
    }
    const tpl = allTemplates.find((t) => t.id === selectedTemplateId);
    const saveCategory = tpl?.category === 'procuracao' ? 'procuracao' : tpl?.category === 'contrato' ? 'contrato' : 'outro';

    setSavingTpl(true);
    try {
      const created = await api.createDocument({
        title: tplTitle.trim(),
        category: saveCategory,
        clientId: tplClientId || null,
        caseId: tplCaseId || null,
        status: 'ativo',
        contentText: tplText,
      });
      setDocuments((prev) => [created, ...prev]);
      toast.success('Documento gerado e salvo no GED.');
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar documento no GED.');
    } finally {
      setSavingTpl(false);
    }
  };

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Documentos & GED</h1>
          <p className="page-subtitle">
            Gestão eletrônica de documentos na nuvem, coleta segura DocCollect e gerador de contratos.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setCollectOpen(true)}
          >
            <Icon name="link" size={16} />
            Gerar Link DocCollect
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setUploadOpen(true)}
          >
            <Icon name="upload" size={16} />
            Enviar Documento
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="kpi-grid no-print">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Total no Acervo</span>
            <span className="kpi-icon"><Icon name="folder" size={18} /></span>
          </div>
          <div className="kpi-value">{stats.total}</div>
          <div className="kpi-meta">Documentos indexados no GED</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Coletas Pendentes</span>
            <span className="kpi-icon"><Icon name="link" size={18} /></span>
          </div>
          <div className="kpi-value">{stats.pendingCollect}</div>
          <div className="kpi-meta">Links DocCollect aguardando envio</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Recebidos</span>
            <span className="kpi-icon"><Icon name="checkCircle" size={18} /></span>
          </div>
          <div className="kpi-value">{stats.received}</div>
          <div className="kpi-meta">Enviados por clientes / conferidos</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Modelos Prontos</span>
            <span className="kpi-icon"><Icon name="fileText" size={18} /></span>
          </div>
          <div className="kpi-value">{builtInTemplates.length + stats.models}</div>
          <div className="kpi-meta">Contratos e procurações dinâmicos</div>
        </div>
      </div>

      {/* Abas */}
      <div className="tabs no-print" role="tablist" aria-label="Seções de Documentos">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ged'}
          className={`tab ${activeTab === 'ged' ? 'active' : ''}`}
          onClick={() => setActiveTab('ged')}
        >
          Todos os Documentos (GED)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'coleta'}
          className={`tab ${activeTab === 'coleta' ? 'active' : ''}`}
          onClick={() => setActiveTab('coleta')}
        >
          Coleta por Link (DocCollect)
          {stats.pendingCollect > 0 ? ` · ${stats.pendingCollect}` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'modelos'}
          className={`tab ${activeTab === 'modelos' ? 'active' : ''}`}
          onClick={() => setActiveTab('modelos')}
        >
          Modelos de Contratos & Procurações
        </button>
      </div>

      {loading ? (
        <div className="card">
          <div className="loading-state">
            <span className="spinner" />
            <span>Carregando acervo documental...</span>
          </div>
        </div>
      ) : (
        <>
          {/* ABA 1: GED SEARCH-FIRST */}
          {activeTab === 'ged' && (
            <div className="card">
              <div className="toolbar">
                <div className="toolbar-left">
                  <div className="search-box" style={{ flex: '1 1 200px', minWidth: 0, maxWidth: '100%' }}>
                    <span className="search-box-icon"><Icon name="search" size={15} /></span>
                    <input
                      type="search"
                      className="input"
                      placeholder="Buscar por título, arquivo, cliente ou processo..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      aria-label="Buscar documentos"
                    />
                  </div>
                  <select
                    className="select"
                    style={{ flex: '1 1 150px', width: 'auto', minWidth: 0, maxWidth: '100%' }}
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filtrar por categoria"
                  >
                    <option value="">Todas as categorias</option>
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <select
                    className="select"
                    style={{ flex: '1 1 140px', width: 'auto', minWidth: 0, maxWidth: '100%' }}
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filtrar por status"
                  >
                    <option value="">Todos os status</option>
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div className="toolbar-right">
                  <span className="text-xs text-muted">
                    {filteredDocs.length} {filteredDocs.length === 1 ? 'resultado' : 'resultados'}
                  </span>
                </div>
              </div>

              {filteredDocs.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-state-icon"><Icon name="folderOpen" size={36} /></span>
                  <strong>Nenhum documento encontrado</strong>
                  <p>Ajuste os filtros de busca ou envie um novo arquivo para o bucket OCI do escritório.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setUploadOpen(true)}>
                    Enviar primeiro documento
                  </button>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Documento</th>
                        <th>Categoria</th>
                        <th>Cliente / Processo</th>
                        <th>Tamanho</th>
                        <th>Status</th>
                        <th>Criado em</th>
                        <th style={{ textAlign: 'right' }}>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDocs.map((doc) => {
                        const safeUrl = getSafeHref(doc.fileUrl);
                        return (
                          <tr key={doc.id}>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{doc.title}</strong>
                                <span className="text-xs text-muted">
                                  {doc.fileName || (doc.collectToken ? 'Aguardando upload externo' : 'Documento em texto')}
                                </span>
                              </div>
                            </td>
                            <td>
                              <span className={`badge ${CATEGORY_BADGES[doc.category] || 'badge-gray'}`}>
                                {CATEGORY_LABELS[doc.category] || doc.category}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                <span className="text-sm">{doc.clientName || '—'}</span>
                                {doc.caseTitle && (
                                  <span className="text-xs text-muted truncate" style={{ maxWidth: 220 }}>
                                    {doc.caseTitle}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="text-sm">{formatFileSize(doc.fileSize)}</td>
                            <td>
                              <span className={`badge ${STATUS_BADGES[doc.status] || 'badge-gray'}`}>
                                {STATUS_LABELS[doc.status] || doc.status}
                              </span>
                            </td>
                            <td className="text-xs text-muted">{formatDate(doc.createdAt)}</td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="table-actions" style={{ justifyContent: 'flex-end' }}>
                                {safeUrl && (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn btn-secondary btn-sm"
                                  >
                                    Abrir
                                  </a>
                                )}
                                {doc.contentText && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => setPreviewDoc(doc)}
                                  >
                                    Ver
                                  </button>
                                )}
                                {doc.collectToken && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => copyToClipboard(getCollectUrl(doc.collectToken), 'Link DocCollect')}
                                    title="Copiar link DocCollect"
                                  >
                                    <Icon name="copy" size={15} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-danger btn-icon btn-sm"
                                  onClick={() => handleDeleteDocument(doc)}
                                  title="Excluir documento"
                                  aria-label={`Excluir ${doc.title}`}
                                >
                                  <Icon name="trash" size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ABA 2: DOCCOLLECT */}
          {activeTab === 'coleta' && (
            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Coleta Segura de Documentos (DocCollect)</h2>
                  <p className="card-subtitle">
                    Gere um link exclusivo e sem senha para o cliente enviar PDFs e fotos direto para o GED.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setCollectOpen(true)}
                >
                  <Icon name="link" size={16} />
                  Novo Link de Coleta
                </button>
              </div>

              {collectDocs.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-state-icon"><Icon name="link" size={36} /></span>
                  <strong>Nenhuma solicitação DocCollect ativa</strong>
                  <p>Crie um link público de envio para solicitar RG, comprovantes ou notas fiscais via WhatsApp.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setCollectOpen(true)}>
                    Gerar primeiro link
                  </button>
                </div>
              ) : (
                <div className="grid-2">
                  {collectDocs.map((doc) => {
                    const url = getCollectUrl(doc.collectToken);
                    const safeUrl = getSafeHref(doc.fileUrl);
                    return (
                      <div
                        key={doc.id}
                        className="card"
                        style={{ background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: 12 }}
                      >
                        <div className="flex justify-between items-center gap-2" style={{ flexWrap: 'wrap' }}>
                          <span className={`badge ${STATUS_BADGES[doc.status] || 'badge-amber'}`}>
                            {STATUS_LABELS[doc.status] || doc.status}
                          </span>
                          <span className="text-xs text-muted">{formatDateTime(doc.createdAt)}</span>
                        </div>

                        <div>
                          <strong style={{ color: 'var(--text)', fontSize: '0.95rem' }}>{doc.title}</strong>
                          <div className="text-xs text-muted mt-2">
                            Cliente: {doc.clientName || 'Não vinculado'}
                            {doc.caseTitle ? ` · ${doc.caseTitle}` : ''}
                          </div>
                        </div>

                        <div
                          className="font-mono text-xs"
                          style={{
                            padding: '8px 10px',
                            borderRadius: 8,
                            background: 'var(--input-bg)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-soft)',
                            wordBreak: 'break-all',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {url}
                        </div>

                        {doc.fileName && (
                          <div className="text-xs text-green">
                            Arquivo recebido: <strong>{doc.fileName}</strong> ({formatFileSize(doc.fileSize)})
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2" style={{ marginTop: 'auto' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => copyToClipboard(url, 'Link DocCollect')}
                          >
                            <Icon name="copy" size={15} />
                            Copiar Link
                          </button>
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-ghost btn-sm"
                          >
                            Abrir Portal
                          </a>
                          <a
                            href={getWhatsAppShareUrl(doc)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-success btn-sm"
                          >
                            Enviar no WhatsApp
                          </a>
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-primary btn-sm"
                            >
                              Baixar Arquivo
                            </a>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger btn-icon btn-sm"
                            style={{ marginLeft: 'auto' }}
                            onClick={() => handleDeleteDocument(doc)}
                            aria-label={`Excluir coleta ${doc.title}`}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ABA 3: MODELOS DE CONTRATOS & PROCURAÇÕES */}
          {activeTab === 'modelos' && (
            <div className="grid-2" style={{ alignItems: 'start' }}>
              <div className="card no-print">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Configurar Modelo</h2>
                    <p className="card-subtitle">
                      Selecione um cliente para preencher automaticamente os campos da minuta.
                    </p>
                  </div>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label className="label" htmlFor="tpl-select">Modelo base</label>
                    <select
                      id="tpl-select"
                      className="select"
                      value={selectedTemplateId}
                      onChange={(e) => applyTemplate(e.target.value, tplClientId, tplCaseId)}
                    >
                      {allTemplates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                      ))}
                    </select>
                    <span className="field-hint">
                      {allTemplates.find((t) => t.id === selectedTemplateId)?.description}
                    </span>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="tpl-client">Cliente (autopreenchimento)</label>
                    <select
                      id="tpl-client"
                      className="select"
                      value={tplClientId}
                      onChange={(e) => {
                        const nextClientId = e.target.value;
                        setTplClientId(nextClientId);
                        applyTemplate(selectedTemplateId, nextClientId, tplCaseId);
                      }}
                    >
                      <option value="">— Selecionar cliente —</option>
                      {clients.map((client) => (
                        <option key={client.id} value={client.id}>
                          {client.name} {client.document ? `(${client.document})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="tpl-case">Processo vinculado (opcional)</label>
                    <select
                      id="tpl-case"
                      className="select"
                      value={tplCaseId}
                      onChange={(e) => {
                        const nextCaseId = e.target.value;
                        setTplCaseId(nextCaseId);
                        applyTemplate(selectedTemplateId, tplClientId, nextCaseId);
                      }}
                    >
                      <option value="">— Nenhum processo —</option>
                      {cases.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title} {item.cnjNumber ? `(${item.cnjNumber})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="tpl-title">Título ao salvar no GED</label>
                    <input
                      id="tpl-title"
                      type="text"
                      className="input"
                      value={tplTitle}
                      onChange={(e) => setTplTitle(e.target.value)}
                      placeholder="Ex: Contrato de Honorários — Maria Silva"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2 mt-2">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleSaveTemplateToGed}
                      disabled={savingTpl}
                    >
                      {savingTpl ? 'Salvando...' : 'Salvar no GED'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => window.print()}
                    >
                      <Icon name="printer" size={15} />
                      Imprimir / Salvar PDF
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => copyToClipboard(tplText, 'Texto do modelo')}
                    >
                      <Icon name="copy" size={15} />
                      Copiar Texto
                    </button>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header no-print">
                  <div>
                    <h2 className="card-title">Editor & Visualização para Impressão</h2>
                    <p className="card-subtitle">Edite livremente antes de imprimir ou arquivar no GED.</p>
                  </div>
                </div>

                {/* Área editável apenas na tela */}
                <div className="no-print">
                  <textarea
                    className="textarea"
                    style={{ minHeight: 460, fontSize: '0.88rem', lineHeight: 1.65 }}
                    value={tplText}
                    onChange={(e) => setTplText(e.target.value)}
                    aria-label="Conteúdo do contrato ou procuração"
                  />
                </div>

                {/* Versão formatada para impressão/PDF */}
                <div
                  style={{
                    marginTop: 12,
                    padding: '20px 24px',
                    borderRadius: 12,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-elevated)',
                    whiteSpace: 'pre-wrap',
                    fontSize: '0.88rem',
                    lineHeight: 1.75,
                    overflowWrap: 'anywhere',
                    wordBreak: 'break-word',
                    color: 'var(--text)',
                  }}
                >
                  {tplText}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* MODAL: UPLOAD REAL OCI */}
      {uploadOpen && (
        <div className="modal-backdrop no-print" role="dialog" aria-modal="true" aria-labelledby="upload-modal-title">
          <div className="modal">
            <div className="modal-header">
              <h3 className="modal-title" id="upload-modal-title">Enviar Documento (OCI Storage)</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => setUploadOpen(false)}
                aria-label="Fechar"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
            <form onSubmit={handleUploadSubmit}>
              <div className="modal-body form-grid">
                <div className="field">
                  <label className="label" htmlFor="upload-file">Arquivo (máx. 15 MB)</label>
                  <input
                    id="upload-file"
                    type="file"
                    className="input"
                    onChange={handleFileChange}
                    required
                  />
                  {uploadForm.file && (
                    <span className="field-hint">
                      Selecionado: {uploadForm.file.name} ({formatFileSize(uploadForm.file.size)})
                    </span>
                  )}
                </div>

                <div className="field">
                  <label className="label" htmlFor="upload-title">Título do documento</label>
                  <input
                    id="upload-title"
                    type="text"
                    className="input"
                    value={uploadForm.title}
                    onChange={(e) => setUploadForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Ex: Laudo Médico Pericial"
                    required
                  />
                </div>

                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="upload-category">Categoria</label>
                    <select
                      id="upload-category"
                      className="select"
                      value={uploadForm.category}
                      onChange={(e) => setUploadForm((p) => ({ ...p, category: e.target.value }))}
                    >
                      {CATEGORY_OPTIONS.filter((o) => o.value !== 'coleta').map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="upload-client">Cliente (opcional)</label>
                    <select
                      id="upload-client"
                      className="select"
                      value={uploadForm.clientId}
                      onChange={(e) => setUploadForm((p) => ({ ...p, clientId: e.target.value }))}
                    >
                      <option value="">Nenhum</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label className="label" htmlFor="upload-case">Processo vinculado (opcional)</label>
                  <select
                    id="upload-case"
                    className="select"
                    value={uploadForm.caseId}
                    onChange={(e) => setUploadForm((p) => ({ ...p, caseId: e.target.value }))}
                  >
                    <option value="">Nenhum</option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="label" htmlFor="upload-notes">Observações / resumo (opcional)</label>
                  <textarea
                    id="upload-notes"
                    className="textarea"
                    style={{ minHeight: 74 }}
                    value={uploadForm.contentText}
                    onChange={(e) => setUploadForm((p) => ({ ...p, contentText: e.target.value }))}
                    placeholder="Contexto ou notas para busca futura..."
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setUploadOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={uploading}>
                  {uploading ? 'Enviando...' : 'Fazer Upload'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: GERAR LINK DOCCOLLECT */}
      {collectOpen && (
        <div className="modal-backdrop no-print" role="dialog" aria-modal="true" aria-labelledby="collect-modal-title">
          <div className="modal">
            <div className="modal-header">
              <h3 className="modal-title" id="collect-modal-title">
                {createdCollectDoc ? 'Link DocCollect Pronto!' : 'Gerar Link de Coleta (DocCollect)'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={closeCollectModal}
                aria-label="Fechar"
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            {createdCollectDoc ? (
              <>
                <div className="modal-body form-grid">
                  <p className="text-sm text-soft">
                    Envie o link abaixo para o cliente fazer upload seguro direto no GED:
                  </p>
                  <div
                    className="font-mono text-sm"
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: 'var(--input-bg)',
                      border: '1px solid var(--primary-border)',
                      color: 'var(--text)',
                      wordBreak: 'break-all',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {getCollectUrl(createdCollectDoc.collectToken)}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => copyToClipboard(getCollectUrl(createdCollectDoc.collectToken), 'Link DocCollect')}
                    >
                      <Icon name="copy" size={15} />
                      Copiar Link
                    </button>
                    <a
                      href={getCollectUrl(createdCollectDoc.collectToken)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary"
                    >
                      Abrir Portal
                    </a>
                    <a
                      href={getWhatsAppShareUrl(createdCollectDoc)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-success"
                    >
                      Enviar no WhatsApp
                    </a>
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-ghost" onClick={closeCollectModal}>
                    Fechar
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={handleCreateCollect}>
                <div className="modal-body form-grid">
                  <div className="field">
                    <label className="label" htmlFor="collect-title">Documento solicitado</label>
                    <input
                      id="collect-title"
                      type="text"
                      className="input"
                      value={collectForm.title}
                      onChange={(e) => setCollectForm((p) => ({ ...p, title: e.target.value }))}
                      placeholder="Ex: RG, CPF e Comprovante de Residência"
                      required
                    />
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="collect-category">Categoria</label>
                      <select
                        id="collect-category"
                        className="select"
                        value={collectForm.category}
                        onChange={(e) => setCollectForm((p) => ({ ...p, category: e.target.value }))}
                      >
                        <option value="coleta">Coleta (DocCollect)</option>
                        <option value="identificacao">Identificação</option>
                        <option value="prova">Prova / Laudo</option>
                        <option value="contrato">Contrato</option>
                        <option value="procuracao">Procuração</option>
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="collect-client">Cliente (opcional)</label>
                      <select
                        id="collect-client"
                        className="select"
                        value={collectForm.clientId}
                        onChange={(e) => setCollectForm((p) => ({ ...p, clientId: e.target.value }))}
                      >
                        <option value="">Nenhum</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="collect-case">Processo vinculado (opcional)</label>
                    <select
                      id="collect-case"
                      className="select"
                      value={collectForm.caseId}
                      onChange={(e) => setCollectForm((p) => ({ ...p, caseId: e.target.value }))}
                    >
                      <option value="">Nenhum</option>
                      {cases.map((c) => (
                        <option key={c.id} value={c.id}>{c.title}</option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="collect-instructions">Instruções ao cliente (opcional)</label>
                    <textarea
                      id="collect-instructions"
                      className="textarea"
                      style={{ minHeight: 80 }}
                      value={collectForm.contentText}
                      onChange={(e) => setCollectForm((p) => ({ ...p, contentText: e.target.value }))}
                      placeholder="Ex: Envie fotos legíveis ou PDFs em boa resolução."
                    />
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-ghost" onClick={closeCollectModal}>
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={creatingCollect}>
                    {creatingCollect ? 'Gerando...' : 'Gerar Link Público'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL: VISUALIZAR CONTEÚDO DO DOCUMENTO */}
      {previewDoc && (
        <div className="modal-backdrop no-print" role="dialog" aria-modal="true" aria-labelledby="preview-doc-title">
          <div className="modal modal-lg">
            <div className="modal-header">
              <div>
                <h3 className="modal-title" id="preview-doc-title">{previewDoc.title}</h3>
                <p className="text-xs text-muted mt-2">
                  {CATEGORY_LABELS[previewDoc.category] || previewDoc.category} · {STATUS_LABELS[previewDoc.status] || previewDoc.status}
                  {previewDoc.clientName ? ` · ${previewDoc.clientName}` : ''}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={() => setPreviewDoc(null)}
                aria-label="Fechar"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="modal-body">
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '0.9rem',
                  lineHeight: 1.7,
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  color: 'var(--text-soft)',
                  background: 'var(--surface-2)',
                  padding: 18,
                  borderRadius: 12,
                  border: '1px solid var(--border)',
                }}
              >
                {previewDoc.contentText}
              </pre>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => copyToClipboard(previewDoc.contentText, 'Conteúdo')}
              >
                <Icon name="copy" size={15} />
                Copiar Texto
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setPreviewDoc(null)}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
