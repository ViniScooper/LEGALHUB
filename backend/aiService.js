import https from 'https';
import zlib from 'zlib';

// Cascata de modelos ativos verificados na conta Groq
const GROQ_MODELS = [
  process.env.GROQ_MODEL,
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
].filter(Boolean);

function addDaysIso(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Extrai texto legível de buffers TXT/MD/CSV ou PDFs simples sem dependências nativas pesadas.
 */
export function extractTextFromBuffer(buffer, fileName = '', mimeType = '') {
  if (!buffer || !buffer.length) return '';
  const lowerName = String(fileName || '').toLowerCase();
  const isPdf = mimeType === 'application/pdf' || lowerName.endsWith('.pdf') || buffer.slice(0, 4).toString() === '%PDF';

  if (!isPdf) {
    return buffer.toString('utf8').replace(/\u0000/g, '').trim().slice(0, 14000);
  }

  // Parser PDF leve em JS puro: descomprime streams FlateDecode e extrai literais Tj/TJ
  const chunks = [];
  const raw = buffer.toString('latin1');
  const extractPdfLiterals = (text) => {
    const out = [];
    const litRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let m;
    while ((m = litRe.exec(text)) !== null) {
      out.push(
        m[1]
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, ' ')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\')
      );
    }
    const tjArrRe = /\[([^\]]{1,4000})\]\s*TJ/g;
    while ((m = tjArrRe.exec(text)) !== null) {
      const inner = m[1];
      const strRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let sm;
      let line = '';
      while ((sm = strRe.exec(inner)) !== null) {
        line += sm[1]
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\');
      }
      if (line.trim()) out.push(line);
    }
    return out.join(' ');
  };

  let pos = 0;
  while (pos < buffer.length) {
    const startIdx = buffer.indexOf(Buffer.from('stream'), pos);
    if (startIdx === -1) break;
    let dataStart = startIdx + 6;
    if (buffer[dataStart] === 0x0d && buffer[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buffer[dataStart] === 0x0a || buffer[dataStart] === 0x0d) dataStart += 1;

    const endIdx = buffer.indexOf(Buffer.from('endstream'), dataStart);
    if (endIdx === -1) break;
    let dataEnd = endIdx;
    while (dataEnd > dataStart && (buffer[dataEnd - 1] === 0x0a || buffer[dataEnd - 1] === 0x0d)) {
      dataEnd -= 1;
    }

    const slice = buffer.subarray(dataStart, dataEnd);
    let decoded = null;
    try {
      decoded = zlib.inflateSync(slice).toString('latin1');
    } catch {
      try {
        decoded = zlib.inflateRawSync(slice).toString('latin1');
      } catch {
        decoded = slice.toString('latin1');
      }
    }
    if (decoded && (decoded.includes('Tj') || decoded.includes('TJ'))) {
      const txt = extractPdfLiterals(decoded);
      if (txt.trim()) chunks.push(txt);
    }
    pos = endIdx + 9;
    if (chunks.join(' ').length > 14000) break;
  }

  let result = chunks.join('\n').replace(/\s{2,}/g, ' ').trim();
  if (result.length < 40) {
    // Fallback para PDFs sem compressão
    const direct = extractPdfLiterals(raw).trim();
    if (direct.length > result.length) result = direct;
  }
  return result.slice(0, 14000);
}

