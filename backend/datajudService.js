/**
 * datajudService.js — Consulta Oficial à API Pública do DataJud (CNJ)
 * Suporta todos os tribunais estaduais (TJ), federais (TRF), trabalhistas (TRT) e superiores (STJ/TST/TSE/STM).
 * Faz auto-refresh da chave pública oficial da Wiki do CNJ caso retorne HTTP 401.
 */
import https from 'https';

const DEFAULT_PUBLIC_API_KEY =
  'TXpyMllLSUJIOW84aDU4bldtY2M6ZnQxaTN0WkxRcENaanQzWU9aRGw2dw==';

let cachedApiKey = (process.env.DATAJUD_API_KEY || DEFAULT_PUBLIC_API_KEY).trim();
let lastKeyRefreshMs = 0;

const TRIBUNAL_ESTADUAL = {
  '01': 'tjac', '02': 'tjal', '03': 'tjap', '04': 'tjam', '05': 'tjba',
  '06': 'tjce', '07': 'tjdft', '08': 'tjes', '09': 'tjgo', '10': 'tjma',
  '11': 'tjmt', '12': 'tjms', '13': 'tjmg', '14': 'tjpa', '15': 'tjpb',
  '16': 'tjpr', '17': 'tjpe', '18': 'tjpi', '19': 'tjrj', '20': 'tjrn',
  '21': 'tjrs', '22': 'tjro', '23': 'tjrr', '24': 'tjsc', '25': 'tjse',
  '26': 'tjsp', '27': 'tjto',
};

const TRIBUNAL_FEDERAL = {
  '01': 'trf1', '02': 'trf2', '03': 'trf3', '04': 'trf4', '05': 'trf5', '06': 'trf6',
};

const TRIBUNAL_SUPERIOR = {
  '1': 'stf',
  '2': 'cnj',
  '3': 'stj',
  '5': 'tst',
  '6': 'tse',
  '7': 'stm',
};

export function cleanCnjDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

