import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, formatDate, formatDateTime } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Icon } from '../components/Icons';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.pdf', '.txt', '.md', '.csv'];

function formatFileSize(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(num / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

const TASK_MODES = [
  {
    id: 'resumo',
    icon: 'fileText',
    label: 'Resumo de Peça / Autos',
    shortLabel: 'Resumo',
    description: 'Síntese executiva dos fatos, teses, decisões e próximos passos processuais.',
    placeholder: 'Cole aqui trechos da petição, decisão, sentença ou descreva os autos para resumir...',
    examples: [
      {
        label: 'Resumo de sentença trabalhista',
        text: 'Resuma os principais pontos de uma sentença trabalhista parcialmente procedente que deferiu 30% de adicional de periculosidade e 1 hora extra diária com reflexos em FGTS e 13º, mas indeferiu o intervalo intrajornada por falta de prova testemunhal. Indique os próximos passos e riscos recursais.',
      },
      {
        label: 'Síntese de laudo pericial',
        text: 'Elabore um resumo executivo para o cliente explicando que o laudo pericial de engenharia confirmou 96,4% de execução da obra e saldo credor líquido de R$ 462.300,00, destacando o impacto nas alegações finais.',
      },
    ],
  },
  {
    id: 'clausulas',
    icon: 'shield',
    label: 'Revisão de Cláusulas de Risco',
    shortLabel: 'Cláusulas',
    description: 'Identifica cláusulas abusivas, multas desproporcionais, omissões e riscos LGPD.',
    placeholder: 'Cole as cláusulas do contrato ou minuta para revisão de riscos e sugestões de redação...',
    examples: [
      {
        label: 'Cláusula de multa e rescisão',
        text: 'Analise os riscos da cláusula: "Em caso de rescisão antecipada pela CONTRATANTE, incidirá multa compensatória equivalente a 50% do valor remanescente do contrato, sem aviso prévio, além de renúncia expressa ao direito de retenção ou compensação." Sugira redação equilibrada.',
      },
      {
        label: 'Cláusula de LGPD e foro',
        text: 'Revise um contrato de prestação de serviços B2B que não possui cláusula de proteção de dados (LGPD), prevê responsabilidade ilimitada da contratada e elege foro exclusivo no exterior. Aponte riscos e ajustes prioritários.',
      },
    ],
  },
  {
    id: 'prazos',
    icon: 'hourglass',
    label: 'Extração de Prazos',
    shortLabel: 'Prazos',
    description: 'Interpreta intimações/publicações, estima contagem em dias úteis e sugere alerta fatal.',
    placeholder: 'Cole o texto da intimação, publicação do DJe/DJEN ou despacho judicial...',
    examples: [
      {
        label: 'Intimação para contrarrazões',
        text: 'Publiquei no DJe em hoje: "Intime-se a parte autora para, no prazo de 15 (quinze) dias úteis, apresentar contrarrazões ao recurso de apelação interposto pela ré, sob pena de preclusão." Extraia o prazo, a providência e sugira um alerta preventivo.',
      },
      {
        label: 'Prazo recursal trabalhista',
        text: 'Sentença publicada no TRT6 hoje. Extraia o prazo legal para interposição de Recurso Ordinário (8 dias úteis, art. 895 CLT), requisitos de admissibilidade (preparo e custas) e sugira a criação do prazo fatal.',
      },
    ],
  },
  {
    id: 'rascunho',
    icon: 'penTool',
    label: 'Rascunho de Petição / Notificação',
    shortLabel: 'Rascunho',
    description: 'Gera estrutura pronta de petições, notificações extrajudiciais e manifestações.',
    placeholder: 'Descreva o tipo de peça, fatos principais, fundamento desejado e pedidos...',
    examples: [
      {
        label: 'Notificação extrajudicial de cobrança',
        text: 'Redija uma notificação extrajudicial amigável, porém firme, cobrando saldo de R$ 28.500,00 referente a medições de obra vencidas há 30 dias, concedendo prazo de 5 dias úteis para pagamento antes de medidas judiciais.',
      },
      {
        label: 'Petição de juntada de laudo',
        text: 'Elabore rascunho de manifestação simples concordando com o laudo pericial favorável que apurou crédito de R$ 462.300,00 e requerendo o encerramento da instrução com abertura de prazo para alegações finais.',
      },
    ],
  },
];

const TASK_LABELS = {
  resumo: 'Resumo de Peça / Autos',
  clausulas: 'Revisão de Cláusulas',
  prazos: 'Extração de Prazos',
  rascunho: 'Rascunho Jurídico',
  peticao: 'Minuta de Petição',
  contrato: 'Revisão Contratual',
  jurisprudencia: 'Pesquisa Jurisprudencial',
  geral: 'Consulta Jurídica',
};

const PRIORITY_BADGES = {
  urgente: { cls: 'badge-red', label: 'Urgente' },
  alta: { cls: 'badge-amber', label: 'Alta' },
  media: { cls: 'badge-indigo', label: 'Média' },
  baixa: { cls: 'badge-gray', label: 'Baixa' },
};

const DEADLINE_TYPE_LABELS = {
  fatal: 'Prazo Fatal',
  protocolo: 'Protocolo',
  manifestacao: 'Manifestação',
  audiencia: 'Audiência',
  revisao: 'Revisão',
  interno: 'Interno',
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
  if (!ok) throw new Error('Falha ao copiar para a área de transferência.');
}

function renderInlineMarkdown(line, keyPrefix) {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match;
  let tokenIdx = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={`${keyPrefix}-b-${tokenIdx++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={`${keyPrefix}-i-${tokenIdx++}`}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${tokenIdx++}`}
          className="font-mono"
          style={{
            background: 'var(--surface-2)',
            padding: '1px 5px',
            borderRadius: 5,
            fontSize: '0.84em',
            border: '1px solid var(--border)',
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

function FormattedMarkdown({ text }) {
  const blocks = useMemo(() => {
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const nodes = [];
    let listItems = [];
    let listType = null;

    const flushList = (keySeed) => {
      if (!listItems.length) return;
      const Tag = listType === 'ol' ? 'ol' : 'ul';
      nodes.push(
        <Tag
          key={`list-${keySeed}`}
          style={{
            paddingLeft: 22,
            margin: '8px 0 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            color: 'var(--text-soft)',
          }}
        >
          {listItems.map((item, idx) => (
            <li key={idx} style={{ fontSize: '0.91rem', lineHeight: 1.55 }}>
              {renderInlineMarkdown(item, `li-${keySeed}-${idx}`)}
            </li>
          ))}
        </Tag>
      );
      listItems = [];
      listType = null;
    };

    lines.forEach((rawLine, idx) => {
      const line = rawLine.trim();
      if (!line) {
        flushList(idx);
        return;
      }

      if (/^#{1,3}\s+/.test(line)) {
        flushList(idx);
        const headingText = line.replace(/^#{1,3}\s+/, '');
        const level = line.match(/^#+/)[0].length;
        nodes.push(
          <h4
            key={`h-${idx}`}
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: level === 1 ? '1.12rem' : level === 2 ? '1.02rem' : '0.96rem',
              fontWeight: 700,
              color: 'var(--text)',
              marginTop: nodes.length ? 14 : 0,
              marginBottom: 6,
            }}
          >
            {renderInlineMarkdown(headingText, `h-${idx}`)}
          </h4>
        );
        return;
      }

      if (/^>\s+/.test(line)) {
        flushList(idx);
        nodes.push(
          <blockquote
            key={`bq-${idx}`}
            style={{
              margin: '8px 0 12px',
              padding: '10px 14px',
              borderLeft: '3px solid var(--primary)',
              background: 'var(--primary-soft)',
              borderRadius: '0 8px 8px 0',
              fontSize: '0.89rem',
              color: 'var(--text-soft)',
            }}
          >
            {renderInlineMarkdown(line.replace(/^>\s+/, ''), `bq-${idx}`)}
          </blockquote>
        );
        return;
      }

      if (/^[-*•]\s+/.test(line)) {
        if (listType && listType !== 'ul') flushList(idx);
        listType = 'ul';
        listItems.push(line.replace(/^[-*•]\s+/, ''));
        return;
      }

      if (/^\d+\.\s+/.test(line)) {
        if (listType && listType !== 'ol') flushList(idx);
        listType = 'ol';
        listItems.push(line.replace(/^\d+\.\s+/, ''));
        return;
      }

      flushList(idx);
      nodes.push(
        <p
          key={`p-${idx}`}
          style={{
            marginBottom: 10,
            fontSize: '0.91rem',
            lineHeight: 1.62,
            color: 'var(--text-soft)',
          }}
        >
          {renderInlineMarkdown(line, `p-${idx}`)}
        </p>
      );
    });

    flushList('end');
    return nodes;
  }, [text]);

  return <div style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{blocks}</div>;
}

export default function LegalAiModule() {
  const { user, firm } = useAuth();
  const { toast } = useToast();
  const resultRef = useRef(null);
  const fileInputRef = useRef(null);

  const [mode, setMode] = useState('resumo');
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [attachedFile, setAttachedFile] = useState(null);
  const [cases, setCases] = useState([]);
  const [history, setHistory] = useState([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [running, setRunning] = useState(false);
  const [creatingDeadline, setCreatingDeadline] = useState(false);
  const [approvedDeadlineIds, setApprovedDeadlineIds] = useState(() => new Set());
  const [activeResult, setActiveResult] = useState(null);

  const currentMode = useMemo(
    () => TASK_MODES.find((m) => m.id === mode) || TASK_MODES[0],
    [mode]
  );

  const loadData = useCallback(async () => {
    setLoadingInit(true);
    try {
      const [casesData, historyData] = await Promise.all([
        api.getCases().catch(() => []),
        api.getAiHistory().catch(() => []),
      ]);
      setCases(Array.isArray(casesData) ? casesData : []);
      setHistory(Array.isArray(historyData) ? historyData : []);
    } catch (err) {
      toast.error(err.message || 'Erro ao carregar dados do assistente.');
    } finally {
      setLoadingInit(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!isAllowedExt) {
      toast.error('Formato não suportado. Envie arquivos PDF, TXT, MD ou CSV.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      toast.error('O arquivo excede o limite máximo de 10 MB.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setAttachedFile(file);
  };

  const handleRemoveFile = () => {
    setAttachedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt && !attachedFile) {
      toast.error('Descreva a solicitação, escolha um exemplo ou anexe um arquivo PDF/TXT.');
      return;
    }

    setRunning(true);
    try {
      let res;
      const effectivePrompt =
        cleanPrompt || `Realize a análise (${currentMode.shortLabel}) do documento anexado.`;

      if (attachedFile) {
        const formData = new FormData();
        formData.append('file', attachedFile);
        formData.append('taskType', mode);
        formData.append('prompt', effectivePrompt);
        if (selectedCaseId) {
          formData.append('caseId', selectedCaseId);
        }
        res = await api.runAiAssistFile(formData);
      } else {
        res = await api.runAiAssist({
          taskType: mode,
          prompt: effectivePrompt,
          caseId: selectedCaseId || undefined,
        });
      }

      const linkedCase = cases.find((c) => c.id === selectedCaseId);
      const nextResult = {
        id: res.id,
        taskType: mode,
        prompt: effectivePrompt,
        response: res.response || '',
        suggestedDeadline: res.suggestedDeadline || null,
        model: res.model || 'legalhub-ai',
        fileName: res.fileName || (attachedFile ? attachedFile.name : null),
        extractedChars: typeof res.extractedChars === 'number' ? res.extractedChars : null,
        caseId: selectedCaseId || null,
        caseTitle: linkedCase ? linkedCase.title : null,
        createdAt: res.createdAt || new Date().toISOString(),
        fromHistory: false,
      };

      setActiveResult(nextResult);
      setHistory((prev) => [
        {
          id: nextResult.id,
          taskType: nextResult.taskType,
          prompt: nextResult.prompt,
          response: nextResult.response,
          model: nextResult.model,
          fileName: nextResult.fileName,
          caseId: nextResult.caseId,
          caseTitle: nextResult.caseTitle,
          createdAt: nextResult.createdAt,
        },
        ...prev.filter((h) => h.id !== nextResult.id),
      ]);

      if (attachedFile) {
        handleRemoveFile();
      }
      toast.success('Análise jurídica concluída!');

      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 80);
    } catch (err) {
      toast.error(err.message || 'Não foi possível executar a análise.');
    } finally {
      setRunning(false);
    }
  };

  const handleCopyResponse = async () => {
    if (!activeResult?.response) return;
    try {
      await copyToClipboard(activeResult.response);
      toast.success('Resposta copiada para a área de transferência.');
    } catch {
      toast.error('Não foi possível copiar o texto.');
    }
  };

  const handleApproveDeadline = async () => {
    const dl = activeResult?.suggestedDeadline;
    if (!dl || approvedDeadlineIds.has(activeResult.id)) return;

    setCreatingDeadline(true);
    try {
      await api.createDeadline({
        caseId: activeResult.caseId || undefined,
        title: dl.title,
        dueDate: dl.dueDate,
        deadlineType: dl.deadlineType || 'interno',
        priority: dl.priority || 'media',
        notes: `Prazo sugerido pela Legal AI (${TASK_LABELS[activeResult.taskType] || activeResult.taskType}) e aprovado por ${user?.name || 'advogado'}.`,
      });
      setApprovedDeadlineIds((prev) => new Set(prev).add(activeResult.id));
      toast.success('Prazo aprovado e salvo na agenda processual!');
    } catch (err) {
      toast.error(err.message || 'Erro ao criar prazo sugerido.');
    } finally {
      setCreatingDeadline(false);
    }
  };

  const handleOpenHistoryItem = (item) => {
    setActiveResult({
      id: item.id,
      taskType: item.taskType || 'geral',
      prompt: item.prompt || '',
      response: item.response || '',
      suggestedDeadline: null,
      model: item.model || 'histórico',
      fileName: item.fileName || null,
      extractedChars: typeof item.extractedChars === 'number' ? item.extractedChars : null,
      caseId: item.caseId || null,
      caseTitle: item.caseTitle || null,
      createdAt: item.createdAt,
      fromHistory: true,
    });
    if (TASK_MODES.some((m) => m.id === item.taskType)) {
      setMode(item.taskType);
    }
    setPrompt(item.prompt || '');
    setSelectedCaseId(item.caseId || '');
    setTimeout(() => {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const isDeadlineApproved = activeResult ? approvedDeadlineIds.has(activeResult.id) : false;
  const isFallbackModel = activeResult?.model === 'fallback-local';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Legal AI — Assistente Jurídico</h1>
          <p className="page-subtitle">
            Inteligência aplicada para {firm?.name || 'seu escritório'}: análise de peças, cláusulas, prazos e rascunhos com aprovação humana.
          </p>
        </div>
        <div className="page-actions">
          <span className="badge badge-indigo">Human-in-the-Loop</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={loadData}
            disabled={loadingInit}
          >
            Atualizar histórico
          </button>
        </div>
      </div>

      {/* Mode Selection Cards */}
      <div className="grid-4 mb-4">
        {TASK_MODES.map((m) => {
          const isActive = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className="card"
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                padding: '15px 16px',
                minWidth: 0,
                width: '100%',
                borderColor: isActive ? 'var(--primary)' : 'var(--border)',
                background: isActive ? 'var(--primary-soft)' : 'var(--surface)',
                boxShadow: isActive ? '0 0 0 1px var(--primary-border)' : 'var(--shadow-sm)',
                transition: 'border-color 0.15s ease, background-color 0.15s ease, transform 0.15s ease',
              }}
              aria-pressed={isActive}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span style={{ color: isActive ? 'var(--primary)' : 'var(--text-soft)', display: 'inline-flex' }} aria-hidden="true"><Icon name={m.icon} size={20} /></span>
                {isActive && <span className="badge badge-indigo">Selecionado</span>}
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '0.92rem',
                  fontWeight: 700,
                  color: 'var(--text)',
                  marginBottom: 4,
                }}
              >
                {m.label}
              </div>
              <p className="text-xs text-muted" style={{ lineHeight: 1.45 }}>
                {m.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Main Split Layout: Prompt & Output + History */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 340px',
          gap: 18,
          alignItems: 'start',
        }}
        className="legal-ai-layout"
      >
        <style>{`
          @media (max-width: 1080px) {
            .legal-ai-layout {
              grid-template-columns: minmax(0, 1fr) !important;
            }
            .legal-ai-history {
              position: static !important;
            }
          }
        `}</style>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
          {/* Input Card */}
          <form className="card" onSubmit={handleAnalyze} style={{ minWidth: 0 }}>
            <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 className="card-title flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
                  <Icon name={currentMode.icon} size={18} style={{ color: 'var(--primary)' }} />
                  <span>{currentMode.label}</span>
                </h2>
                <p className="card-subtitle">
                  Vincule um processo real ou anexe um documento PDF/TXT para enriquecer a análise.
                </p>
              </div>
              <span className="badge badge-gray">Modo: {currentMode.shortLabel}</span>
            </div>

            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="ai-case-select">
                  Vincular a um processo (opcional)
                </label>
                <select
                  id="ai-case-select"
                  className="select"
                  value={selectedCaseId}
                  onChange={(e) => setSelectedCaseId(e.target.value)}
                >
                  <option value="">Sem vínculo específico (consulta avulsa)</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.cnjNumber ? `${c.cnjNumber} — ` : ''}
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="label" htmlFor="ai-prompt">
                    Descrição / Texto para análise
                  </label>
                  <span className="text-xs text-muted">Prompts de exemplo (1 clique):</span>
                </div>
                <div className="flex flex-wrap gap-2 mb-2">
                  {currentMode.examples.map((ex, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%' }}
                      onClick={() => setPrompt(ex.text)}
                    >
                      <Icon name="sparkles" size={15} />
                      <span>{ex.label}</span>
                    </button>
                  ))}
                </div>
                <textarea
                  id="ai-prompt"
                  className="textarea"
                  rows={6}
                  maxLength={6000}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={currentMode.placeholder}
                  required={!attachedFile}
                />
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="field-hint">
                    Revise sempre teses, datas e fundamentos antes do protocolo.
                  </span>
                  <span className="text-xs text-muted">{prompt.length}/6000</span>
                </div>
              </div>

              {/* Compact File Attachment Area */}
              <div className="field">
                <input
                  ref={fileInputRef}
                  id="ai-file-input"
                  type="file"
                  accept=".pdf,.txt,.md,.csv"
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />

                {!attachedFile ? (
                  <div className="flex items-center flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={running}
                    >
                      <Icon name="paperclip" size={14} />
                      <span>Anexar PDF ou TXT (opcional)</span>
                    </button>
                    <span className="text-xs text-muted">PDF, TXT, MD ou CSV · máx. 10 MB</span>
                  </div>
                ) : (
                  <div className="ai-file-preview">
                    <div className="ai-file-preview-info">
                      <span className="ai-file-preview-icon">
                        <Icon name="fileText" size={16} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <strong className="truncate" style={{ display: 'block', fontSize: '0.84rem', color: 'var(--text)' }}>
                          {attachedFile.name}
                        </strong>
                        <span className="text-xs text-muted">
                          {formatFileSize(attachedFile.size)} · Pronto para análise
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      onClick={handleRemoveFile}
                      disabled={running}
                      aria-label="Remover arquivo anexado"
                      title="Remover arquivo"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2 mt-2">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setPrompt('');
                    setSelectedCaseId('');
                    handleRemoveFile();
                  }}
                  disabled={running || (!prompt && !selectedCaseId && !attachedFile)}
                >
                  Limpar campos
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={running || (!prompt.trim() && !attachedFile)}
                >
                  {running ? (
                    <>
                      <span className="spinner spinner-sm" />
                      Analisando com Legal AI...
                    </>
                  ) : (
                    <><Icon name="zap" size={16} /><span>Analisar com Legal AI</span></>
                  )}
                </button>
              </div>
            </div>
          </form>

          {/* Response Card */}
          <div ref={resultRef} style={{ minWidth: 0 }}>
            {running && !activeResult && (
              <div className="card loading-state">
                <div className="spinner" />
                <span>Processando análise jurídica e verificando prazos acionáveis...</span>
              </div>
            )}

            {activeResult && (
              <div className="card" style={{ borderColor: 'var(--primary-border)', minWidth: 0 }}>
                <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="flex items-center flex-wrap gap-2 mb-1">
                      <h3 className="card-title">Resultado da Análise</h3>
                      <span className="badge badge-indigo">
                        {TASK_LABELS[activeResult.taskType] || activeResult.taskType}
                      </span>
                      {activeResult.model && (
                        <span className={`badge ${isFallbackModel ? 'badge-amber' : 'badge-gray'}`}>
                          {isFallbackModel ? 'Modo Contingência' : activeResult.model}
                        </span>
                      )}
                      {activeResult.fileName && (
                        <span className="badge badge-teal" title={activeResult.fileName}>
                          <Icon name="paperclip" size={12} />
                          <span style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {activeResult.fileName}
                          </span>
                        </span>
                      )}
                    </div>
                    <p className="card-subtitle">
                      {activeResult.caseTitle ? `Processo: ${activeResult.caseTitle} · ` : ''}
                      {activeResult.extractedChars !== null && activeResult.extractedChars !== undefined
                        ? `${activeResult.extractedChars.toLocaleString('pt-BR')} caracteres extraídos · `
                        : ''}
                      {formatDateTime(activeResult.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCopyResponse}
                  >
                    <Icon name="copy" size={15} />
                    <span>Copiar Resposta</span>
                  </button>
                </div>

                {/* Human-in-the-Loop Suggested Deadline */}
                {activeResult.suggestedDeadline && (
                  <div
                    className="mb-4"
                    style={{
                      padding: 16,
                      borderRadius: 'var(--radius)',
                      background: isDeadlineApproved ? 'var(--green-soft)' : 'var(--gold-soft)',
                      border: `1px solid ${
                        isDeadlineApproved ? 'var(--green)' : 'var(--gold)'
                      }`,
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 14,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                      <div className="flex items-center flex-wrap gap-2 mb-1">
                        <span
                          className={`badge ${isDeadlineApproved ? 'badge-green' : 'badge-amber'}`}
                        >
                          {isDeadlineApproved ? (
                            <><Icon name="check" size={15} /><span>Prazo Aprovado</span></>
                          ) : (
                            <><Icon name="alertTriangle" size={15} /><span>Sugestão de Prazo (Human-in-the-Loop)</span></>
                          )}
                        </span>
                        <span
                          className={`badge ${
                            PRIORITY_BADGES[activeResult.suggestedDeadline.priority]?.cls || 'badge-indigo'
                          }`}
                        >
                          {PRIORITY_BADGES[activeResult.suggestedDeadline.priority]?.label ||
                            activeResult.suggestedDeadline.priority}
                        </span>
                      </div>
                      <strong
                        style={{
                          display: 'block',
                          color: 'var(--text)',
                          fontSize: '0.94rem',
                          marginTop: 4,
                        }}
                      >
                        {activeResult.suggestedDeadline.title}
                      </strong>
                      <div className="text-xs text-soft mt-1 flex flex-wrap gap-3">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Icon name="calendar" size={15} /><span>Data sugerida: <strong>{formatDate(activeResult.suggestedDeadline.dueDate)}</strong></span></span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Icon name="tag" size={15} />
                          <span>Tipo:{' '}
                          <strong>
                            {DEADLINE_TYPE_LABELS[activeResult.suggestedDeadline.deadlineType] ||
                              activeResult.suggestedDeadline.deadlineType}
                          </strong></span>
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={`btn btn-sm ${isDeadlineApproved ? 'btn-success' : 'btn-primary'}`}
                      onClick={handleApproveDeadline}
                      disabled={creatingDeadline || isDeadlineApproved}
                    >
                      {isDeadlineApproved ? (
                        (<><Icon name="check" size={15} /><span>Criado na agenda</span></>)
                      ) : creatingDeadline ? (
                        <>
                          <span className="spinner spinner-sm" />
                          Salvando...
                        </>
                      ) : (
                        (<><Icon name="check" size={15} /><span>Aprovar e criar prazo</span></>)
                      )}
                    </button>
                  </div>
                )}

                <div
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius)',
                    padding: '16px 18px',
                  }}
                >
                  <FormattedMarkdown text={activeResult.response} />
                </div>

                <div className="divider" />
                <div className="text-xs text-muted">
                  <strong>Prompt enviado:</strong>{' '}
                  {activeResult.prompt.length > 220
                    ? `${activeResult.prompt.slice(0, 220)}…`
                    : activeResult.prompt}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* History Sidebar */}
        <aside className="card legal-ai-history" style={{ position: 'sticky', top: 82, minWidth: 0 }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">Histórico de Análises</h2>
              <p className="card-subtitle">{history.length} consulta(s) registrada(s)</p>
            </div>
          </div>

          {loadingInit ? (
            <div className="loading-state" style={{ padding: '28px 12px' }}>
              <div className="spinner spinner-sm" />
              <span>Carregando...</span>
            </div>
          ) : history.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 12px' }}>
              <span className="empty-state-icon" style={{ color: 'var(--primary)', display: 'inline-flex' }}><Icon name="cpu" size={20} /></span>
              <strong>Nenhuma análise ainda</strong>
              <p>Suas consultas à Legal AI ficarão salvas aqui para reabertura rápida.</p>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxHeight: 'calc(100vh - 220px)',
                overflowY: 'auto',
                paddingRight: 2,
              }}
            >
              {history.map((item) => {
                const isSelected = activeResult?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenHistoryItem(item)}
                    style={{
                      width: '100%',
                      minWidth: 0,
                      textAlign: 'left',
                      padding: '11px 12px',
                      borderRadius: 'var(--radius)',
                      border: `1px solid ${isSelected ? 'var(--primary)' : 'var(--border)'}`,
                      background: isSelected ? 'var(--primary-soft)' : 'var(--surface-2)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                      transition: 'border-color 0.14s ease, background-color 0.14s ease',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="badge badge-indigo" style={{ fontSize: '0.66rem' }}>
                        {TASK_LABELS[item.taskType] || item.taskType || 'Geral'}
                      </span>
                      <span className="text-xs text-muted">{formatDate(item.createdAt)}</span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        color: 'var(--text)',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        lineHeight: 1.38,
                      }}
                    >
                      {item.prompt || 'Consulta sem título'}
                    </div>
                    {item.caseTitle && (
                      <div className="text-xs text-muted flex items-center gap-1" style={{ minWidth: 0 }}>
                        <Icon name="folder" size={15} />
                        <span className="truncate">{item.caseTitle}</span>
                      </div>
                    )}
                    {item.fileName && (
                      <div className="text-xs text-muted flex items-center gap-1" style={{ minWidth: 0 }}>
                        <Icon name="paperclip" size={13} />
                        <span className="truncate">{item.fileName}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