function buildFallbackResponse({ taskType, prompt, caseContext }) {
  const ctxTitle = caseContext?.title ? `referente ao processo "${caseContext.title}"` : 'para o caso informado';
  const cnjInfo = caseContext?.cnjNumber ? ` (CNJ: ${caseContext.cnjNumber})` : '';

  const templates = {
    rascunho: {
      response: `### Minuta Estruturada — LegalHub IA (Modo Contingência)\n\n**Objeto:** ${ctxTitle}${cnjInfo}\n\n**I. DOS FATOS**\nConforme relato apresentado ("${prompt.slice(0, 220)}"), verifica-se a necessidade de tutela jurisdicional célere para resguardar os direitos da parte autora.\n\n**II. DO DIREITO**\nAplicam-se os preceitos da Constituição Federal (art. 5º, XXXV e LIV) e do Código de Processo Civil (arts. 300 e 319), demonstrando-se a probabilidade do direito e o perigo de dano.\n\n**III. DOS PEDIDOS**\n1. Concessão da tutela pretendida;\n2. Citação da parte ré para contestar no prazo legal;\n3. Condenação em custas e honorários sucumbenciais.\n\n*Nota: Revise datas, valores, documentos anexos e fundamentação específica antes do protocolo.*`,
      suggestedDeadline: {
        title: `Revisar e protocolar peça${caseContext?.title ? ` — ${caseContext.title.slice(0, 60)}` : ''}`,
        dueDate: addDaysIso(3),
        deadlineType: 'protocolo',
        priority: 'alta',
      },
    },
    resumo: {
      response: `### Resumo Executivo — LegalHub IA (Modo Contingência)\n\n**Análise ${ctxTitle}${cnjInfo}:**\n- **Síntese:** ${prompt.slice(0, 260)}\n- **Pontos de atenção:** Conferir intimações recentes, validar provas documentais juntadas e checar tempestividade dos próximos atos.\n- **Próximo passo recomendado:** Alinhar estratégia com o cliente e registrar andamento na timeline do processo.`,
      suggestedDeadline: {
        title: 'Conferir documentos e comunicar cliente sobre andamento',
        dueDate: addDaysIso(2),
        deadlineType: 'interno',
        priority: 'media',
      },
    },
    prazos: {
      response: `### Triagem de Prazos — LegalHub IA (Modo Contingência)\n\nCom base na solicitação ("${prompt.slice(0, 220)}"), recomenda-se atenção redobrada à contagem em dias úteis (art. 219 do CPC) e confirmação de eventuais feriados forenses locais.\n\n**Sugestão de controle:**\n- Criar alerta preventivo D-2 antes da data fatal;\n- Conferir publicação no DJe/DJEN e sistema do tribunal.`,
      suggestedDeadline: {
        title: `Prazo processual identificado${caseContext?.title ? ` — ${caseContext.title.slice(0, 50)}` : ''}`,
        dueDate: addDaysIso(5),
        deadlineType: 'fatal',
        priority: 'alta',
      },
    },
    clausulas: {
      response: `### Revisão Contratual — LegalHub IA (Modo Contingência)\n\n**Escopo:** ${prompt.slice(0, 240)}\n\n**Checklist de cláusulas críticas:**\n1. Objeto, escopo e entregáveis claros;\n2. Preço, reajuste, multa moratória e juros;\n3. Rescisão motivada/imotivada e aviso prévio;\n4. Confidencialidade e adequação à LGPD (Lei 13.709/2018);\n5. Foro de eleição e cláusula de mediação/arbitragem.`,
      suggestedDeadline: {
        title: 'Enviar minuta contratual revisada para aprovação',
        dueDate: addDaysIso(2),
        deadlineType: 'revisao',
        priority: 'media',
      },
    },
  };

  templates.peticao = templates.rascunho;
  templates.contrato = templates.clausulas;

  const selected = templates[taskType] || {
    response: `### Orientação Jurídica — LegalHub IA (Modo Contingência)\n\nRecebi sua solicitação ${ctxTitle}${cnjInfo}:\n> "${prompt.slice(0, 260)}"\n\n**Recomendação inicial:**\n1. Documentar os fatos e organizar comprovantes no módulo de Documentos;\n2. Verificar se há prazo processual em aberto vinculado ao caso;\n3. Registrar a deliberação na linha do tempo do processo.`,
    suggestedDeadline: null,
  };

  return {
    response: selected.response,
    suggestedDeadline: selected.suggestedDeadline,
    model: 'fallback-local',
  };
}