export function formatCnj(digits) {
  const d = cleanCnjDigits(digits);
  if (d.length !== 20) return String(digits || '').trim();
  return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16, 20)}`;
}

export function resolveTribunalAlias(rawCnj) {
  const d = cleanCnjDigits(rawCnj);
  if (d.length !== 20) return null;
  const segment = d.slice(13, 14);
  const tr = d.slice(14, 16);

  if (segment === '8') return TRIBUNAL_ESTADUAL[tr] || null;
  if (segment === '4') return TRIBUNAL_FEDERAL[tr] || null;
  if (segment === '5') {
    const trNum = Number(tr);
    if (trNum >= 1 && trNum <= 24) return `trt${trNum}`;
    return 'tst';
  }
  if (segment === '6') return 'tse';
  if (segment === '7') return 'stm';
  if (segment === '3') return 'stj';
  return TRIBUNAL_SUPERIOR[segment] || null;
}

function guessAreaFromTribunal(alias, className = '', subjects = []) {
  const text = `${className} ${subjects.join(' ')}`.toLowerCase();
  if (alias?.startsWith('trt') || alias === 'tst' || /trabalh|reclamação trabalhista|rescis|horas extras/.test(text)) {
    return 'Trabalhista';
  }
  if (/previdenc|aposentador|benefício|inss|bpc|loas/.test(text)) return 'Previdenciário';
  if (/tribut|execução fiscal|icms|iss|irpj|csll|mandado de segurança/.test(text)) return 'Tributário';
  if (/família|divórcio|alimentos|guarda|inventário|sucess/.test(text)) return 'Família';
  if (/falência|recuperação judicial|empresar|societár|título extrajudicial/.test(text)) return 'Empresarial';
  return 'Cível';
}

function httpsGetText(url, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: timeoutMs }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, text: data }));
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
    req.on('error', reject);
  });
}

async function refreshPublicDatajudKey() {
  if (Date.now() - lastKeyRefreshMs < 60_000) return cachedApiKey;
  lastKeyRefreshMs = Date.now();
  try {
    const { status, text } = await httpsGetText('https://datajud-wiki.cnj.jus.br/api-publica/acesso', 10000);
    if (status === 200) {
      const clean = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const match = clean.match(/APIKey\s+([A-Za-z0-9+/=_-]{20,140})/i);
      if (match?.[1]) {
        cachedApiKey = match[1].trim();
        console.log('[DataJud] Chave pública oficial atualizada da Wiki do CNJ.');
      }
    }
  } catch (err) {
    console.warn(`[DataJud] Falha ao atualizar chave pública: ${err.message}`);
  }
  return cachedApiKey;
}

function postDatajudSearch(alias, digits, apiKey, timeoutMs = 15000) {
  const payload = JSON.stringify({
    size: 1,
    query: { match: { numeroProcesso: digits } },
  });
  const bodyBuf = Buffer.from(payload, 'utf8');

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api-publica.datajud.cnj.jus.br',
        port: 443,
        path: `/api_publica_${alias}/_search`,
        method: 'POST',
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': bodyBuf.length,
          Authorization: `APIKey ${apiKey}`,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(raw) });
          } catch {
            resolve({ status: res.statusCode, data: null, raw: raw.slice(0, 200) });
          }
        });
      }
    );
    req.on('timeout', () => { req.destroy(); reject(new Error(`Timeout DataJud (${alias})`)); });
    req.on('error', reject);
    req.write(bodyBuf);
    req.end();
  });
}

export async function lookupProcessByCnj(rawCnj) {
  const digits = cleanCnjDigits(rawCnj);
  if (digits.length !== 20) {
    const err = new Error('Informe um número CNJ válido com 20 dígitos (ex: 0000000-00.0000.8.17.0001).');
    err.statusCode = 400;
    throw err;
  }

  const alias = resolveTribunalAlias(digits);
  if (!alias) {
    const err = new Error('Não foi possível identificar o tribunal a partir deste número CNJ.');
    err.statusCode = 400;
    throw err;
  }

  let res = await postDatajudSearch(alias, digits, cachedApiKey);
  if (res.status === 401 || res.status === 403) {
    const refreshed = await refreshPublicDatajudKey();
    res = await postDatajudSearch(alias, digits, refreshed);
  }

  if (res.status < 200 || res.status >= 300) {
    const err = new Error(`API DataJud (${alias.toUpperCase()}) retornou HTTP ${res.status}. Tente novamente em instantes.`);
    err.statusCode = 502;
    throw err;
  }

  const src = res.data?.hits?.hits?.[0]?._source;
  if (!src) {
    return {
      found: false,
      cnjFormatted: formatCnj(digits),
      tribunalAlias: alias.toUpperCase(),
      message: `Processo não localizado na base pública do ${alias.toUpperCase()} (pode estar em segredo de justiça ou ainda não indexado no DataJud).`,
    };
  }

  const subjects = Array.isArray(src.assuntos)
    ? src.assuntos.map((a) => a?.nome).filter(Boolean)
    : [];
  const className = src.classe?.nome || 'Processo Judicial';
  const judgingBody = src.orgaoJulgador?.nome || '';
  const courtLabel = judgingBody ? `${alias.toUpperCase()} — ${judgingBody}` : alias.toUpperCase();

  const rawMovs = Array.isArray(src.movimentos) ? src.movimentos : [];
  const movements = rawMovs
    .slice()
    .sort((a, b) => String(b?.dataHora || '').localeCompare(String(a?.dataHora || '')))
    .slice(0, 12)
    .map((m) => {
      const comps = Array.isArray(m?.complementosTabelados)
        ? m.complementosTabelados.map((c) => c?.nome || c?.descricao).filter(Boolean).join(' · ')
        : '';
      return {
        date: m?.dataHora ? String(m.dataHora).slice(0, 10) : new Date().toISOString().slice(0, 10),
        title: m?.nome || 'Movimentação',
        description: comps || `Andamento importado do DataJud (${alias.toUpperCase()}).`,
        type: /senten|decis|despacho/i.test(m?.nome || '') ? 'decisao' : 'andamento',
      };
    });

  return {
    found: true,
    cnjFormatted: formatCnj(digits),
    tribunalAlias: alias.toUpperCase(),
    court: courtLabel,
    className,
    subjects,
    filingDate: src.dataAjuizamento ? String(src.dataAjuizamento).slice(0, 10) : null,
    judgingBody,
    degree: src.grau || null,
    areaGuess: guessAreaFromTribunal(alias, className, subjects),
    titleSuggested: `${className}${subjects[0] ? ` — ${subjects[0]}` : ''}`.slice(0, 220),
    movements,
    totalMovements: rawMovs.length,
  };
}
