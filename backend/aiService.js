import https from 'https';

const GROQ_MODEL = 'llama-3.3-70b-versatile';

function addDaysIso(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function buildFallbackResponse({ taskType, prompt, caseContext }) {
  const ctxTitle = caseContext?.title ? `referente ao processo "${caseContext.title}"` : 'para o caso informado';
  const cnjInfo = caseContext?.cnjNumber ? ` (CNJ: ${caseContext.cnjNumber})` : '';

  const templates = {
    peticao: {
      response: `### Minuta Estruturada — LegalHub IA (Modo Local)\n\n**Objeto:** ${ctxTitle}${cnjInfo}\n\n**I. DOS FATOS**\nConforme relato apresentado ("${prompt.slice(0, 220)}"), verifica-se a necessidade de tutela jurisdicional célere para resguardar os direitos da parte autora.\n\n**II. DO DIREITO**\nAplicam-se os preceitos da Constituição Federal (art. 5º, XXXV e LIV) e do Código de Processo Civil (arts. 300 e 319), demonstrando-se a probabilidade do direito e o perigo de dano.\n\n**III. DOS PEDIDOS**\n1. Concessão da tutela pretendida;\n2. Citação da parte ré para contestar no prazo legal;\n3. Condenação em custas e honorários sucumbenciais.\n\n*Nota: Revise datas, valores, documentos anexos e fundamentação específica antes do protocolo.*`,
      suggestedDeadline: {
        title: `Revisar e protocolar peça${caseContext?.title ? ` — ${caseContext.title.slice(0, 60)}` : ''}`,
        dueDate: addDaysIso(3),
        deadlineType: 'protocolo',
        priority: 'alta',
      },
    },
    resumo: {
      response: `### Resumo Executivo — LegalHub IA (Modo Local)\n\n**Análise ${ctxTitle}${cnjInfo}:**\n- **Síntese:** ${prompt.slice(0, 260)}\n- **Pontos de atenção:** Conferir intimações recentes, validar provas documentais juntadas e checar tempestividade dos próximos atos.\n- **Próximo passo recomendado:** Alinhar estratégia com o cliente e registrar andamento na timeline do processo.`,
      suggestedDeadline: {
        title: 'Conferir documentos e intimar cliente sobre andamento',
        dueDate: addDaysIso(2),
        deadlineType: 'interno',
        priority: 'media',
      },
    },
    prazos: {
      response: `### Triagem de Prazos — LegalHub IA (Modo Local)\n\nCom base na solicitação ("${prompt.slice(0, 220)}"), recomenda-se atenção redobrada à contagem em dias úteis (art. 219 do CPC) e confirmação de eventuais feriados forenses locais.\n\n**Sugestão de controle:**\n- Criar alerta preventivo D-2 antes da data fatal;\n- Conferir publicação no DJe/DJEN e sistema do tribunal.`,
      suggestedDeadline: {
        title: `Prazo processual identificado${caseContext?.title ? ` — ${caseContext.title.slice(0, 50)}` : ''}`,
        dueDate: addDaysIso(5),
        deadlineType: 'fatal',
        priority: 'alta',
      },
    },
    jurisprudencia: {
      response: `### Pesquisa Jurisprudencial — LegalHub IA (Modo Local)\n\n**Tema pesquisado:** "${prompt.slice(0, 200)}"\n\n**Diretriz de busca recomendada:**\n- Consultar repositórios oficiais do STJ (Súmulas e Temas Repetitivos), STF (Repercussão Geral) e Tribunal Regional competente;\n- Priorizar julgados dos últimos 24 meses com ementa alinhada à tese defensiva ou autoral.\n\n*Conecte a chave GROQ_API_KEY ativa para sínteses jurídicas aprofundadas em tempo real.*`,
      suggestedDeadline: null,
    },
    contrato: {
      response: `### Revisão Contratual — LegalHub IA (Modo Local)\n\n**Escopo:** ${prompt.slice(0, 240)}\n\n**Checklist de cláusulas críticas:**\n1. Objeto, escopo e entregáveis claros;\n2. Preço, reajuste, multa moratória e juros;\n3. Rescisão motivada/imotivada e aviso prévio;\n4. Confidencialidade e adequação à LGPD (Lei 13.709/2018);\n5. Foro de eleição e cláusula de mediação/arbitragem.`,
      suggestedDeadline: {
        title: 'Enviar minuta contratual revisada para aprovação',
        dueDate: addDaysIso(2),
        deadlineType: 'revisao',
        priority: 'media',
      },
    },
  };

  const selected = templates[taskType] || {
    response: `### Orientação Jurídica — LegalHub IA (Modo Local)\n\nRecebi sua solicitação ${ctxTitle}${cnjInfo}:\n> "${prompt.slice(0, 260)}"\n\n**Recomendação inicial:**\n1. Documentar os fatos e organizar comprovantes no módulo de Documentos;\n2. Verificar se há prazo processual em aberto vinculado ao caso;\n3. Registrar a deliberação na linha do tempo do processo.\n\n*Observação: resposta gerada em contingência local pois a API externa da Groq não respondeu no momento.*`,
    suggestedDeadline: null,
  };

  return {
    response: selected.response,
    suggestedDeadline: selected.suggestedDeadline,
    model: 'fallback-local',
  };
}

function callGroqApi(apiKey, messages, timeoutMs = 25000) {
  const payload = JSON.stringify({
    model: GROQ_MODEL,
    temperature: 0.35,
    max_tokens: 1400,
    response_format: { type: 'json_object' },
    messages,
  });
  const bodyBuf = Buffer.from(payload, 'utf8');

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
            return reject(new Error(`Groq HTTP ${res.statusCode}: ${raw.slice(0, 240)}`));
          }
          try {
            const parsed = JSON.parse(raw);
            const content = parsed?.choices?.[0]?.message?.content || '';
            return resolve({ content, model: parsed?.model || GROQ_MODEL });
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

  const userMessage = `Tipo de tarefa: ${taskType}\n${contextText}\n\nSolicitação do usuário:\n${cleanPrompt}`;

  try {
    const result = await callGroqApi(apiKey, [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ]);

    try {
      const jsonObj = JSON.parse(result.content);
      const responseText = String(jsonObj.response || '').trim() || result.content;
      return {
        response: responseText,
        suggestedDeadline: normalizeSuggestedDeadline(jsonObj.suggestedDeadline),
        model: result.model,
      };
    } catch {
      return {
        response: result.content.trim() || 'Sem conteúdo retornado.',
        suggestedDeadline: null,
        model: result.model,
      };
    }
  } catch (err) {
    console.warn(`[LegalHub AI] Falha Groq (${err.message}), retornando fallback estruturado.`);
    return buildFallbackResponse({ taskType, prompt: cleanPrompt, caseContext });
  }
}