function callGroqApi(apiKey, model, messages, useJsonFormat = true, timeoutMs = 25000) {
  const bodyObj = {
    model,
    temperature: 0.3,
    max_tokens: 1800,
    messages,
  };
  if (useJsonFormat) {
    bodyObj.response_format = { type: 'json_object' };
  }
  const bodyBuf = Buffer.from(JSON.stringify(bodyObj), 'utf8');

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.groq.com',
        port: 443,
        path: '/openai/v1/chat/completions',
        method: 'POST',
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': bodyBuf.length,
          Authorization: `Bearer ${apiKey}`,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`Groq HTTP ${res.statusCode}: ${raw.slice(0, 260)}`));
          }
          try {
            const parsed = JSON.parse(raw);
            const content = parsed?.choices?.[0]?.message?.content || '';
            return resolve({ content, model: parsed?.model || model });
          } catch (e) {
            return reject(new Error(`Resposta inválida da Groq: ${e.message}`));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Timeout Groq após ${timeoutMs}ms`));
    });
    req.on('error', (err) => reject(err));
    req.write(bodyBuf);
    req.end();
  });
}

function tryParseAiJson(rawContent) {
  const text = String(rawContent || '').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try { return JSON.parse(fenced[1].trim()); } catch {}
    }
    const braceStart = text.indexOf('{');
    const braceEnd = text.lastIndexOf('}');
    if (braceStart >= 0 && braceEnd > braceStart) {
      try { return JSON.parse(text.slice(braceStart, braceEnd + 1)); } catch {}
    }
    return null;
  }
}

function normalizeSuggestedDeadline(candidate) {
  if (!candidate || typeof candidate !== 'object') return null;
  const title = String(candidate.title || '').trim();
  const dueDate = String(candidate.dueDate || '').trim();
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;

  const allowedPriorities = new Set(['alta', 'media', 'baixa', 'urgente']);
  const priority = allowedPriorities.has(String(candidate.priority || '').toLowerCase())
    ? String(candidate.priority).toLowerCase()
    : 'media';

  return {
    title: title.slice(0, 200),
    dueDate,
    deadlineType: String(candidate.deadlineType || 'interno').slice(0, 60),
    priority,
  };
}

export async function runLegalAi({ taskType = 'geral', prompt, caseContext = null }) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    throw new Error('O prompt para a IA não pode estar vazio.');
  }

  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    return buildFallbackResponse({ taskType, prompt: cleanPrompt, caseContext });
  }

  const today = new Date().toISOString().slice(0, 10);
  const contextText = caseContext
    ? `Contexto do processo: Título="${caseContext.title}", CNJ="${caseContext.cnjNumber || 'N/A'}", Tribunal="${caseContext.court || 'N/A'}", Área="${caseContext.area || 'N/A'}", Estágio="${caseContext.stage || 'N/A'}", Cliente="${caseContext.clientName || 'N/A'}", Notas="${String(caseContext.notes || '').slice(0, 600)}".`
    : 'Nenhum processo específico vinculado.';

  const systemPrompt = [
    'Você é a LegalHub IA, assistente jurídica sênior especializada em Direito Brasileiro (CPC, CC, CLT, CDC, CF/88, LGPD).',
    `Data de hoje: ${today}.`,
    'Responda sempre em português do Brasil claro, objetivo e profissional, usando Markdown leve na resposta.',
    'Não invente números de processo ou jurisprudências falsas; quando citar teses, deixe claro que devem ser conferidas pelo advogado.',
    'Retorne ESTRITAMENTE um objeto JSON válido com o formato:',
    '{ "response": "texto em markdown", "suggestedDeadline": null | { "title": "string", "dueDate": "YYYY-MM-DD", "deadlineType": "fatal|manifestacao|audiencia|protocolo|interno|revisao", "priority": "baixa|media|alta|urgente" } }',
    'Inclua suggestedDeadline somente quando fizer sentido criar um prazo acionável a partir da solicitação.',
  ].join('\n');

  const userMessage = `Tipo de tarefa: ${taskType}\n${contextText}\n\nSolicitação do usuário:\n${cleanPrompt.slice(0, 12000)}`;
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userMessage },
  ];

  let lastErr = null;
  for (const model of GROQ_MODELS) {
    try {
      const result = await callGroqApi(apiKey, model, messages, true);
      const jsonObj = tryParseAiJson(result.content);
      if (jsonObj && jsonObj.response) {
        return {
          response: String(jsonObj.response).trim(),
          suggestedDeadline: normalizeSuggestedDeadline(jsonObj.suggestedDeadline),
          model: result.model,
        };
      }
      return {
        response: String(result.content || '').trim() || 'Sem conteúdo retornado.',
        suggestedDeadline: null,
        model: result.model,
      };
    } catch (err) {
      lastErr = err;
      // Tenta sem response_format json_object se for erro de suporte JSON do modelo
      if (/json_validate_failed|response_format|400/i.test(err.message)) {
        try {
          const result2 = await callGroqApi(apiKey, model, messages, false);
          const jsonObj = tryParseAiJson(result2.content);
          return {
            response: jsonObj?.response ? String(jsonObj.response).trim() : String(result2.content || '').trim(),
            suggestedDeadline: normalizeSuggestedDeadline(jsonObj?.suggestedDeadline),
            model: result2.model,
          };
        } catch (err2) {
          lastErr = err2;
        }
      }
      console.warn(`[LegalHub AI] Modelo ${model} falhou (${lastErr.message}), tentando próximo...`);
    }
  }

  console.warn(`[LegalHub AI] Todos os modelos Groq falharam (${lastErr?.message}), retornando fallback.`);
  return buildFallbackResponse({ taskType, prompt: cleanPrompt, caseContext });
}
