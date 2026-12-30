/**
 * djenService.js — Consulta Oficial ao Diário de Justiça Eletrônico Nacional (DJEN / CNJ)
 * Endpoint público gratuito: https://comunicaapi.pje.jus.br/api/v1/comunicacao
 */
import https from 'https';

function stripHtml(raw) {
  return String(raw || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function httpGetJson(url, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        timeout: timeoutMs,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'LEGALHUB/1.0 (+https://legalhub-phi.vercel.app)',
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(raw) });
          } catch {
            resolve({ status: res.statusCode, data: null, raw: raw.slice(0, 240) });
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timeout ao consultar API pública do DJEN (CNJ).'));
    });
    req.on('error', reject);
  });
}

export async function searchPublicationsDjen({
  numeroOab = '',
  ufOab = '',
  siglaTribunal = '',
  numeroProcesso = '',
  dataInicio = '',
  dataFim = '',
  pagina = 1,
  itensPorPagina = 15,
} = {}) {
  const cleanOab = String(numeroOab || '').replace(/\D/g, '');
  const cleanUf = String(ufOab || '').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 2);
  const cleanTrib = String(siglaTribunal || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
  const cleanProc = String(numeroProcesso || '').replace(/\D/g, '');
  const page = Math.max(1, Number(pagina) || 1);
  const limit = Math.min(30, Math.max(1, Number(itensPorPagina) || 15));

  if (!cleanOab && !cleanTrib && !cleanProc) {
    const err = new Error('Informe ao menos o número da OAB, um tribunal ou um número de processo CNJ.');
    err.statusCode = 400;
    throw err;
  }

  const params = new URLSearchParams();
  params.set('pagina', String(page));
  params.set('itensPorPagina', String(limit));
  if (cleanOab) params.set('numeroOab', cleanOab);
  if (cleanUf) params.set('ufOab', cleanUf);
  if (cleanTrib) params.set('siglaTribunal', cleanTrib);
  if (cleanProc) params.set('numeroProcesso', cleanProc);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dataInicio)) params.set('dataDisponibilizacaoInicio', dataInicio);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dataFim)) params.set('dataDisponibilizacaoFim', dataFim);

  const url = `https://comunicaapi.pje.jus.br/api/v1/comunicacao?${params.toString()}`;
  const res = await httpGetJson(url, 15000);

  if (res.status === 429) {
    const err = new Error('A API pública do DJEN (CNJ) limitou requisições momentaneamente. Aguarde alguns segundos.');
    err.statusCode = 429;
    throw err;
  }
  if (res.status < 200 || res.status >= 300 || !res.data) {
    const err = new Error(`API DJEN (CNJ) retornou HTTP ${res.status}. Tente novamente em instantes.`);
    err.statusCode = 502;
    throw err;
  }

  const rawItems = Array.isArray(res.data.items) ? res.data.items : [];
  const items = rawItems.map((it) => {
    const advs = Array.isArray(it.destinatarioadvogados)
      ? it.destinatarioadvogados
          .map((d) => d?.advogado)
          .filter(Boolean)
          .slice(0, 4)
          .map((a) => ({
            nome: a.nome || '',
            oab: a.numero_oab ? `${a.numero_oab}/${a.uf_oab || ''}` : '',
          }))
      : [];
    return {
      id: it.id,
      cnjNumber: it.numeroprocessocommascara || it.numero_processo || '',
      cnjDigits: it.numero_processo || '',
      tribunal: it.siglaTribunal || '',
      orgao: it.nomeOrgao || '',
      tipoComunicacao: it.tipoComunicacao || 'Comunicação',
      tipoDocumento: it.tipoDocumento || '',
      classe: it.nomeClasse || '',
      dataDisponibilizacao: it.data_disponibilizacao || '',
      link: it.link || null,
      texto: stripHtml(it.texto).slice(0, 3500),
      advogados: advs,
    };
  });

  return {
    total: Number(res.data.count || items.length),
    page,
    itensPorPagina: limit,
    items,
  };
}
