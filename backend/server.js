import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import {
  executeOracleSql,
  col,
  ensureLegalHubSchema,
  isOrdsConfigured,
} from './oracleDb.js';
import { seedDatabase } from './seed.js';
import { uploadBufferToOci, UPLOADS_DIR } from './ociUpload.js';
import { runLegalAi, extractTextFromBuffer } from './aiService.js';
import { lookupProcessByCnj } from './datajudService.js';
import { searchPublicationsDjen } from './djenService.js';
import https from 'https';

const PORT = Number(process.env.PORT || 3010);
const JWT_SECRET = (process.env.JWT_SECRET || '').trim();
if (!JWT_SECRET) {
  console.error('[LegalHub] ERRO CRÍTICO: JWT_SECRET não definido no .env.');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1);

// ── CORS ─────────────────────────────────────────────────────────────
const rawCors = (process.env.CORS_ORIGINS || '*').trim();
const corsOptions =
  rawCors === '*'
    ? { origin: true, credentials: true }
    : {
        origin: rawCors.split(',').map((o) => o.trim()).filter(Boolean),
        credentials: true,
      };

app.use(cors(corsOptions));
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1h', fallthrough: true }));

// ── Multer (memória, máx 15MB) ───────────────────────────────────────
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

// ── Rate Limiter in-memory (proteção de auth e uploads públicos) ─────
const rateBuckets = new Map();
function createRateLimiter({ windowMs, max, keyPrefix }) {
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      rateBuckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > max) {
      const retrySec = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: `Muitas requisições. Tente novamente em ${retrySec}s.`,
      });
    }
    return next();
  };
}

// Limpeza periódica de buckets expirados
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets.entries()) {
    if (now > bucket.resetAt) rateBuckets.delete(key);
  }
}, 5 * 60 * 1000).unref();

const authRateLimit = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30, keyPrefix: 'auth' });
const collectUploadRateLimit = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, keyPrefix: 'collect' });

// ── Lock em memória por recurso (evita sobrescrita em TIMELINE_JSON) ─
const resourceLocks = new Map();
async function withResourceLock(key, fn) {
  const prev = resourceLocks.get(key) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  resourceLocks.set(key, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (resourceLocks.get(key) === next) {
      resourceLocks.delete(key);
    }
  }
}

// ── Helpers gerais ───────────────────────────────────────────────────
function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function cleanStr(val, maxLen = 500) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s) return null;
  return s.slice(0, maxLen);
}

function parseNumber(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeSearch(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function matchesSearch(haystackList, query) {
  const q = normalizeSearch(query);
  if (!q) return true;
  return haystackList.some((item) => normalizeSearch(item).includes(q));
}

function computeDaysRemaining(dueDateStr) {
  if (!dueDateStr || !/^\d{4}-\d{2}-\d{2}/.test(String(dueDateStr))) return null;
  const [y, m, d] = String(dueDateStr).slice(0, 10).split('-').map(Number);
  const due = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function mapFirm(row) {
  if (!row) return null;
  return {
    id: col(row, 'ID'),
    name: col(row, 'NAME'),
    cnpj: col(row, 'CNPJ') || null,
    plan: col(row, 'PLAN') || 'Pro',
    createdAt: col(row, 'CREATED_AT'),
  };
}

function isPlatformAdminEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  const list = String(process.env.SUPER_ADMIN_EMAILS || 'admin@legalhub.com.br')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(normalized);
}

function mapUser(row) {
  if (!row) return null;
  const email = col(row, 'EMAIL');
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    name: col(row, 'NAME'),
    email,
    role: col(row, 'ROLE'),
    oab: col(row, 'OAB') || null,
    avatarColor: col(row, 'AVATAR_COLOR') || '#2D5016',
    active: Number(col(row, 'ACTIVE') ?? 1) === 1,
    isPlatformAdmin: isPlatformAdminEmail(email),
    createdAt: col(row, 'CREATED_AT'),
  };
}

function mapRegistrationRequest(row, reviewerMap = new Map()) {
  if (!row) return null;
  const reviewedBy = col(row, 'REVIEWED_BY') || null;
  return {
    id: col(row, 'ID'),
    firmName: col(row, 'FIRM_NAME'),
    cnpj: col(row, 'CNPJ') || null,
    name: col(row, 'NAME'),
    email: col(row, 'EMAIL'),
    phone: col(row, 'PHONE') || null,
    oab: col(row, 'OAB') || null,
    plan: col(row, 'PLAN') || 'Pro',
    status: col(row, 'STATUS') || 'pending',
    reviewNotes: col(row, 'REVIEW_NOTES') || '',
    reviewedBy,
    reviewedByName: reviewedBy ? reviewerMap.get(reviewedBy) || null : null,
    reviewedAt: col(row, 'REVIEWED_AT') || null,
    createdAt: col(row, 'CREATED_AT'),
  };
}

function mapClient(row) {
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    name: col(row, 'NAME'),
    type: col(row, 'TYPE') || 'PF',
    document: col(row, 'DOCUMENT') || null,
    email: col(row, 'EMAIL') || null,
    phone: col(row, 'PHONE') || null,
    stage: col(row, 'STAGE') || 'lead',
    area: col(row, 'AREA') || null,
    origin: col(row, 'ORIGIN') || null,
    notes: col(row, 'NOTES') || '',
    createdAt: col(row, 'CREATED_AT'),
    updatedAt: col(row, 'UPDATED_AT'),
  };
}

function mapCase(row, clientMap = new Map(), userMap = new Map()) {
  const clientId = col(row, 'CLIENT_ID') || null;
  const responsibleId = col(row, 'RESPONSIBLE_ID') || null;
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    clientId,
    clientName: clientId ? clientMap.get(clientId) || null : null,
    cnjNumber: col(row, 'CNJ_NUMBER') || null,
    title: col(row, 'TITLE'),
    court: col(row, 'COURT') || null,
    area: col(row, 'AREA') || null,
    stage: col(row, 'STAGE') || 'distribuicao',
    responsibleId,
    responsibleName: responsibleId ? userMap.get(responsibleId) || null : null,
    caseValue: Number(col(row, 'CASE_VALUE') || 0),
    priority: col(row, 'PRIORITY') || 'media',
    timeline: safeJsonParse(col(row, 'TIMELINE_JSON'), []),
    notes: col(row, 'NOTES') || '',
    publicToken: col(row, 'PUBLIC_TOKEN') || null,
    createdAt: col(row, 'CREATED_AT'),
    updatedAt: col(row, 'UPDATED_AT'),
  };
}

function mapDeadline(row, caseMap = new Map(), userMap = new Map()) {
  const caseId = col(row, 'CASE_ID') || null;
  const responsibleId = col(row, 'RESPONSIBLE_ID') || null;
  const caseInfo = caseId ? caseMap.get(caseId) : null;
  const dueDate = col(row, 'DUE_DATE') || null;
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    caseId,
    caseTitle: caseInfo?.title || null,
    cnjNumber: caseInfo?.cnjNumber || null,
    title: col(row, 'TITLE'),
    dueDate,
    daysRemaining: computeDaysRemaining(dueDate),
    deadlineType: col(row, 'DEADLINE_TYPE') || 'interno',
    responsibleId,
    responsibleName: responsibleId ? userMap.get(responsibleId) || null : null,
    status: col(row, 'STATUS') || 'pendente',
    priority: col(row, 'PRIORITY') || 'media',
    notes: col(row, 'NOTES') || '',
    createdAt: col(row, 'CREATED_AT'),
  };
}

function mapDocument(row, caseMap = new Map(), clientMap = new Map(), userMap = new Map()) {
  const caseId = col(row, 'CASE_ID') || null;
  const clientId = col(row, 'CLIENT_ID') || null;
  const uploadedBy = col(row, 'UPLOADED_BY') || null;
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    caseId,
    caseTitle: caseId ? caseMap.get(caseId)?.title || null : null,
    clientId,
    clientName: clientId ? clientMap.get(clientId) || null : null,
    title: col(row, 'TITLE'),
    category: col(row, 'CATEGORY') || 'geral',
    fileUrl: col(row, 'FILE_URL') || null,
    fileName: col(row, 'FILE_NAME') || null,
    fileSize: Number(col(row, 'FILE_SIZE') || 0),
    collectToken: col(row, 'COLLECT_TOKEN') || null,
    status: col(row, 'STATUS') || 'ativo',
    contentText: col(row, 'CONTENT_TEXT') || '',
    uploadedBy,
    uploadedByName: uploadedBy ? userMap.get(uploadedBy) || null : null,
    createdAt: col(row, 'CREATED_AT'),
  };
}

function mapFinance(row, caseMap = new Map(), clientMap = new Map()) {
  const caseId = col(row, 'CASE_ID') || null;
  const clientId = col(row, 'CLIENT_ID') || null;
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    caseId,
    caseTitle: caseId ? caseMap.get(caseId)?.title || null : null,
    clientId,
    clientName: clientId ? clientMap.get(clientId) || null : null,
    title: col(row, 'TITLE'),
    txType: col(row, 'TX_TYPE'),
    category: col(row, 'CATEGORY') || 'outros',
    amount: Number(col(row, 'AMOUNT') || 0),
    dueDate: col(row, 'DUE_DATE') || null,
    status: col(row, 'STATUS') || 'pendente',
    notes: col(row, 'NOTES') || '',
    createdAt: col(row, 'CREATED_AT'),
  };
}

function mapCalculation(row, caseMap = new Map(), userMap = new Map()) {
  const caseId = col(row, 'CASE_ID') || null;
  const createdBy = col(row, 'CREATED_BY') || null;
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    caseId,
    caseTitle: caseId ? caseMap.get(caseId)?.title || null : null,
    title: col(row, 'TITLE'),
    principal: Number(col(row, 'PRINCIPAL') || 0),
    startDate: col(row, 'START_DATE') || null,
    endDate: col(row, 'END_DATE') || null,
    indexName: col(row, 'INDEX_NAME') || 'IPCA-E',
    interestMonthly: Number(col(row, 'INTEREST_MONTHLY') || 0),
    finePercent: Number(col(row, 'FINE_PERCENT') || 0),
    result: safeJsonParse(col(row, 'RESULT_JSON'), null),
    createdBy,
    createdByName: createdBy ? userMap.get(createdBy) || null : null,
    createdAt: col(row, 'CREATED_AT'),
  };
}

function mapJurisprudence(row) {
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    tribunal: col(row, 'TRIBUNAL') || '',
    processRef: col(row, 'PROCESS_REF') || '',
    relator: col(row, 'RELATOR') || '',
    theme: col(row, 'THEME'),
    summary: col(row, 'SUMMARY') || '',
    citation: col(row, 'CITATION') || '',
    tags: col(row, 'TAGS') || '',
    favorite: Number(col(row, 'FAVORITE') || 0) === 1,
    createdAt: col(row, 'CREATED_AT'),
  };
}

function mapAutomation(row) {
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    name: col(row, 'NAME'),
    triggerEvent: col(row, 'TRIGGER_EVENT') || 'manual',
    actionType: col(row, 'ACTION_TYPE') || 'send_notification',
    config: safeJsonParse(col(row, 'CONFIG_JSON'), {}),
    active: Number(col(row, 'ACTIVE') ?? 1) === 1,
    runCount: Number(col(row, 'RUN_COUNT') || 0),
    lastRunAt: col(row, 'LAST_RUN_AT') || null,
    createdAt: col(row, 'CREATED_AT'),
  };
}

function mapActivity(row, userMap = new Map()) {
  const userId = col(row, 'USER_ID') || null;
  return {
    id: col(row, 'ID'),
    firmId: col(row, 'FIRM_ID'),
    userId,
    userName: userId ? userMap.get(userId) || 'Sistema' : 'Sistema',
    action: col(row, 'ACTION'),
    entityType: col(row, 'ENTITY_TYPE') || null,
    entityId: col(row, 'ENTITY_ID') || null,
    details: col(row, 'DETAILS') || '',
    createdAt: col(row, 'CREATED_AT'),
  };
}

async function getFirmLookupMaps(firmId) {
  const [clientsRows, casesRows, usersRows] = await Promise.all([
    executeOracleSql('SELECT ID, NAME FROM LGH_CLIENTS WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT ID, TITLE, CNJ_NUMBER FROM LGH_CASES WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT ID, NAME FROM LGH_USERS WHERE FIRM_ID = :firmId', { firmId }),
  ]);

  const clientMap = new Map();
  for (const r of clientsRows) clientMap.set(col(r, 'ID'), col(r, 'NAME'));

  const caseMap = new Map();
  for (const r of casesRows) {
    caseMap.set(col(r, 'ID'), {
      title: col(r, 'TITLE'),
      cnjNumber: col(r, 'CNJ_NUMBER') || null,
    });
  }

  const userMap = new Map();
  for (const r of usersRows) userMap.set(col(r, 'ID'), col(r, 'NAME'));

  return { clientMap, caseMap, userMap };
}

async function logActivity(firmId, userId, action, entityType, entityId, details) {
  try {
    await executeOracleSql(
      `INSERT INTO LGH_ACTIVITY_LOG (ID, FIRM_ID, USER_ID, ACTION, ENTITY_TYPE, ENTITY_ID, DETAILS, CREATED_AT)
       VALUES (:id, :firmId, :userId, :action, :entityType, :entityId, :details, :createdAt)`,
      {
        id: crypto.randomUUID(),
        firmId,
        userId: userId || null,
        action: cleanStr(action, 120) || 'ACAO',
        entityType: cleanStr(entityType, 80),
        entityId: cleanStr(entityId, 64),
        details: cleanStr(details, 2000),
        createdAt: new Date().toISOString(),
      }
    );
  } catch (err) {
    console.warn(`[LegalHub ActivityLog] Falha ao gravar log: ${err.message}`);
  }
}

function issueToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      firmId: user.firmId,
      role: user.role,
      email: user.email,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// ── Middlewares Auth & RBAC ──────────────────────────────────────────
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token de autenticação não fornecido.' });
  }
  const token = header.slice(7).trim();
  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Sessão expirada ou token inválido.' });
  }

  const rows = await executeOracleSql(
    'SELECT ID, FIRM_ID, NAME, EMAIL, ROLE, OAB, AVATAR_COLOR, ACTIVE, CREATED_AT FROM LGH_USERS WHERE ID = :id',
    { id: decoded.sub }
  );
  if (!rows.length) {
    return res.status(401).json({ error: 'Usuário não encontrado.' });
  }
  const user = mapUser(rows[0]);
  if (!user.active) {
    return res.status(403).json({ error: 'Usuário desativado.' });
  }
  req.user = user;
  return next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Permissão insuficiente para esta operação.' });
    }
    return next();
  };
}

function requirePlatformAdmin(req, res, next) {
  if (!req.user || !req.user.isPlatformAdmin) {
    return res.status(403).json({ error: 'Acesso restrito ao administrador da plataforma.' });
  }
  return next();
}

// ── 1. Health Check ──────────────────────────────────────────────────
app.get('/api/health', async (_req, res) => {
  let dbStatus = isOrdsConfigured() ? 'Oracle ATP' : 'Oracle ATP (não configurado)';
  try {
    if (isOrdsConfigured()) {
      await executeOracleSql('SELECT 1 AS OK FROM DUAL', {}, 8000);
    }
  } catch (err) {
    dbStatus = `Oracle ATP (erro: ${err.message.slice(0, 80)})`;
  }
  return res.json({
    status: 'ok',
    service: 'LEGALHUB API',
    db: dbStatus,
    storage: `OCI ${process.env.OCI_BUCKET_NAME || 'legalhub-docs'}`,
    timestamp: new Date().toISOString(),
  });
});

// ── 2. Auth ──────────────────────────────────────────────────────────
app.post('/api/auth/login', authRateLimit, async (req, res) => {
  const email = cleanStr(req.body?.email, 255)?.toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Informe e-mail e senha.' });
  }

  const rows = await executeOracleSql(
    'SELECT ID, FIRM_ID, NAME, EMAIL, PASSWORD_HASH, ROLE, OAB, AVATAR_COLOR, ACTIVE, CREATED_AT FROM LGH_USERS WHERE LOWER(EMAIL) = :email',
    { email }
  );
  if (!rows.length) {
    const reqRows = await executeOracleSql(
      'SELECT STATUS FROM LGH_REGISTRATION_REQUESTS WHERE LOWER(EMAIL) = :email ORDER BY CREATED_AT DESC FETCH FIRST 1 ROWS ONLY',
      { email }
    );
    if (reqRows.length) {
      const reqStatus = String(col(reqRows[0], 'STATUS') || '').toLowerCase();
      if (reqStatus === 'pending') {
        return res.status(403).json({ error: 'Seu cadastro de escritório está aguardando aprovação do administrador.' });
      }
      if (reqStatus === 'rejected') {
        return res.status(403).json({ error: 'Sua solicitação de cadastro não foi aprovada. Entre em contato com o administrador.' });
      }
    }
    return res.status(401).json({ error: 'Credenciais inválidas.' });
  }

  const userRow = rows[0];
  const active = Number(col(userRow, 'ACTIVE') ?? 1) === 1;
  if (!active) {
    return res.status(403).json({ error: 'Usuário inativo. Contate o sócio responsável.' });
  }

  const validPassword = await bcrypt.compare(password, col(userRow, 'PASSWORD_HASH') || '');
  if (!validPassword) {
    return res.status(401).json({ error: 'Credenciais inválidas.' });
  }

  const user = mapUser(userRow);
  const firmRows = await executeOracleSql(
    'SELECT ID, NAME, CNPJ, PLAN, CREATED_AT FROM LGH_FIRMS WHERE ID = :id',
    { id: user.firmId }
  );
  const firm = mapFirm(firmRows[0]);
  const token = issueToken(user);

  await logActivity(user.firmId, user.id, 'LOGIN', 'user', user.id, `${user.name} acessou o sistema.`);
  return res.json({ token, user, firm });
});

app.post('/api/auth/register', authRateLimit, async (req, res) => {
  const name = cleanStr(req.body?.name, 180);
  const email = cleanStr(req.body?.email, 255)?.toLowerCase();
  const password = String(req.body?.password || '');
  const firmName = cleanStr(req.body?.firmName, 255) || `Escritório de ${name || 'Advocacia'}`;
  const cnpj = cleanStr(req.body?.cnpj, 40);
  const phone = cleanStr(req.body?.phone, 60);
  const oab = cleanStr(req.body?.oab, 80);
  const allowedPlans = ['Start', 'Pro', 'Enterprise'];
  const rawPlan = cleanStr(req.body?.plan, 40) || 'Pro';
  const plan = allowedPlans.includes(rawPlan) ? rawPlan : 'Pro';

  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Nome e e-mail válidos são obrigatórios.' });
  }
  if (!firmName || firmName.length < 3) {
    return res.status(400).json({ error: 'Informe o nome do escritório.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'A senha deve ter ao menos 6 caracteres.' });
  }

  const existing = await executeOracleSql(
    'SELECT ID FROM LGH_USERS WHERE LOWER(EMAIL) = :email',
    { email }
  );
  if (existing.length > 0) {
    return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });
  }

  const existingPending = await executeOracleSql(
    `SELECT ID FROM LGH_REGISTRATION_REQUESTS WHERE LOWER(EMAIL) = :email AND STATUS = 'pending'`,
    { email }
  );
  if (existingPending.length > 0) {
    return res.status(409).json({
      error: 'Já existe uma solicitação pendente para este e-mail. Aguarde a aprovação do administrador.',
    });
  }

  const now = new Date().toISOString();
  const requestId = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);

  await executeOracleSql(
    `INSERT INTO LGH_REGISTRATION_REQUESTS (
       ID, FIRM_NAME, CNPJ, NAME, EMAIL, PHONE, OAB, PASSWORD_HASH, PLAN, STATUS, CREATED_AT
     ) VALUES (
       :id, :firmName, :cnpj, :name, :email, :phone, :oab, :passwordHash, :plan, 'pending', :createdAt
     )`,
    {
      id: requestId,
      firmName,
      cnpj,
      name,
      email,
      phone,
      oab,
      passwordHash,
      plan,
      createdAt: now,
    }
  );

  return res.status(202).json({
    pendingApproval: true,
    message: 'Solicitação enviada com sucesso! Aguarde a aprovação do administrador para acessar o LEGALHUB.',
    request: {
      id: requestId,
      firmName,
      cnpj,
      name,
      email,
      phone,
      oab,
      plan,
      status: 'pending',
      createdAt: now,
    },
  });
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  const firmRows = await executeOracleSql(
    'SELECT ID, NAME, CNPJ, PLAN, CREATED_AT FROM LGH_FIRMS WHERE ID = :id',
    { id: req.user.firmId }
  );
  return res.json({ user: req.user, firm: mapFirm(firmRows[0]) });
});

// ── 3. Rotas Públicas DocCollect (sem JWT) ───────────────────────────
app.get('/api/collect/:token', async (req, res) => {
  const token = cleanStr(req.params.token, 120);
  if (!token) {
    return res.status(400).json({ error: 'Token inválido.' });
  }

  const rows = await executeOracleSql(
    'SELECT ID, FIRM_ID, TITLE, CATEGORY, FILE_NAME, FILE_SIZE, STATUS, CONTENT_TEXT, CREATED_AT FROM LGH_DOCUMENTS WHERE COLLECT_TOKEN = :token',
    { token }
  );
  if (!rows.length) {
    return res.status(404).json({ error: 'Solicitação de documento não encontrada ou expirada.' });
  }

  const doc = rows[0];
  const firmRows = await executeOracleSql(
    'SELECT NAME FROM LGH_FIRMS WHERE ID = :id',
    { id: col(doc, 'FIRM_ID') }
  );

  return res.json({
    id: col(doc, 'ID'),
    firmName: col(firmRows[0], 'NAME') || 'Escritório Jurídico',
    title: col(doc, 'TITLE'),
    category: col(doc, 'CATEGORY') || 'coleta',
    instructions: col(doc, 'CONTENT_TEXT') || '',
    status: col(doc, 'STATUS') || 'pendente',
    fileName: col(doc, 'FILE_NAME') || null,
    fileSize: Number(col(doc, 'FILE_SIZE') || 0),
    createdAt: col(doc, 'CREATED_AT'),
  });
});

app.post('/api/collect/:token/upload', collectUploadRateLimit, upload.single('file'), async (req, res) => {
  const token = cleanStr(req.params.token, 120);
  if (!token) {
    return res.status(400).json({ error: 'Token inválido.' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'Envie um arquivo no campo "file".' });
  }

  const rows = await executeOracleSql(
    'SELECT ID, FIRM_ID, TITLE FROM LGH_DOCUMENTS WHERE COLLECT_TOKEN = :token',
    { token }
  );
  if (!rows.length) {
    return res.status(404).json({ error: 'Solicitação de documento não encontrada.' });
  }

  const docId = col(rows[0], 'ID');
  const firmId = col(rows[0], 'FIRM_ID');
  const docTitle = col(rows[0], 'TITLE');

  const uploaded = await uploadBufferToOci(req.file.buffer, req.file.originalname, req.file.mimetype);

  await executeOracleSql(
    `UPDATE LGH_DOCUMENTS
        SET FILE_URL = :fileUrl,
            FILE_NAME = :fileName,
            FILE_SIZE = :fileSize,
            STATUS = 'recebido'
      WHERE ID = :id AND FIRM_ID = :firmId`,
    {
      fileUrl: uploaded.url,
      fileName: uploaded.fileName,
      fileSize: uploaded.size,
      id: docId,
      firmId,
    }
  );

  await logActivity(
    firmId,
    null,
    'DOCCOLLECT_RECEBIDO',
    'document',
    docId,
    `Documento "${req.file.originalname}" recebido via link DocCollect (${docTitle}).`
  );

  return res.json({
    ok: true,
    id: docId,
    status: 'recebido',
    fileName: uploaded.fileName,
    fileSize: uploaded.size,
    storage: uploaded.storage,
    message: 'Arquivo enviado com sucesso ao escritório!',
  });
});

// ── 4. Dashboard ─────────────────────────────────────────────────────
app.get('/api/dashboard', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const isIntern = req.user.role === 'estagiario';

  const [casesRows, deadlinesRows, clientsRows, financeRows, docsRows, autoRows, activityRows, usersRows] =
    await Promise.all([
      executeOracleSql('SELECT * FROM LGH_CASES WHERE FIRM_ID = :firmId ORDER BY UPDATED_AT DESC', { firmId }),
      executeOracleSql('SELECT * FROM LGH_DEADLINES WHERE FIRM_ID = :firmId ORDER BY DUE_DATE ASC', { firmId }),
      executeOracleSql('SELECT ID, NAME FROM LGH_CLIENTS WHERE FIRM_ID = :firmId', { firmId }),
      isIntern
        ? Promise.resolve([])
        : executeOracleSql('SELECT TX_TYPE, AMOUNT, STATUS, DUE_DATE FROM LGH_FINANCE WHERE FIRM_ID = :firmId', { firmId }),
      executeOracleSql('SELECT STATUS FROM LGH_DOCUMENTS WHERE FIRM_ID = :firmId', { firmId }),
      executeOracleSql('SELECT ACTIVE FROM LGH_AUTOMATIONS WHERE FIRM_ID = :firmId', { firmId }),
      executeOracleSql(
        'SELECT * FROM LGH_ACTIVITY_LOG WHERE FIRM_ID = :firmId ORDER BY CREATED_AT DESC FETCH FIRST 10 ROWS ONLY',
        { firmId }
      ),
      executeOracleSql('SELECT ID, NAME FROM LGH_USERS WHERE FIRM_ID = :firmId', { firmId }),
    ]);

  const clientMap = new Map(clientsRows.map((r) => [col(r, 'ID'), col(r, 'NAME')]));
  const userMap = new Map(usersRows.map((r) => [col(r, 'ID'), col(r, 'NAME')]));
  const caseMap = new Map(
    casesRows.map((r) => [col(r, 'ID'), { title: col(r, 'TITLE'), cnjNumber: col(r, 'CNJ_NUMBER') || null }])
  );

  const activeCases = casesRows.filter((r) => col(r, 'STAGE') !== 'arquivado').length;
  const mappedDeadlines = deadlinesRows.map((r) => mapDeadline(r, caseMap, userMap));
  const pendingDeadlinesList = mappedDeadlines.filter((d) => d.status !== 'concluido');
  const fatalToday = pendingDeadlinesList.filter((d) => d.daysRemaining !== null && d.daysRemaining <= 0).length;

  const urgentDeadlines = pendingDeadlinesList
    .sort((a, b) => (a.daysRemaining ?? 9999) - (b.daysRemaining ?? 9999))
    .slice(0, 6);

  const stageCounts = {};
  for (const r of casesRows) {
    const st = col(r, 'STAGE') || 'distribuicao';
    stageCounts[st] = (stageCounts[st] || 0) + 1;
  }
  const casesByStage = Object.entries(stageCounts).map(([stage, count]) => ({ stage, count }));

  let monthRevenue = null;
  if (!isIntern) {
    monthRevenue = financeRows
      .filter((r) => col(r, 'TX_TYPE') === 'receita' && col(r, 'STATUS') === 'pago')
      .reduce((acc, r) => acc + Number(col(r, 'AMOUNT') || 0), 0);
  }

  const pendingDocs = docsRows.filter((r) => col(r, 'STATUS') === 'pendente').length;
  const activeAutomations = autoRows.filter((r) => Number(col(r, 'ACTIVE') || 0) === 1).length;

  return res.json({
    kpis: {
      activeCases,
      pendingDeadlines: pendingDeadlinesList.length,
      fatalToday,
      totalClients: clientsRows.length,
      monthRevenue,
      pendingDocs,
      activeAutomations,
    },
    urgentDeadlines,
    casesByStage,
    recentActivity: activityRows.map((r) => mapActivity(r, userMap)),
    recentCases: casesRows.slice(0, 5).map((r) => mapCase(r, clientMap, userMap)),
  });
});

// ── 5. Clientes / CRM ────────────────────────────────────────────────
app.get('/api/clients', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const { search = '', stage = '', area = '' } = req.query;

  const [clientsRows, casesRows, docsRows] = await Promise.all([
    executeOracleSql('SELECT * FROM LGH_CLIENTS WHERE FIRM_ID = :firmId ORDER BY UPDATED_AT DESC', { firmId }),
    executeOracleSql('SELECT CLIENT_ID FROM LGH_CASES WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT CLIENT_ID FROM LGH_DOCUMENTS WHERE FIRM_ID = :firmId', { firmId }),
  ]);

  const casesCountMap = new Map();
  for (const r of casesRows) {
    const cid = col(r, 'CLIENT_ID');
    if (cid) casesCountMap.set(cid, (casesCountMap.get(cid) || 0) + 1);
  }
  const docsCountMap = new Map();
  for (const r of docsRows) {
    const cid = col(r, 'CLIENT_ID');
    if (cid) docsCountMap.set(cid, (docsCountMap.get(cid) || 0) + 1);
  }

  let items = clientsRows.map((r) => {
    const c = mapClient(r);
    return {
      ...c,
      casesCount: casesCountMap.get(c.id) || 0,
      docsCount: docsCountMap.get(c.id) || 0,
    };
  });

  if (stage) items = items.filter((c) => c.stage === stage);
  if (area) items = items.filter((c) => normalizeSearch(c.area) === normalizeSearch(area));
  if (search) {
    items = items.filter((c) => matchesSearch([c.name, c.document, c.email, c.phone, c.area, c.origin], search));
  }

  return res.json(items);
});

app.get('/api/clients/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const isIntern = req.user.role === 'estagiario';

  const rows = await executeOracleSql(
    'SELECT * FROM LGH_CLIENTS WHERE ID = :id AND FIRM_ID = :firmId',
    { id, firmId }
  );
  if (!rows.length) return res.status(404).json({ error: 'Cliente não encontrado.' });

  const [{ clientMap, caseMap, userMap }, casesRows, docsRows, financeRows] = await Promise.all([
    getFirmLookupMaps(firmId),
    executeOracleSql('SELECT * FROM LGH_CASES WHERE CLIENT_ID = :id AND FIRM_ID = :firmId ORDER BY UPDATED_AT DESC', { id, firmId }),
    executeOracleSql('SELECT * FROM LGH_DOCUMENTS WHERE CLIENT_ID = :id AND FIRM_ID = :firmId ORDER BY CREATED_AT DESC', { id, firmId }),
    isIntern
      ? Promise.resolve([])
      : executeOracleSql('SELECT * FROM LGH_FINANCE WHERE CLIENT_ID = :id AND FIRM_ID = :firmId ORDER BY DUE_DATE DESC', { id, firmId }),
  ]);

  return res.json({
    client: mapClient(rows[0]),
    cases: casesRows.map((r) => mapCase(r, clientMap, userMap)),
    documents: docsRows.map((r) => mapDocument(r, caseMap, clientMap, userMap)),
    finance: financeRows.map((r) => mapFinance(r, caseMap, clientMap)),
    financeRestricted: isIntern,
  });
});

app.post('/api/clients', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const name = cleanStr(req.body?.name, 255);
  if (!name) return res.status(400).json({ error: 'O nome do cliente é obrigatório.' });

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const type = ['PF', 'PJ'].includes(req.body?.type) ? req.body.type : 'PF';
  const stage = ['lead', 'proposta', 'contrato', 'ativo'].includes(req.body?.stage) ? req.body.stage : 'lead';

  const payload = {
    id,
    firmId,
    name,
    type,
    document: cleanStr(req.body?.document, 40),
    email: cleanStr(req.body?.email, 255),
    phone: cleanStr(req.body?.phone, 40),
    stage,
    area: cleanStr(req.body?.area, 120),
    origin: cleanStr(req.body?.origin, 120),
    notes: cleanStr(req.body?.notes, 10000),
    createdAt: now,
    updatedAt: now,
  };

  await executeOracleSql(
    `INSERT INTO LGH_CLIENTS (ID, FIRM_ID, NAME, TYPE, DOCUMENT, EMAIL, PHONE, STAGE, AREA, ORIGIN, NOTES, CREATED_AT, UPDATED_AT)
     VALUES (:id, :firmId, :name, :type, :document, :email, :phone, :stage, :area, :origin, :notes, :createdAt, :updatedAt)`,
    payload
  );

  await logActivity(firmId, req.user.id, 'CLIENTE_CRIADO', 'client', id, `Cadastrou cliente "${name}" (${stage}).`);
  return res.status(201).json({ ...payload, notes: payload.notes || '', casesCount: 0, docsCount: 0 });
});

app.put('/api/clients/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const existing = await executeOracleSql('SELECT * FROM LGH_CLIENTS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Cliente não encontrado.' });

  const current = mapClient(existing[0]);
  const updated = {
    id,
    firmId,
    name: cleanStr(req.body?.name, 255) || current.name,
    type: ['PF', 'PJ'].includes(req.body?.type) ? req.body.type : current.type,
    document: req.body?.document !== undefined ? cleanStr(req.body.document, 40) : current.document,
    email: req.body?.email !== undefined ? cleanStr(req.body.email, 255) : current.email,
    phone: req.body?.phone !== undefined ? cleanStr(req.body.phone, 40) : current.phone,
    stage: ['lead', 'proposta', 'contrato', 'ativo'].includes(req.body?.stage) ? req.body.stage : current.stage,
    area: req.body?.area !== undefined ? cleanStr(req.body.area, 120) : current.area,
    origin: req.body?.origin !== undefined ? cleanStr(req.body.origin, 120) : current.origin,
    notes: req.body?.notes !== undefined ? cleanStr(req.body.notes, 10000) : current.notes || null,
    updatedAt: new Date().toISOString(),
  };

  await executeOracleSql(
    `UPDATE LGH_CLIENTS
        SET NAME = :name, TYPE = :type, DOCUMENT = :document, EMAIL = :email,
            PHONE = :phone, STAGE = :stage, AREA = :area, ORIGIN = :origin,
            NOTES = :notes, UPDATED_AT = :updatedAt
      WHERE ID = :id AND FIRM_ID = :firmId`,
    updated
  );

  await logActivity(firmId, req.user.id, 'CLIENTE_ATUALIZADO', 'client', id, `Atualizou cliente "${updated.name}" (${updated.stage}).`);
  return res.json({ ...updated, notes: updated.notes || '', createdAt: current.createdAt });
});

app.delete('/api/clients/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const existing = await executeOracleSql('SELECT NAME FROM LGH_CLIENTS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Cliente não encontrado.' });

  await executeOracleSql('DELETE FROM LGH_CLIENTS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  await logActivity(firmId, req.user.id, 'CLIENTE_REMOVIDO', 'client', id, `Removeu cliente "${col(existing[0], 'NAME')}".`);
  return res.json({ ok: true });
});

// ── 6. Processos / Cases ─────────────────────────────────────────────
app.get('/api/cases/lookup-cnj', requireAuth, async (req, res) => {
  const cnj = cleanStr(req.query?.cnj, 60);
  if (!cnj) {
    return res.status(400).json({ error: 'Informe o número CNJ para consulta.' });
  }
  try {
    const data = await lookupProcessByCnj(cnj);
    return res.json(data);
  } catch (err) {
    return res.status(err.statusCode || 502).json({ error: err.message || 'Falha ao consultar o DataJud CNJ.' });
  }
});

app.get('/api/cases', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const { search = '', stage = '', area = '', priority = '' } = req.query;

  const [rows, { clientMap, userMap }] = await Promise.all([
    executeOracleSql('SELECT * FROM LGH_CASES WHERE FIRM_ID = :firmId ORDER BY UPDATED_AT DESC', { firmId }),
    getFirmLookupMaps(firmId),
  ]);

  let items = rows.map((r) => mapCase(r, clientMap, userMap));
  if (stage) items = items.filter((c) => c.stage === stage);
  if (area) items = items.filter((c) => normalizeSearch(c.area) === normalizeSearch(area));
  if (priority) items = items.filter((c) => c.priority === priority);
  if (search) {
    items = items.filter((c) =>
      matchesSearch([c.title, c.cnjNumber, c.court, c.area, c.clientName, c.responsibleName], search)
    );
  }
  return res.json(items);
});

app.post('/api/cases', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const title = cleanStr(req.body?.title, 300);
  if (!title) return res.status(400).json({ error: 'O título do processo é obrigatório.' });

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const initialTimeline = Array.isArray(req.body?.timeline)
    ? req.body.timeline
    : [
        {
          id: crypto.randomUUID(),
          date: now.slice(0, 10),
          title: 'Processo Cadastrado',
          description: `Criado por ${req.user.name}.`,
          type: 'protocolo',
        },
      ];

  const payload = {
    id,
    firmId,
    clientId: cleanStr(req.body?.clientId, 64),
    cnjNumber: cleanStr(req.body?.cnjNumber, 60),
    title,
    court: cleanStr(req.body?.court, 180),
    area: cleanStr(req.body?.area, 120),
    stage: cleanStr(req.body?.stage, 40) || 'distribuicao',
    responsibleId: cleanStr(req.body?.responsibleId, 64) || req.user.id,
    caseValue: parseNumber(req.body?.caseValue, 0),
    priority: ['baixa', 'media', 'alta', 'urgente'].includes(req.body?.priority) ? req.body.priority : 'media',
    timelineJson: JSON.stringify(initialTimeline),
    notes: cleanStr(req.body?.notes, 15000),
    createdAt: now,
    updatedAt: now,
  };

  await executeOracleSql(
    `INSERT INTO LGH_CASES (ID, FIRM_ID, CLIENT_ID, CNJ_NUMBER, TITLE, COURT, AREA, STAGE, RESPONSIBLE_ID, CASE_VALUE, PRIORITY, TIMELINE_JSON, NOTES, CREATED_AT, UPDATED_AT)
     VALUES (:id, :firmId, :clientId, :cnjNumber, :title, :court, :area, :stage, :responsibleId, :caseValue, :priority, :timelineJson, :notes, :createdAt, :updatedAt)`,
    payload
  );

  await logActivity(firmId, req.user.id, 'PROCESSO_CRIADO', 'case', id, `Cadastrou processo "${title}".`);
  const { clientMap, userMap } = await getFirmLookupMaps(firmId);
  const createdRows = await executeOracleSql('SELECT * FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  return res.status(201).json(mapCase(createdRows[0], clientMap, userMap));
});

app.put('/api/cases/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const existingRows = await executeOracleSql('SELECT * FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existingRows.length) return res.status(404).json({ error: 'Processo não encontrado.' });

  const cur = existingRows[0];
  const updated = {
    id,
    firmId,
    clientId: req.body?.clientId !== undefined ? cleanStr(req.body.clientId, 64) : col(cur, 'CLIENT_ID') || null,
    cnjNumber: req.body?.cnjNumber !== undefined ? cleanStr(req.body.cnjNumber, 60) : col(cur, 'CNJ_NUMBER') || null,
    title: cleanStr(req.body?.title, 300) || col(cur, 'TITLE'),
    court: req.body?.court !== undefined ? cleanStr(req.body.court, 180) : col(cur, 'COURT') || null,
    area: req.body?.area !== undefined ? cleanStr(req.body.area, 120) : col(cur, 'AREA') || null,
    stage: cleanStr(req.body?.stage, 40) || col(cur, 'STAGE') || 'distribuicao',
    responsibleId:
      req.body?.responsibleId !== undefined ? cleanStr(req.body.responsibleId, 64) : col(cur, 'RESPONSIBLE_ID') || null,
    caseValue: req.body?.caseValue !== undefined ? parseNumber(req.body.caseValue, 0) : Number(col(cur, 'CASE_VALUE') || 0),
    priority: ['baixa', 'media', 'alta', 'urgente'].includes(req.body?.priority)
      ? req.body.priority
      : col(cur, 'PRIORITY') || 'media',
    notes: req.body?.notes !== undefined ? cleanStr(req.body.notes, 15000) : col(cur, 'NOTES') || null,
    updatedAt: new Date().toISOString(),
  };

  await executeOracleSql(
    `UPDATE LGH_CASES
        SET CLIENT_ID = :clientId, CNJ_NUMBER = :cnjNumber, TITLE = :title, COURT = :court,
            AREA = :area, STAGE = :stage, RESPONSIBLE_ID = :responsibleId, CASE_VALUE = :caseValue,
            PRIORITY = :priority, NOTES = :notes, UPDATED_AT = :updatedAt
      WHERE ID = :id AND FIRM_ID = :firmId`,
    updated
  );

  await logActivity(firmId, req.user.id, 'PROCESSO_ATUALIZADO', 'case', id, `Atualizou processo "${updated.title}" (estágio: ${updated.stage}).`);
  const [{ clientMap, userMap }, fresh] = await Promise.all([
    getFirmLookupMaps(firmId),
    executeOracleSql('SELECT * FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId }),
  ]);
  return res.json(mapCase(fresh[0], clientMap, userMap));
});

app.post('/api/cases/:id/timeline', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const title = cleanStr(req.body?.title, 200);
  if (!title) return res.status(400).json({ error: 'Título do andamento é obrigatório.' });

  const entry = {
    id: crypto.randomUUID(),
    date: cleanStr(req.body?.date, 20) || new Date().toISOString().slice(0, 10),
    title,
    description: cleanStr(req.body?.description, 2000) || '',
    type: cleanStr(req.body?.type, 40) || 'andamento',
  };

  const result = await withResourceLock(`case-timeline:${id}`, async () => {
    const rows = await executeOracleSql(
      'SELECT TIMELINE_JSON, TITLE FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId',
      { id, firmId }
    );
    if (!rows.length) return null;

    const currentTimeline = safeJsonParse(col(rows[0], 'TIMELINE_JSON'), []);
    const nextTimeline = [...currentTimeline, entry];
    const now = new Date().toISOString();

    await executeOracleSql(
      'UPDATE LGH_CASES SET TIMELINE_JSON = :timelineJson, UPDATED_AT = :updatedAt WHERE ID = :id AND FIRM_ID = :firmId',
      { timelineJson: JSON.stringify(nextTimeline), updatedAt: now, id, firmId }
    );

    return { caseTitle: col(rows[0], 'TITLE'), timeline: nextTimeline };
  });

  if (!result) return res.status(404).json({ error: 'Processo não encontrado.' });

  await logActivity(firmId, req.user.id, 'ANDAMENTO_REGISTRADO', 'case', id, `Andamento "${title}" adicionado em "${result.caseTitle}".`);
  return res.status(201).json({ entry, timeline: result.timeline });
});

app.post('/api/cases/:id/sync-cnj', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const rows = await executeOracleSql(
    'SELECT ID, TITLE, CNJ_NUMBER, TIMELINE_JSON FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId',
    { id, firmId }
  );
  if (!rows.length) return res.status(404).json({ error: 'Processo não encontrado.' });

  const cnj = cleanStr(col(rows[0], 'CNJ_NUMBER'), 60);
  if (!cnj) {
    return res.status(400).json({ error: 'Este processo não possui número CNJ cadastrado para sincronizar.' });
  }

  let lookup;
  try {
    lookup = await lookupProcessByCnj(cnj);
  } catch (err) {
    return res.status(err.statusCode || 502).json({ error: err.message || 'Falha ao consultar o DataJud CNJ.' });
  }

  if (!lookup.found) {
    return res.json({
      found: false,
      addedCount: 0,
      tribunal: lookup.tribunalAlias,
      message: lookup.message || 'Processo não localizado na base pública do DataJud.',
    });
  }

  const result = await withResourceLock(`case-timeline:${id}`, async () => {
    const fresh = await executeOracleSql(
      'SELECT TIMELINE_JSON, TITLE FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId',
      { id, firmId }
    );
    const currentTimeline = safeJsonParse(col(fresh[0], 'TIMELINE_JSON'), []);
    const existingKeys = new Set(
      currentTimeline.map((t) => `${String(t?.date || '').slice(0, 10)}|${String(t?.title || '').trim().toLowerCase()}`)
    );

    const newEntries = [];
    for (const m of lookup.movements || []) {
      const key = `${String(m?.date || '').slice(0, 10)}|${String(m?.title || '').trim().toLowerCase()}`;
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        newEntries.push({
          id: crypto.randomUUID(),
          date: m.date,
          title: m.title,
          description: m.description,
          type: m.type || 'andamento',
        });
      }
    }

    const nextTimeline = [...currentTimeline, ...newEntries].sort((a, b) =>
      String(a?.date || '').localeCompare(String(b?.date || ''))
    );
    const now = new Date().toISOString();
    await executeOracleSql(
      'UPDATE LGH_CASES SET TIMELINE_JSON = :timelineJson, UPDATED_AT = :updatedAt WHERE ID = :id AND FIRM_ID = :firmId',
      { timelineJson: JSON.stringify(nextTimeline), updatedAt: now, id, firmId }
    );
    return { addedCount: newEntries.length, totalMovements: nextTimeline.length, timeline: nextTimeline, title: col(fresh[0], 'TITLE') };
  });

  if (result.addedCount > 0) {
    await logActivity(
      firmId,
      req.user.id,
      'SYNC_CNJ',
      'case',
      id,
      `Sincronizou ${result.addedCount} nova(s) movimentação(ões) do DataJud (${lookup.tribunalAlias}) em "${result.title}".`
    );
  }

  return res.json({
    found: true,
    addedCount: result.addedCount,
    totalMovements: result.totalMovements,
    timeline: result.timeline,
    tribunal: lookup.tribunalAlias,
    court: lookup.court,
    message:
      result.addedCount > 0
        ? `${result.addedCount} nova(s) movimentação(ões) importada(s) do ${lookup.tribunalAlias}.`
        : `Processo já está atualizado com o ${lookup.tribunalAlias}.`,
  });
});

// ── 6.5 Publicações & Intimações DJEN (CNJ) ──────────────────────────
app.get('/api/publications/djen', requireAuth, async (req, res) => {
  try {
    const data = await searchPublicationsDjen({
      numeroOab: req.query?.numeroOab || req.query?.oab || '',
      ufOab: req.query?.ufOab || req.query?.uf || '',
      siglaTribunal: req.query?.siglaTribunal || req.query?.tribunal || '',
      numeroProcesso: req.query?.numeroProcesso || req.query?.cnj || '',
      dataInicio: req.query?.dataInicio || '',
      dataFim: req.query?.dataFim || '',
      pagina: req.query?.pagina || req.query?.page || 1,
      itensPorPagina: req.query?.itensPorPagina || req.query?.limit || 15,
    });
    return res.json(data);
  } catch (err) {
    return res.status(err.statusCode || 502).json({ error: err.message || 'Falha ao consultar o DJEN.' });
  }
});

app.post('/api/cases/:id/share-token', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const rows = await executeOracleSql(
    'SELECT ID, TITLE, PUBLIC_TOKEN FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId',
    { id, firmId }
  );
  if (!rows.length) return res.status(404).json({ error: 'Processo não encontrado.' });

  let token = col(rows[0], 'PUBLIC_TOKEN') || null;
  if (!token) {
    token = `lh-${crypto.randomBytes(9).toString('hex')}`;
    await executeOracleSql(
      'UPDATE LGH_CASES SET PUBLIC_TOKEN = :token, UPDATED_AT = :updatedAt WHERE ID = :id AND FIRM_ID = :firmId',
      { token, updatedAt: new Date().toISOString(), id, firmId }
    );
    await logActivity(firmId, req.user.id, 'LINK_ACOMPANHAMENTO', 'case', id, `Gerou link de acompanhamento para "${col(rows[0], 'TITLE')}".`);
  }
  return res.json({ token, caseId: id });
});

// Rota pública (sem JWT) para cliente acompanhar andamento do processo
app.get('/api/track/:token', async (req, res) => {
  const token = cleanStr(req.params.token, 120);
  if (!token) return res.status(400).json({ error: 'Token inválido.' });

  const rows = await executeOracleSql(
    'SELECT ID, FIRM_ID, TITLE, CNJ_NUMBER, COURT, AREA, STAGE, TIMELINE_JSON, UPDATED_AT FROM LGH_CASES WHERE PUBLIC_TOKEN = :token',
    { token }
  );
  if (!rows.length) {
    return res.status(404).json({ error: 'Link de acompanhamento inválido ou desativado.' });
  }
  const c = rows[0];
  const caseId = col(c, 'ID');
  const firmId = col(c, 'FIRM_ID');

  const [firmRows, docsRows] = await Promise.all([
    executeOracleSql('SELECT NAME FROM LGH_FIRMS WHERE ID = :id', { id: firmId }),
    executeOracleSql(
      `SELECT TITLE, COLLECT_TOKEN, STATUS FROM LGH_DOCUMENTS WHERE CASE_ID = :caseId AND FIRM_ID = :firmId AND STATUS = 'pendente' AND COLLECT_TOKEN IS NOT NULL`,
      { caseId, firmId }
    ),
  ]);

  return res.json({
    firmName: col(firmRows[0], 'NAME') || 'Escritório Jurídico',
    title: col(c, 'TITLE'),
    cnjNumber: col(c, 'CNJ_NUMBER') || null,
    court: col(c, 'COURT') || null,
    area: col(c, 'AREA') || null,
    stage: col(c, 'STAGE') || 'distribuicao',
    updatedAt: col(c, 'UPDATED_AT'),
    timeline: safeJsonParse(col(c, 'TIMELINE_JSON'), []).slice().reverse(),
    pendingDocuments: docsRows.map((d) => ({
      title: col(d, 'TITLE'),
      collectToken: col(d, 'COLLECT_TOKEN'),
      status: col(d, 'STATUS'),
    })),
  });
});

app.delete('/api/cases/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const existing = await executeOracleSql('SELECT TITLE FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Processo não encontrado.' });

  await executeOracleSql('DELETE FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  await logActivity(firmId, req.user.id, 'PROCESSO_REMOVIDO', 'case', id, `Removeu processo "${col(existing[0], 'TITLE')}".`);
  return res.json({ ok: true });
});

// ── 7. Prazos / Deadlines ────────────────────────────────────────────
app.get('/api/deadlines', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const { status = '', responsibleId = '', priority = '' } = req.query;

  const [rows, { caseMap, userMap }] = await Promise.all([
    executeOracleSql('SELECT * FROM LGH_DEADLINES WHERE FIRM_ID = :firmId ORDER BY DUE_DATE ASC', { firmId }),
    getFirmLookupMaps(firmId),
  ]);

  let items = rows.map((r) => mapDeadline(r, caseMap, userMap));
  if (status) items = items.filter((d) => d.status === status);
  if (responsibleId) items = items.filter((d) => d.responsibleId === responsibleId);
  if (priority) items = items.filter((d) => d.priority === priority);
  return res.json(items);
});

app.post('/api/deadlines', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const title = cleanStr(req.body?.title, 300);
  const dueDate = cleanStr(req.body?.dueDate, 40);
  if (!title || !dueDate) return res.status(400).json({ error: 'Título e data de vencimento são obrigatórios.' });

  const id = crypto.randomUUID();
  const payload = {
    id,
    firmId,
    caseId: cleanStr(req.body?.caseId, 64),
    title,
    dueDate,
    deadlineType: cleanStr(req.body?.deadlineType, 60) || 'interno',
    responsibleId: cleanStr(req.body?.responsibleId, 64) || req.user.id,
    status: ['pendente', 'concluido'].includes(req.body?.status) ? req.body.status : 'pendente',
    priority: ['baixa', 'media', 'alta', 'urgente'].includes(req.body?.priority) ? req.body.priority : 'media',
    notes: cleanStr(req.body?.notes, 5000),
    createdAt: new Date().toISOString(),
  };

  await executeOracleSql(
    `INSERT INTO LGH_DEADLINES (ID, FIRM_ID, CASE_ID, TITLE, DUE_DATE, DEADLINE_TYPE, RESPONSIBLE_ID, STATUS, PRIORITY, NOTES, CREATED_AT)
     VALUES (:id, :firmId, :caseId, :title, :dueDate, :deadlineType, :responsibleId, :status, :priority, :notes, :createdAt)`,
    payload
  );

  await logActivity(firmId, req.user.id, 'PRAZO_CRIADO', 'deadline', id, `Criou prazo "${title}" para ${dueDate}.`);
  const [{ caseMap, userMap }, fresh] = await Promise.all([
    getFirmLookupMaps(firmId),
    executeOracleSql('SELECT * FROM LGH_DEADLINES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId }),
  ]);
  return res.status(201).json(mapDeadline(fresh[0], caseMap, userMap));
});

app.put('/api/deadlines/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const existing = await executeOracleSql('SELECT * FROM LGH_DEADLINES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Prazo não encontrado.' });

  const cur = existing[0];
  const updated = {
    id,
    firmId,
    caseId: req.body?.caseId !== undefined ? cleanStr(req.body.caseId, 64) : col(cur, 'CASE_ID') || null,
    title: cleanStr(req.body?.title, 300) || col(cur, 'TITLE'),
    dueDate: cleanStr(req.body?.dueDate, 40) || col(cur, 'DUE_DATE'),
    deadlineType: cleanStr(req.body?.deadlineType, 60) || col(cur, 'DEADLINE_TYPE') || 'interno',
    responsibleId:
      req.body?.responsibleId !== undefined ? cleanStr(req.body.responsibleId, 64) : col(cur, 'RESPONSIBLE_ID') || null,
    status: ['pendente', 'concluido'].includes(req.body?.status) ? req.body.status : col(cur, 'STATUS') || 'pendente',
    priority: ['baixa', 'media', 'alta', 'urgente'].includes(req.body?.priority)
      ? req.body.priority
      : col(cur, 'PRIORITY') || 'media',
    notes: req.body?.notes !== undefined ? cleanStr(req.body.notes, 5000) : col(cur, 'NOTES') || null,
  };

  await executeOracleSql(
    `UPDATE LGH_DEADLINES
        SET CASE_ID = :caseId, TITLE = :title, DUE_DATE = :dueDate, DEADLINE_TYPE = :deadlineType,
            RESPONSIBLE_ID = :responsibleId, STATUS = :status, PRIORITY = :priority, NOTES = :notes
      WHERE ID = :id AND FIRM_ID = :firmId`,
    updated
  );

  const [{ caseMap, userMap }, fresh] = await Promise.all([
    getFirmLookupMaps(firmId),
    executeOracleSql('SELECT * FROM LGH_DEADLINES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId }),
  ]);
  return res.json(mapDeadline(fresh[0], caseMap, userMap));
});

app.patch('/api/deadlines/:id/toggle', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const existing = await executeOracleSql('SELECT STATUS, TITLE FROM LGH_DEADLINES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Prazo não encontrado.' });

  const nextStatus = col(existing[0], 'STATUS') === 'concluido' ? 'pendente' : 'concluido';
  await executeOracleSql('UPDATE LGH_DEADLINES SET STATUS = :status WHERE ID = :id AND FIRM_ID = :firmId', {
    status: nextStatus,
    id,
    firmId,
  });

  await logActivity(
    firmId,
    req.user.id,
    nextStatus === 'concluido' ? 'PRAZO_CONCLUIDO' : 'PRAZO_REABERTO',
    'deadline',
    id,
    `Prazo "${col(existing[0], 'TITLE')}" marcado como ${nextStatus}.`
  );

  const [{ caseMap, userMap }, fresh] = await Promise.all([
    getFirmLookupMaps(firmId),
    executeOracleSql('SELECT * FROM LGH_DEADLINES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId }),
  ]);
  return res.json(mapDeadline(fresh[0], caseMap, userMap));
});

app.delete('/api/deadlines/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const existing = await executeOracleSql('SELECT TITLE FROM LGH_DEADLINES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Prazo não encontrado.' });

  await executeOracleSql('DELETE FROM LGH_DEADLINES WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  await logActivity(firmId, req.user.id, 'PRAZO_REMOVIDO', 'deadline', id, `Removeu prazo "${col(existing[0], 'TITLE')}".`);
  return res.json({ ok: true });
});

// ── 8. Documentos & OCI Object Storage ───────────────────────────────
app.get('/api/documents', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const { search = '', category = '', status = '' } = req.query;

  const [rows, { caseMap, clientMap, userMap }] = await Promise.all([
    executeOracleSql('SELECT * FROM LGH_DOCUMENTS WHERE FIRM_ID = :firmId ORDER BY CREATED_AT DESC', { firmId }),
    getFirmLookupMaps(firmId),
  ]);

  let items = rows.map((r) => mapDocument(r, caseMap, clientMap, userMap));
  if (category) items = items.filter((d) => d.category === category);
  if (status) items = items.filter((d) => d.status === status);
  if (search) {
    items = items.filter((d) => matchesSearch([d.title, d.fileName, d.category, d.caseTitle, d.clientName], search));
  }
  return res.json(items);
});

app.post('/api/documents', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const title = cleanStr(req.body?.title, 300);
  if (!title) return res.status(400).json({ error: 'O título do documento é obrigatório.' });

  const id = crypto.randomUUID();
  const category = cleanStr(req.body?.category, 80) || 'geral';
  const generateCollect = Boolean(req.body?.generateCollectLink) || category === 'coleta';
  const collectToken = generateCollect
    ? cleanStr(req.body?.collectToken, 120) || `col-${crypto.randomBytes(6).toString('hex')}`
    : cleanStr(req.body?.collectToken, 120);
  const status = cleanStr(req.body?.status, 40) || (generateCollect ? 'pendente' : 'ativo');

  const payload = {
    id,
    firmId,
    caseId: cleanStr(req.body?.caseId, 64),
    clientId: cleanStr(req.body?.clientId, 64),
    title,
    category,
    fileUrl: cleanStr(req.body?.fileUrl, 1000),
    fileName: cleanStr(req.body?.fileName, 300),
    fileSize: parseNumber(req.body?.fileSize, 0),
    collectToken,
    status,
    contentText: cleanStr(req.body?.contentText, 30000),
    uploadedBy: req.user.id,
    createdAt: new Date().toISOString(),
  };

  await executeOracleSql(
    `INSERT INTO LGH_DOCUMENTS (ID, FIRM_ID, CASE_ID, CLIENT_ID, TITLE, CATEGORY, FILE_URL, FILE_NAME, FILE_SIZE, COLLECT_TOKEN, STATUS, CONTENT_TEXT, UPLOADED_BY, CREATED_AT)
     VALUES (:id, :firmId, :caseId, :clientId, :title, :category, :fileUrl, :fileName, :fileSize, :collectToken, :status, :contentText, :uploadedBy, :createdAt)`,
    payload
  );

  await logActivity(
    firmId,
    req.user.id,
    generateCollect ? 'DOCCOLLECT_GERADO' : 'DOCUMENTO_CRIADO',
    'document',
    id,
    generateCollect ? `Gerou link DocCollect para "${title}".` : `Criou documento "${title}".`
  );

  const [{ caseMap, clientMap, userMap }, fresh] = await Promise.all([
    getFirmLookupMaps(firmId),
    executeOracleSql('SELECT * FROM LGH_DOCUMENTS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId }),
  ]);
  return res.status(201).json(mapDocument(fresh[0], caseMap, clientMap, userMap));
});

app.post('/api/documents/upload', requireAuth, upload.single('file'), async (req, res) => {
  const firmId = req.user.firmId;
  if (!req.file) {
    return res.status(400).json({ error: 'Envie um arquivo no campo "file".' });
  }

  const uploaded = await uploadBufferToOci(req.file.buffer, req.file.originalname, req.file.mimetype);
  const id = crypto.randomUUID();
  const title = cleanStr(req.body?.title, 300) || req.file.originalname.slice(0, 200);

  const payload = {
    id,
    firmId,
    caseId: cleanStr(req.body?.caseId, 64),
    clientId: cleanStr(req.body?.clientId, 64),
    title,
    category: cleanStr(req.body?.category, 80) || 'prova',
    fileUrl: uploaded.url,
    fileName: uploaded.fileName,
    fileSize: uploaded.size,
    collectToken: null,
    status: 'ativo',
    contentText: cleanStr(req.body?.contentText, 5000),
    uploadedBy: req.user.id,
    createdAt: new Date().toISOString(),
  };

  await executeOracleSql(
    `INSERT INTO LGH_DOCUMENTS (ID, FIRM_ID, CASE_ID, CLIENT_ID, TITLE, CATEGORY, FILE_URL, FILE_NAME, FILE_SIZE, COLLECT_TOKEN, STATUS, CONTENT_TEXT, UPLOADED_BY, CREATED_AT)
     VALUES (:id, :firmId, :caseId, :clientId, :title, :category, :fileUrl, :fileName, :fileSize, :collectToken, :status, :contentText, :uploadedBy, :createdAt)`,
    payload
  );

  await logActivity(firmId, req.user.id, 'DOCUMENTO_UPLOAD', 'document', id, `Upload "${req.file.originalname}" (${uploaded.storage.toUpperCase()}).`);

  const [{ caseMap, clientMap, userMap }, fresh] = await Promise.all([
    getFirmLookupMaps(firmId),
    executeOracleSql('SELECT * FROM LGH_DOCUMENTS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId }),
  ]);
  return res.status(201).json({ ...mapDocument(fresh[0], caseMap, clientMap, userMap), storage: uploaded.storage });
});

app.delete('/api/documents/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const existing = await executeOracleSql('SELECT TITLE FROM LGH_DOCUMENTS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Documento não encontrado.' });

  await executeOracleSql('DELETE FROM LGH_DOCUMENTS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  await logActivity(firmId, req.user.id, 'DOCUMENTO_REMOVIDO', 'document', id, `Removeu documento "${col(existing[0], 'TITLE')}".`);
  return res.json({ ok: true });
});

// ── 9. Financeiro (RBAC: estagiario restrito) ────────────────────────
app.get('/api/finance', requireAuth, async (req, res) => {
  if (req.user.role === 'estagiario') {
    return res.json({
      restricted: true,
      message: 'Acesso financeiro restrito a sócios e advogados.',
      items: [],
      summary: { received: 0, pending: 0, overdue: 0, expenses: 0, balance: 0 },
    });
  }

  const firmId = req.user.firmId;
  const { type = '', status = '' } = req.query;

  const [rows, { caseMap, clientMap }] = await Promise.all([
    executeOracleSql('SELECT * FROM LGH_FINANCE WHERE FIRM_ID = :firmId ORDER BY DUE_DATE DESC', { firmId }),
    getFirmLookupMaps(firmId),
  ]);

  const allItems = rows.map((r) => mapFinance(r, caseMap, clientMap));
  const summary = {
    received: 0,
    pending: 0,
    overdue: 0,
    expenses: 0,
    balance: 0,
  };
  for (const item of allItems) {
    if (item.txType === 'receita') {
      if (item.status === 'pago') summary.received += item.amount;
      else if (item.status === 'atrasado') summary.overdue += item.amount;
      else summary.pending += item.amount;
    } else if (item.txType === 'despesa') {
      summary.expenses += item.amount;
    }
  }
  const paidExpenses = allItems
    .filter((i) => i.txType === 'despesa' && i.status === 'pago')
    .reduce((a, b) => a + b.amount, 0);
  summary.balance = Number((summary.received - paidExpenses).toFixed(2));
  summary.received = Number(summary.received.toFixed(2));
  summary.pending = Number(summary.pending.toFixed(2));
  summary.overdue = Number(summary.overdue.toFixed(2));
  summary.expenses = Number(summary.expenses.toFixed(2));

  let items = allItems;
  if (type) items = items.filter((i) => i.txType === type);
  if (status) items = items.filter((i) => i.status === status);

  return res.json({ restricted: false, items, summary });
});

app.post('/api/finance', requireAuth, requireRole('socio', 'advogado'), async (req, res) => {
  const firmId = req.user.firmId;
  const title = cleanStr(req.body?.title, 280);
  const txType = ['receita', 'despesa'].includes(req.body?.txType) ? req.body.txType : null;
  const amount = parseNumber(req.body?.amount, NaN);
  const rawInstallments = Math.floor(Number(req.body?.installments || 1));
  const installments = Number.isFinite(rawInstallments) ? Math.min(24, Math.max(1, rawInstallments)) : 1;

  if (!title || !txType || !Number.isFinite(amount) || amount < 0) {
    return res.status(400).json({ error: 'Informe título, tipo (receita/despesa) e valor válido.' });
  }

  const baseDueStr = cleanStr(req.body?.dueDate, 40) || new Date().toISOString().slice(0, 10);
  const baseDateParts = /^\d{4}-\d{2}-\d{2}/.test(baseDueStr)
    ? baseDueStr.slice(0, 10).split('-').map(Number)
    : null;

  const addMonthsIso = (monthOffset) => {
    if (!baseDateParts) return baseDueStr;
    const [y, m, d] = baseDateParts;
    const dt = new Date(Date.UTC(y, m - 1 + monthOffset, 1));
    const maxDay = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
    dt.setUTCDate(Math.min(d, maxDay));
    return dt.toISOString().slice(0, 10);
  };

  const category = cleanStr(req.body?.category, 80) || (txType === 'receita' ? 'honorarios' : 'operacional');
  const statusBase = ['pago', 'pendente', 'atrasado'].includes(req.body?.status) ? req.body.status : 'pendente';
  const caseId = cleanStr(req.body?.caseId, 64);
  const clientId = cleanStr(req.body?.clientId, 64);
  const notes = cleanStr(req.body?.notes, 5000);
  const now = new Date().toISOString();

  const createdIds = [];
  for (let i = 0; i < installments; i += 1) {
    const id = crypto.randomUUID();
    const itemTitle = installments > 1 ? `${title} (${i + 1}/${installments})` : title;
    const itemDueDate = addMonthsIso(i);
    const itemStatus = i === 0 ? statusBase : 'pendente';
    await executeOracleSql(
      `INSERT INTO LGH_FINANCE (ID, FIRM_ID, CASE_ID, CLIENT_ID, TITLE, TX_TYPE, CATEGORY, AMOUNT, DUE_DATE, STATUS, NOTES, CREATED_AT)
       VALUES (:id, :firmId, :caseId, :clientId, :title, :txType, :category, :amount, :dueDate, :status, :notes, :createdAt)`,
      {
        id,
        firmId,
        caseId,
        clientId,
        title: itemTitle,
        txType,
        category,
        amount: Number(amount.toFixed(2)),
        dueDate: itemDueDate,
        status: itemStatus,
        notes,
        createdAt: now,
      }
    );
    createdIds.push(id);
  }

  await logActivity(
    firmId,
    req.user.id,
    'FINANCEIRO_CRIADO',
    'finance',
    createdIds[0],
    installments > 1
      ? `Lançou ${txType} "${title}" em ${installments}x de R$ ${amount.toFixed(2)}.`
      : `Lançou ${txType} "${title}" (R$ ${amount.toFixed(2)}).`
  );

  const { caseMap, clientMap } = await getFirmLookupMaps(firmId);
  if (installments === 1) {
    const fresh = await executeOracleSql('SELECT * FROM LGH_FINANCE WHERE ID = :id AND FIRM_ID = :firmId', { id: createdIds[0], firmId });
    return res.status(201).json(mapFinance(fresh[0], caseMap, clientMap));
  }

  const allFresh = await executeOracleSql('SELECT * FROM LGH_FINANCE WHERE FIRM_ID = :firmId ORDER BY DUE_DATE ASC', { firmId });
  const createdSet = new Set(createdIds);
  const createdItems = allFresh.filter((r) => createdSet.has(col(r, 'ID'))).map((r) => mapFinance(r, caseMap, clientMap));
  return res.status(201).json({ createdCount: createdItems.length, items: createdItems, ...createdItems[0] });
});

app.put('/api/finance/:id', requireAuth, requireRole('socio', 'advogado'), async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const existing = await executeOracleSql('SELECT * FROM LGH_FINANCE WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Lançamento não encontrado.' });

  const cur = existing[0];
  const updated = {
    id,
    firmId,
    caseId: req.body?.caseId !== undefined ? cleanStr(req.body.caseId, 64) : col(cur, 'CASE_ID') || null,
    clientId: req.body?.clientId !== undefined ? cleanStr(req.body.clientId, 64) : col(cur, 'CLIENT_ID') || null,
    title: cleanStr(req.body?.title, 300) || col(cur, 'TITLE'),
    txType: ['receita', 'despesa'].includes(req.body?.txType) ? req.body.txType : col(cur, 'TX_TYPE'),
    category: cleanStr(req.body?.category, 80) || col(cur, 'CATEGORY') || 'outros',
    amount: req.body?.amount !== undefined ? Number(parseNumber(req.body.amount, 0).toFixed(2)) : Number(col(cur, 'AMOUNT') || 0),
    dueDate: cleanStr(req.body?.dueDate, 40) || col(cur, 'DUE_DATE'),
    status: ['pago', 'pendente', 'atrasado'].includes(req.body?.status) ? req.body.status : col(cur, 'STATUS'),
    notes: req.body?.notes !== undefined ? cleanStr(req.body.notes, 5000) : col(cur, 'NOTES') || null,
  };

  await executeOracleSql(
    `UPDATE LGH_FINANCE
        SET CASE_ID = :caseId, CLIENT_ID = :clientId, TITLE = :title, TX_TYPE = :txType,
            CATEGORY = :category, AMOUNT = :amount, DUE_DATE = :dueDate, STATUS = :status, NOTES = :notes
      WHERE ID = :id AND FIRM_ID = :firmId`,
    updated
  );

  await logActivity(firmId, req.user.id, 'FINANCEIRO_ATUALIZADO', 'finance', id, `Atualizou lançamento "${updated.title}" (${updated.status}).`);
  const [{ caseMap, clientMap }, fresh] = await Promise.all([
    getFirmLookupMaps(firmId),
    executeOracleSql('SELECT * FROM LGH_FINANCE WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId }),
  ]);
  return res.json(mapFinance(fresh[0], caseMap, clientMap));
});

app.delete('/api/finance/:id', requireAuth, requireRole('socio', 'advogado'), async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const existing = await executeOracleSql('SELECT TITLE FROM LGH_FINANCE WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Lançamento não encontrado.' });

  await executeOracleSql('DELETE FROM LGH_FINANCE WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  await logActivity(firmId, req.user.id, 'FINANCEIRO_REMOVIDO', 'finance', id, `Removeu lançamento "${col(existing[0], 'TITLE')}".`);
  return res.json({ ok: true });
});

// ── 10. Cálculos Jurídicos ───────────────────────────────────────────
app.get('/api/calculations', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const [rows, { caseMap, userMap }] = await Promise.all([
    executeOracleSql('SELECT * FROM LGH_CALCULATIONS WHERE FIRM_ID = :firmId ORDER BY CREATED_AT DESC', { firmId }),
    getFirmLookupMaps(firmId),
  ]);
  return res.json(rows.map((r) => mapCalculation(r, caseMap, userMap)));
});

app.post('/api/calculations', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const title = cleanStr(req.body?.title, 300);
  const principal = parseNumber(req.body?.principal, NaN);
  if (!title || !Number.isFinite(principal) || principal < 0) {
    return res.status(400).json({ error: 'Título e valor principal válido são obrigatórios.' });
  }

  const id = crypto.randomUUID();
  const payload = {
    id,
    firmId,
    caseId: cleanStr(req.body?.caseId, 64),
    title,
    principal: Number(principal.toFixed(2)),
    startDate: cleanStr(req.body?.startDate, 40),
    endDate: cleanStr(req.body?.endDate, 40) || new Date().toISOString().slice(0, 10),
    indexName: cleanStr(req.body?.indexName, 60) || 'IPCA-E',
    interestMonthly: parseNumber(req.body?.interestMonthly, 1),
    finePercent: parseNumber(req.body?.finePercent, 0),
    resultJson: req.body?.result ? JSON.stringify(req.body.result) : null,
    createdBy: req.user.id,
    createdAt: new Date().toISOString(),
  };

  await executeOracleSql(
    `INSERT INTO LGH_CALCULATIONS (ID, FIRM_ID, CASE_ID, TITLE, PRINCIPAL, START_DATE, END_DATE, INDEX_NAME, INTEREST_MONTHLY, FINE_PERCENT, RESULT_JSON, CREATED_BY, CREATED_AT)
     VALUES (:id, :firmId, :caseId, :title, :principal, :startDate, :endDate, :indexName, :interestMonthly, :finePercent, :resultJson, :createdBy, :createdAt)`,
    payload
  );

  await logActivity(firmId, req.user.id, 'CALCULO_SALVO', 'calculation', id, `Salvou cálculo "${title}".`);
  const [{ caseMap, userMap }, fresh] = await Promise.all([
    getFirmLookupMaps(firmId),
    executeOracleSql('SELECT * FROM LGH_CALCULATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId }),
  ]);
  return res.status(201).json(mapCalculation(fresh[0], caseMap, userMap));
});

app.delete('/api/calculations/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const existing = await executeOracleSql('SELECT TITLE FROM LGH_CALCULATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Cálculo não encontrado.' });

  await executeOracleSql('DELETE FROM LGH_CALCULATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  return res.json({ ok: true });
});

// ── 11. Jurisprudência ───────────────────────────────────────────────
app.get('/api/jurisprudence', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const { search = '', tribunal = '', favorite = '' } = req.query;

  const rows = await executeOracleSql(
    'SELECT * FROM LGH_JURISPRUDENCE WHERE FIRM_ID = :firmId ORDER BY FAVORITE DESC, CREATED_AT DESC',
    { firmId }
  );

  let items = rows.map(mapJurisprudence);
  if (tribunal) items = items.filter((j) => j.tribunal.toUpperCase() === String(tribunal).toUpperCase());
  if (favorite === 'true' || favorite === '1') items = items.filter((j) => j.favorite);
  if (search) {
    items = items.filter((j) =>
      matchesSearch([j.tribunal, j.processRef, j.relator, j.theme, j.summary, j.citation, j.tags], search)
    );
  }
  return res.json(items);
});

app.post('/api/jurisprudence', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const theme = cleanStr(req.body?.theme, 300);
  if (!theme) return res.status(400).json({ error: 'O tema da jurisprudência é obrigatório.' });

  const id = crypto.randomUUID();
  const payload = {
    id,
    firmId,
    tribunal: cleanStr(req.body?.tribunal, 60)?.toUpperCase() || 'STJ',
    processRef: cleanStr(req.body?.processRef, 180),
    relator: cleanStr(req.body?.relator, 180),
    theme,
    summary: cleanStr(req.body?.summary, 15000),
    citation: cleanStr(req.body?.citation, 5000),
    tags: cleanStr(req.body?.tags, 400),
    favorite: req.body?.favorite ? 1 : 0,
    createdAt: new Date().toISOString(),
  };

  await executeOracleSql(
    `INSERT INTO LGH_JURISPRUDENCE (ID, FIRM_ID, TRIBUNAL, PROCESS_REF, RELATOR, THEME, SUMMARY, CITATION, TAGS, FAVORITE, CREATED_AT)
     VALUES (:id, :firmId, :tribunal, :processRef, :relator, :theme, :summary, :citation, :tags, :favorite, :createdAt)`,
    payload
  );

  const fresh = await executeOracleSql('SELECT * FROM LGH_JURISPRUDENCE WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  return res.status(201).json(mapJurisprudence(fresh[0]));
});

app.patch('/api/jurisprudence/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const existing = await executeOracleSql('SELECT * FROM LGH_JURISPRUDENCE WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Jurisprudência não encontrada.' });

  const cur = existing[0];
  const updated = {
    id,
    firmId,
    tribunal: cleanStr(req.body?.tribunal, 60)?.toUpperCase() || col(cur, 'TRIBUNAL'),
    processRef: req.body?.processRef !== undefined ? cleanStr(req.body.processRef, 180) : col(cur, 'PROCESS_REF') || null,
    relator: req.body?.relator !== undefined ? cleanStr(req.body.relator, 180) : col(cur, 'RELATOR') || null,
    theme: cleanStr(req.body?.theme, 300) || col(cur, 'THEME'),
    summary: req.body?.summary !== undefined ? cleanStr(req.body.summary, 15000) : col(cur, 'SUMMARY') || null,
    citation: req.body?.citation !== undefined ? cleanStr(req.body.citation, 5000) : col(cur, 'CITATION') || null,
    tags: req.body?.tags !== undefined ? cleanStr(req.body.tags, 400) : col(cur, 'TAGS') || null,
    favorite:
      req.body?.favorite !== undefined
        ? req.body.favorite
          ? 1
          : 0
        : Number(col(cur, 'FAVORITE') || 0) === 1
          ? 0
          : 1,
  };

  await executeOracleSql(
    `UPDATE LGH_JURISPRUDENCE
        SET TRIBUNAL = :tribunal, PROCESS_REF = :processRef, RELATOR = :relator,
            THEME = :theme, SUMMARY = :summary, CITATION = :citation, TAGS = :tags, FAVORITE = :favorite
      WHERE ID = :id AND FIRM_ID = :firmId`,
    updated
  );

  const fresh = await executeOracleSql('SELECT * FROM LGH_JURISPRUDENCE WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  return res.json(mapJurisprudence(fresh[0]));
});

app.delete('/api/jurisprudence/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const existing = await executeOracleSql('SELECT ID FROM LGH_JURISPRUDENCE WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Jurisprudência não encontrada.' });

  await executeOracleSql('DELETE FROM LGH_JURISPRUDENCE WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  return res.json({ ok: true });
});

// ── 12. Automações ───────────────────────────────────────────────────
app.get('/api/automations', requireAuth, async (req, res) => {
  const rows = await executeOracleSql(
    'SELECT * FROM LGH_AUTOMATIONS WHERE FIRM_ID = :firmId ORDER BY CREATED_AT DESC',
    { firmId: req.user.firmId }
  );
  return res.json(rows.map(mapAutomation));
});

app.post('/api/automations', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const name = cleanStr(req.body?.name, 255);
  if (!name) return res.status(400).json({ error: 'O nome da automação é obrigatório.' });

  const id = crypto.randomUUID();
  const payload = {
    id,
    firmId,
    name,
    triggerEvent: cleanStr(req.body?.triggerEvent, 120) || 'manual',
    actionType: cleanStr(req.body?.actionType, 120) || 'send_notification',
    configJson: JSON.stringify(req.body?.config && typeof req.body.config === 'object' ? req.body.config : {}),
    active: req.body?.active === false ? 0 : 1,
    createdAt: new Date().toISOString(),
  };

  await executeOracleSql(
    `INSERT INTO LGH_AUTOMATIONS (ID, FIRM_ID, NAME, TRIGGER_EVENT, ACTION_TYPE, CONFIG_JSON, ACTIVE, RUN_COUNT, LAST_RUN_AT, CREATED_AT)
     VALUES (:id, :firmId, :name, :triggerEvent, :actionType, :configJson, :active, 0, NULL, :createdAt)`,
    payload
  );

  await logActivity(firmId, req.user.id, 'AUTOMACAO_CRIADA', 'automation', id, `Criou automação "${name}".`);
  const fresh = await executeOracleSql('SELECT * FROM LGH_AUTOMATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  return res.status(201).json(mapAutomation(fresh[0]));
});

app.patch('/api/automations/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const existing = await executeOracleSql('SELECT * FROM LGH_AUTOMATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Automação não encontrada.' });

  const cur = existing[0];
  const updated = {
    id,
    firmId,
    name: cleanStr(req.body?.name, 255) || col(cur, 'NAME'),
    triggerEvent: cleanStr(req.body?.triggerEvent, 120) || col(cur, 'TRIGGER_EVENT'),
    actionType: cleanStr(req.body?.actionType, 120) || col(cur, 'ACTION_TYPE'),
    configJson:
      req.body?.config !== undefined ? JSON.stringify(req.body.config) : col(cur, 'CONFIG_JSON') || '{}',
    active:
      req.body?.active !== undefined
        ? req.body.active
          ? 1
          : 0
        : Number(col(cur, 'ACTIVE') ?? 1) === 1
          ? 0
          : 1,
  };

  await executeOracleSql(
    `UPDATE LGH_AUTOMATIONS
        SET NAME = :name, TRIGGER_EVENT = :triggerEvent, ACTION_TYPE = :actionType,
            CONFIG_JSON = :configJson, ACTIVE = :active
      WHERE ID = :id AND FIRM_ID = :firmId`,
    updated
  );

  const fresh = await executeOracleSql('SELECT * FROM LGH_AUTOMATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  return res.json(mapAutomation(fresh[0]));
});

app.post('/api/automations/:id/run', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const existing = await executeOracleSql('SELECT NAME FROM LGH_AUTOMATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Automação não encontrada.' });

  const now = new Date().toISOString();
  // Incremento atômico no Oracle evita perda de contagem em requisições simultâneas
  await executeOracleSql(
    `UPDATE LGH_AUTOMATIONS
        SET RUN_COUNT = NVL(RUN_COUNT, 0) + 1,
            LAST_RUN_AT = :now
      WHERE ID = :id AND FIRM_ID = :firmId`,
    { now, id, firmId }
  );

  const name = col(existing[0], 'NAME');
  await logActivity(firmId, req.user.id, 'AUTOMACAO_EXECUTADA', 'automation', id, `Executou automação "${name}".`);

  const fresh = await executeOracleSql('SELECT * FROM LGH_AUTOMATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  return res.json({
    automation: mapAutomation(fresh[0]),
    message: `Automação "${name}" executada com sucesso!`,
  });
});

app.delete('/api/automations/:id', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);
  const existing = await executeOracleSql('SELECT NAME FROM LGH_AUTOMATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Automação não encontrada.' });

  await executeOracleSql('DELETE FROM LGH_AUTOMATIONS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  return res.json({ ok: true });
});

// ── 13. Equipe / RBAC ────────────────────────────────────────────────
app.get('/api/team', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;

  const [usersRows, casesRows, deadlinesRows] = await Promise.all([
    executeOracleSql(
      'SELECT ID, FIRM_ID, NAME, EMAIL, ROLE, OAB, AVATAR_COLOR, ACTIVE, CREATED_AT FROM LGH_USERS WHERE FIRM_ID = :firmId ORDER BY CREATED_AT ASC',
      { firmId }
    ),
    executeOracleSql('SELECT RESPONSIBLE_ID, STAGE FROM LGH_CASES WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT RESPONSIBLE_ID, STATUS FROM LGH_DEADLINES WHERE FIRM_ID = :firmId', { firmId }),
  ]);

  const casesCountMap = new Map();
  for (const r of casesRows) {
    if (col(r, 'STAGE') !== 'arquivado') {
      const uid = col(r, 'RESPONSIBLE_ID');
      if (uid) casesCountMap.set(uid, (casesCountMap.get(uid) || 0) + 1);
    }
  }
  const deadlinesCountMap = new Map();
  for (const r of deadlinesRows) {
    if (col(r, 'STATUS') !== 'concluido') {
      const uid = col(r, 'RESPONSIBLE_ID');
      if (uid) deadlinesCountMap.set(uid, (deadlinesCountMap.get(uid) || 0) + 1);
    }
  }

  return res.json(
    usersRows.map((r) => {
      const u = mapUser(r);
      return {
        ...u,
        casesCount: casesCountMap.get(u.id) || 0,
        pendingDeadlinesCount: deadlinesCountMap.get(u.id) || 0,
      };
    })
  );
});

app.post('/api/team', requireAuth, requireRole('socio'), async (req, res) => {
  const firmId = req.user.firmId;
  const name = cleanStr(req.body?.name, 180);
  const email = cleanStr(req.body?.email, 255)?.toLowerCase();
  const password = String(req.body?.password || 'LegalHub#2026');
  const role = ['socio', 'advogado', 'estagiario'].includes(req.body?.role) ? req.body.role : 'advogado';
  const oab = cleanStr(req.body?.oab, 80);
  const avatarColor = cleanStr(req.body?.avatarColor, 30) || '#3E6820';

  if (!name || !email) return res.status(400).json({ error: 'Nome e e-mail são obrigatórios.' });
  if (password.length < 6) return res.status(400).json({ error: 'A senha deve ter ao menos 6 caracteres.' });

  const exists = await executeOracleSql('SELECT ID FROM LGH_USERS WHERE LOWER(EMAIL) = :email', { email });
  if (exists.length > 0) return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });

  const id = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);
  const now = new Date().toISOString();

  await executeOracleSql(
    `INSERT INTO LGH_USERS (ID, FIRM_ID, NAME, EMAIL, PASSWORD_HASH, ROLE, OAB, AVATAR_COLOR, ACTIVE, CREATED_AT)
     VALUES (:id, :firmId, :name, :email, :passwordHash, :role, :oab, :avatarColor, 1, :createdAt)`,
    { id, firmId, name, email, passwordHash, role, oab, avatarColor, createdAt: now }
  );

  await logActivity(firmId, req.user.id, 'MEMBRO_ADICIONADO', 'user', id, `Adicionou ${name} (${role}) à equipe.`);
  return res.status(201).json({
    id,
    firmId,
    name,
    email,
    role,
    oab,
    avatarColor,
    active: true,
    createdAt: now,
    casesCount: 0,
    pendingDeadlinesCount: 0,
  });
});

app.patch('/api/team/:id', requireAuth, requireRole('socio'), async (req, res) => {
  const firmId = req.user.firmId;
  const id = cleanStr(req.params.id, 64);

  const existing = await executeOracleSql('SELECT * FROM LGH_USERS WHERE ID = :id AND FIRM_ID = :firmId', { id, firmId });
  if (!existing.length) return res.status(404).json({ error: 'Membro não encontrado.' });

  const cur = existing[0];
  const updated = {
    id,
    firmId,
    name: cleanStr(req.body?.name, 180) || col(cur, 'NAME'),
    role: ['socio', 'advogado', 'estagiario'].includes(req.body?.role) ? req.body.role : col(cur, 'ROLE'),
    oab: req.body?.oab !== undefined ? cleanStr(req.body.oab, 80) : col(cur, 'OAB') || null,
    avatarColor: cleanStr(req.body?.avatarColor, 30) || col(cur, 'AVATAR_COLOR') || '#2D5016',
    active: req.body?.active !== undefined ? (req.body.active ? 1 : 0) : Number(col(cur, 'ACTIVE') ?? 1),
  };

  await executeOracleSql(
    `UPDATE LGH_USERS
        SET NAME = :name, ROLE = :role, OAB = :oab, AVATAR_COLOR = :avatarColor, ACTIVE = :active
      WHERE ID = :id AND FIRM_ID = :firmId`,
    updated
  );

  const fresh = await executeOracleSql(
    'SELECT ID, FIRM_ID, NAME, EMAIL, ROLE, OAB, AVATAR_COLOR, ACTIVE, CREATED_AT FROM LGH_USERS WHERE ID = :id AND FIRM_ID = :firmId',
    { id, firmId }
  );
  return res.json(mapUser(fresh[0]));
});

// ── 14. Analytics ────────────────────────────────────────────────────
app.get('/api/analytics', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const isIntern = req.user.role === 'estagiario';

  const [clientsRows, casesRows, deadlinesRows, financeRows, usersRows] = await Promise.all([
    executeOracleSql('SELECT STAGE FROM LGH_CLIENTS WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT ID, AREA, STAGE, RESPONSIBLE_ID, CASE_VALUE FROM LGH_CASES WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT STATUS, DUE_DATE, RESPONSIBLE_ID FROM LGH_DEADLINES WHERE FIRM_ID = :firmId', { firmId }),
    isIntern
      ? Promise.resolve([])
      : executeOracleSql('SELECT CASE_ID, TX_TYPE, AMOUNT, STATUS FROM LGH_FINANCE WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT ID, NAME, ROLE FROM LGH_USERS WHERE FIRM_ID = :firmId', { firmId }),
  ]);

  const caseAreaMap = new Map(casesRows.map((c) => [col(c, 'ID'), col(c, 'AREA') || 'Outros']));
  const revAreaAcc = {};
  if (!isIntern) {
    for (const f of financeRows) {
      if (col(f, 'TX_TYPE') === 'receita') {
        const area = caseAreaMap.get(col(f, 'CASE_ID')) || 'Geral';
        revAreaAcc[area] = (revAreaAcc[area] || 0) + Number(col(f, 'AMOUNT') || 0);
      }
    }
  }
  const revenueByArea = Object.entries(revAreaAcc).map(([area, amount]) => ({
    area,
    amount: Number(amount.toFixed(2)),
  }));

  const funnelStages = ['lead', 'proposta', 'contrato', 'ativo'];
  const funnelCounts = Object.fromEntries(funnelStages.map((s) => [s, 0]));
  for (const c of clientsRows) {
    const st = col(c, 'STAGE') || 'lead';
    funnelCounts[st] = (funnelCounts[st] || 0) + 1;
  }
  const crmFunnel = funnelStages.map((stage) => ({ stage, count: funnelCounts[stage] || 0 }));

  const totalDeadlines = deadlinesRows.length;
  const completedDeadlines = deadlinesRows.filter((d) => col(d, 'STATUS') === 'concluido').length;
  const overdueDeadlines = deadlinesRows.filter((d) => {
    if (col(d, 'STATUS') === 'concluido') return false;
    const days = computeDaysRemaining(col(d, 'DUE_DATE'));
    return days !== null && days < 0;
  }).length;
  const deadlineSla = {
    total: totalDeadlines,
    completed: completedDeadlines,
    pending: totalDeadlines - completedDeadlines,
    overdue: overdueDeadlines,
    onTimeRate: totalDeadlines > 0 ? Math.round(((totalDeadlines - overdueDeadlines) / totalDeadlines) * 100) : 100,
  };

  const teamWorkload = usersRows.map((u) => {
    const uid = col(u, 'ID');
    return {
      userId: uid,
      name: col(u, 'NAME'),
      role: col(u, 'ROLE'),
      activeCases: casesRows.filter((c) => col(c, 'RESPONSIBLE_ID') === uid && col(c, 'STAGE') !== 'arquivado').length,
      pendingDeadlines: deadlinesRows.filter(
        (d) => col(d, 'RESPONSIBLE_ID') === uid && col(d, 'STATUS') !== 'concluido'
      ).length,
    };
  });

  const stageAcc = {};
  for (const c of casesRows) {
    const st = col(c, 'STAGE') || 'distribuicao';
    stageAcc[st] = (stageAcc[st] || 0) + 1;
  }
  const casesByStage = Object.entries(stageAcc).map(([stage, count]) => ({ stage, count }));

  const totalCaseValue = casesRows.reduce((acc, c) => acc + Number(col(c, 'CASE_VALUE') || 0), 0);
  const totalRevenue = isIntern
    ? null
    : financeRows
        .filter((f) => col(f, 'TX_TYPE') === 'receita' && col(f, 'STATUS') === 'pago')
        .reduce((acc, f) => acc + Number(col(f, 'AMOUNT') || 0), 0);

  return res.json({
    revenueByArea,
    crmFunnel,
    deadlineSla,
    teamWorkload,
    casesByStage,
    summary: {
      totalClients: clientsRows.length,
      totalCases: casesRows.length,
      activeCases: casesRows.filter((c) => col(c, 'STAGE') !== 'arquivado').length,
      totalCaseValue: Number(totalCaseValue.toFixed(2)),
      totalRevenue: totalRevenue !== null ? Number(totalRevenue.toFixed(2)) : null,
      slaRate: deadlineSla.onTimeRate,
    },
  });
});

// ── 15. Busca Global (Ctrl+K) ────────────────────────────────────────
app.get('/api/search', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const q = cleanStr(req.query?.q, 120) || '';
  if (!q) {
    return res.json({ clients: [], cases: [], deadlines: [], documents: [] });
  }

  const [clientsRows, casesRows, deadlinesRows, docsRows] = await Promise.all([
    executeOracleSql('SELECT ID, NAME, STAGE, AREA, DOCUMENT FROM LGH_CLIENTS WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT ID, TITLE, CNJ_NUMBER, STAGE, AREA FROM LGH_CASES WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT ID, TITLE, DUE_DATE, STATUS, PRIORITY FROM LGH_DEADLINES WHERE FIRM_ID = :firmId', { firmId }),
    executeOracleSql('SELECT ID, TITLE, CATEGORY, FILE_NAME, STATUS FROM LGH_DOCUMENTS WHERE FIRM_ID = :firmId', { firmId }),
  ]);

  return res.json({
    clients: clientsRows
      .filter((r) => matchesSearch([col(r, 'NAME'), col(r, 'DOCUMENT'), col(r, 'AREA')], q))
      .slice(0, 6)
      .map((r) => ({ id: col(r, 'ID'), name: col(r, 'NAME'), stage: col(r, 'STAGE'), area: col(r, 'AREA') })),
    cases: casesRows
      .filter((r) => matchesSearch([col(r, 'TITLE'), col(r, 'CNJ_NUMBER'), col(r, 'AREA')], q))
      .slice(0, 6)
      .map((r) => ({
        id: col(r, 'ID'),
        title: col(r, 'TITLE'),
        cnjNumber: col(r, 'CNJ_NUMBER'),
        stage: col(r, 'STAGE'),
      })),
    deadlines: deadlinesRows
      .filter((r) => matchesSearch([col(r, 'TITLE'), col(r, 'DUE_DATE')], q))
      .slice(0, 6)
      .map((r) => ({
        id: col(r, 'ID'),
        title: col(r, 'TITLE'),
        dueDate: col(r, 'DUE_DATE'),
        status: col(r, 'STATUS'),
        priority: col(r, 'PRIORITY'),
      })),
    documents: docsRows
      .filter((r) => matchesSearch([col(r, 'TITLE'), col(r, 'FILE_NAME'), col(r, 'CATEGORY')], q))
      .slice(0, 6)
      .map((r) => ({
        id: col(r, 'ID'),
        title: col(r, 'TITLE'),
        category: col(r, 'CATEGORY'),
        status: col(r, 'STATUS'),
      })),
  });
});

// ── 16. LegalHub IA ──────────────────────────────────────────────────
app.get('/api/ai/history', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const [rows, { caseMap, userMap }] = await Promise.all([
    executeOracleSql(
      'SELECT * FROM LGH_AI_HISTORY WHERE FIRM_ID = :firmId ORDER BY CREATED_AT DESC FETCH FIRST 30 ROWS ONLY',
      { firmId }
    ),
    getFirmLookupMaps(firmId),
  ]);

  return res.json(
    rows.map((r) => {
      const cid = col(r, 'CASE_ID') || null;
      const uid = col(r, 'USER_ID') || null;
      return {
        id: col(r, 'ID'),
        userId: uid,
        userName: uid ? userMap.get(uid) || null : null,
        caseId: cid,
        caseTitle: cid ? caseMap.get(cid)?.title || null : null,
        taskType: col(r, 'TASK_TYPE') || 'geral',
        prompt: col(r, 'PROMPT') || '',
        response: col(r, 'RESPONSE') || '',
        createdAt: col(r, 'CREATED_AT'),
      };
    })
  );
});

app.post('/api/ai/assist', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const prompt = cleanStr(req.body?.prompt, 6000);
  const taskType = cleanStr(req.body?.taskType, 80) || 'geral';
  const caseId = cleanStr(req.body?.caseId, 64);

  if (!prompt) return res.status(400).json({ error: 'Descreva o pedido para o assistente jurídico.' });

  let caseContext = null;
  if (caseId) {
    const [caseRows, { clientMap }] = await Promise.all([
      executeOracleSql('SELECT * FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId', { id: caseId, firmId }),
      getFirmLookupMaps(firmId),
    ]);
    if (caseRows.length) {
      const c = caseRows[0];
      caseContext = {
        title: col(c, 'TITLE'),
        cnjNumber: col(c, 'CNJ_NUMBER'),
        court: col(c, 'COURT'),
        area: col(c, 'AREA'),
        stage: col(c, 'STAGE'),
        clientName: clientMap.get(col(c, 'CLIENT_ID')) || null,
        notes: col(c, 'NOTES') || '',
      };
    }
  }

  const aiResult = await runLegalAi({ taskType, prompt, caseContext });
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await executeOracleSql(
    `INSERT INTO LGH_AI_HISTORY (ID, FIRM_ID, USER_ID, CASE_ID, PROMPT, RESPONSE, TASK_TYPE, CREATED_AT)
     VALUES (:id, :firmId, :userId, :caseId, :prompt, :response, :taskType, :createdAt)`,
    {
      id,
      firmId,
      userId: req.user.id,
      caseId: caseContext ? caseId : null,
      prompt,
      response: aiResult.response,
      taskType,
      createdAt: now,
    }
  );

  await logActivity(firmId, req.user.id, 'IA_CONSULTA', 'ai', id, `Consultou LegalHub IA (${taskType}).`);
  return res.json({
    id,
    response: aiResult.response,
    suggestedDeadline: aiResult.suggestedDeadline,
    model: aiResult.model,
    createdAt: now,
  });
});

app.post('/api/ai/assist-file', requireAuth, upload.single('file'), async (req, res) => {
  const firmId = req.user.firmId;
  const file = req.file;
  if (!file || !file.buffer) {
    return res.status(400).json({ error: 'Anexe um arquivo PDF ou TXT para análise.' });
  }
  const userPrompt = cleanStr(req.body?.prompt, 4000) || 'Analise o documento anexado e destaque riscos, obrigações e prazos.';
  const taskType = cleanStr(req.body?.taskType, 80) || 'resumo';
  const caseId = cleanStr(req.body?.caseId, 64);

  const extracted = extractTextFromBuffer(file.buffer, file.originalname, file.mimetype);
  if (!extracted || extracted.length < 20) {
    return res.status(422).json({
      error: 'Não foi possível extrair texto deste PDF (pode ser imagem escaneada). Cole o texto manualmente ou envie um PDF pesquisável/TXT.',
    });
  }

  let caseContext = null;
  if (caseId) {
    const [caseRows, { clientMap }] = await Promise.all([
      executeOracleSql('SELECT * FROM LGH_CASES WHERE ID = :id AND FIRM_ID = :firmId', { id: caseId, firmId }),
      getFirmLookupMaps(firmId),
    ]);
    if (caseRows.length) {
      const c = caseRows[0];
      caseContext = {
        title: col(c, 'TITLE'),
        cnjNumber: col(c, 'CNJ_NUMBER'),
        court: col(c, 'COURT'),
        area: col(c, 'AREA'),
        stage: col(c, 'STAGE'),
        clientName: clientMap.get(col(c, 'CLIENT_ID')) || null,
        notes: col(c, 'NOTES') || '',
      };
    }
  }

  const combinedPrompt = `${userPrompt}\n\n---\nCONTEÚDO EXTRAÍDO DO ARQUIVO "${file.originalname}":\n${extracted.slice(0, 10000)}`;
  const aiResult = await runLegalAi({ taskType, prompt: combinedPrompt, caseContext });
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await executeOracleSql(
    `INSERT INTO LGH_AI_HISTORY (ID, FIRM_ID, USER_ID, CASE_ID, PROMPT, RESPONSE, TASK_TYPE, CREATED_AT)
     VALUES (:id, :firmId, :userId, :caseId, :prompt, :response, :taskType, :createdAt)`,
    {
      id,
      firmId,
      userId: req.user.id,
      caseId: caseContext ? caseId : null,
      prompt: `[Arquivo: ${file.originalname}] ${userPrompt}`,
      response: aiResult.response,
      taskType,
      createdAt: now,
    }
  );

  await logActivity(firmId, req.user.id, 'IA_ANALISE_ARQUIVO', 'ai', id, `Analisou "${file.originalname}" com LegalHub IA (${taskType}).`);
  return res.json({
    id,
    fileName: file.originalname,
    extractedChars: extracted.length,
    response: aiResult.response,
    suggestedDeadline: aiResult.suggestedDeadline,
    model: aiResult.model,
    createdAt: now,
  });
});

// ── 16.5 Resumo Diário de Prazos (WhatsApp Digest) ───────────────────
async function buildDailyDigestData(firmId) {
  const [firmRows, dlRows, { caseMap, userMap }] = await Promise.all([
    executeOracleSql('SELECT NAME FROM LGH_FIRMS WHERE ID = :id', { id: firmId }),
    executeOracleSql(
      `SELECT * FROM LGH_DEADLINES WHERE FIRM_ID = :firmId AND STATUS = 'pendente' ORDER BY DUE_DATE ASC`,
      { firmId }
    ),
    getFirmLookupMaps(firmId),
  ]);
  const firmName = col(firmRows[0], 'NAME') || 'LEGALHUB';
  const mapped = dlRows.map((r) => mapDeadline(r, caseMap, userMap));
  const urgent = mapped.filter((d) => d.daysRemaining !== null && d.daysRemaining <= 2);
  const overdue = urgent.filter((d) => d.daysRemaining < 0);
  const dueToday = urgent.filter((d) => d.daysRemaining === 0);
  const dueSoon = urgent.filter((d) => d.daysRemaining > 0 && d.daysRemaining <= 2);

  const lines = [
    `*LEGALHUB — Resumo Diário de Prazos*`,
    `Escritório: ${firmName}`,
    `Total pendente: ${mapped.length} | Críticos (até 48h): ${urgent.length}`,
    '',
  ];
  if (urgent.length === 0) {
    lines.push('Nenhum prazo atrasado ou vencendo nas próximas 48h.');
  } else {
    for (const d of urgent.slice(0, 12)) {
      const tag = d.daysRemaining < 0 ? `ATRASADO (${Math.abs(d.daysRemaining)}d)` : d.daysRemaining === 0 ? 'VENCE HOJE' : `D-${d.daysRemaining}`;
      lines.push(`• [${tag}] ${d.title} (${d.dueDate})${d.responsibleName ? ` — ${d.responsibleName}` : ''}`);
    }
  }
  const whatsappText = lines.join('\n');
  return {
    firmName,
    summary: { totalPending: mapped.length, urgentCount: urgent.length, overdueCount: overdue.length, dueTodayCount: dueToday.length, dueSoonCount: dueSoon.length },
    deadlines: urgent,
    whatsappText,
    waUrl: `https://wa.me/?text=${encodeURIComponent(whatsappText)}`,
  };
}

app.get('/api/automations/daily-digest', requireAuth, async (req, res) => {
  const data = await buildDailyDigestData(req.user.firmId);
  return res.json(data);
});

app.post('/api/automations/daily-digest/send', requireAuth, async (req, res) => {
  const data = await buildDailyDigestData(req.user.firmId);
  const phone = (process.env.WHATSAPP_PHONE || '').trim();
  const apiKey = (process.env.WHATSAPP_APIKEY || '').trim();
  if (!phone || !apiKey) {
    return res.json({ sent: false, reason: 'callmebot_not_configured', ...data });
  }
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(data.whatsappText)}&apikey=${encodeURIComponent(apiKey)}`;
  const sentOk = await new Promise((resolve) => {
    const r = https.get(url, { timeout: 8000 }, (resp) => { resp.resume(); resolve(resp.statusCode >= 200 && resp.statusCode < 300); });
    r.on('timeout', () => { r.destroy(); resolve(false); });
    r.on('error', () => resolve(false));
  });
  return res.json({ sent: sentOk, ...data });
});

// ── 17. Activity Log ─────────────────────────────────────────────────
app.get('/api/activity', requireAuth, async (req, res) => {
  const firmId = req.user.firmId;
  const [rows, usersRows] = await Promise.all([
    executeOracleSql(
      'SELECT * FROM LGH_ACTIVITY_LOG WHERE FIRM_ID = :firmId ORDER BY CREATED_AT DESC FETCH FIRST 30 ROWS ONLY',
      { firmId }
    ),
    executeOracleSql('SELECT ID, NAME FROM LGH_USERS WHERE FIRM_ID = :firmId', { firmId }),
  ]);
  const userMap = new Map(usersRows.map((u) => [col(u, 'ID'), col(u, 'NAME')]));
  return res.json(rows.map((r) => mapActivity(r, userMap)));
});

// ── 18. Platform Admin — Aprovação & Gestão de Escritórios ──────────
app.get('/api/admin/requests', requireAuth, requirePlatformAdmin, async (req, res) => {
  const statusFilter = cleanStr(req.query?.status, 30)?.toLowerCase();
  const [allReqRows, firmsRows, usersRows, casesRows] = await Promise.all([
    executeOracleSql(
      `SELECT ID, FIRM_NAME, CNPJ, NAME, EMAIL, PHONE, OAB, PLAN, STATUS, REVIEW_NOTES, REVIEWED_BY, REVIEWED_AT, CREATED_AT
       FROM LGH_REGISTRATION_REQUESTS
       ORDER BY CREATED_AT DESC`
    ),
    executeOracleSql('SELECT ID, NAME, CNPJ, PLAN, CREATED_AT FROM LGH_FIRMS ORDER BY CREATED_AT DESC'),
    executeOracleSql('SELECT ID, FIRM_ID, NAME FROM LGH_USERS'),
    executeOracleSql('SELECT ID, FIRM_ID FROM LGH_CASES'),
  ]);

  const reviewerMap = new Map(usersRows.map((u) => [col(u, 'ID'), col(u, 'NAME')]));
  const counts = { pending: 0, approved: 0, rejected: 0, total: allReqRows.length };
  const mappedRequests = allReqRows.map((r) => {
    const st = String(col(r, 'STATUS') || 'pending').toLowerCase();
    if (st === 'pending') counts.pending += 1;
    else if (st === 'approved') counts.approved += 1;
    else if (st === 'rejected') counts.rejected += 1;
    return mapRegistrationRequest(r, reviewerMap);
  });

  const requests =
    statusFilter && ['pending', 'approved', 'rejected'].includes(statusFilter)
      ? mappedRequests.filter((r) => String(r.status).toLowerCase() === statusFilter)
      : mappedRequests;

  const usersCountByFirm = new Map();
  for (const u of usersRows) {
    const fid = col(u, 'FIRM_ID');
    usersCountByFirm.set(fid, (usersCountByFirm.get(fid) || 0) + 1);
  }
  const casesCountByFirm = new Map();
  for (const c of casesRows) {
    const fid = col(c, 'FIRM_ID');
    casesCountByFirm.set(fid, (casesCountByFirm.get(fid) || 0) + 1);
  }

  const firms = firmsRows.map((f) => {
    const base = mapFirm(f);
    return {
      ...base,
      usersCount: usersCountByFirm.get(base.id) || 0,
      casesCount: casesCountByFirm.get(base.id) || 0,
    };
  });

  return res.json({ requests, counts, firms });
});

app.post('/api/admin/requests/:id/approve', requireAuth, requirePlatformAdmin, async (req, res) => {
  const id = cleanStr(req.params.id, 64);
  const reviewNotes = cleanStr(req.body?.reviewNotes, 1000) || null;
  const allowedPlans = ['Start', 'Pro', 'Enterprise'];
  const requestedPlan = cleanStr(req.body?.plan, 40);

  const reqRows = await executeOracleSql(
    'SELECT * FROM LGH_REGISTRATION_REQUESTS WHERE ID = :id',
    { id }
  );
  if (!reqRows.length) {
    return res.status(404).json({ error: 'Solicitação não encontrada.' });
  }
  const row = reqRows[0];
  const currentStatus = String(col(row, 'STATUS') || '').toLowerCase();
  if (currentStatus !== 'pending') {
    return res.status(400).json({ error: `Esta solicitação já foi processada (${currentStatus}).` });
  }

  const email = String(col(row, 'EMAIL') || '').toLowerCase();
  const existingUser = await executeOracleSql(
    'SELECT ID FROM LGH_USERS WHERE LOWER(EMAIL) = :email',
    { email }
  );
  if (existingUser.length > 0) {
    return res.status(409).json({ error: 'Já existe um usuário ativo com este e-mail.' });
  }

  const now = new Date().toISOString();
  const firmId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const firmName = col(row, 'FIRM_NAME');
  const cnpj = col(row, 'CNPJ') || null;
  const plan = requestedPlan && allowedPlans.includes(requestedPlan)
    ? requestedPlan
    : (col(row, 'PLAN') || 'Pro');
  const name = col(row, 'NAME');
  const oab = col(row, 'OAB') || null;
  const passwordHash = col(row, 'PASSWORD_HASH');

  await executeOracleSql(
    `INSERT INTO LGH_FIRMS (ID, NAME, CNPJ, PLAN, CREATED_AT)
     VALUES (:id, :name, :cnpj, :plan, :createdAt)`,
    { id: firmId, name: firmName, cnpj, plan, createdAt: now }
  );

  await executeOracleSql(
    `INSERT INTO LGH_USERS (ID, FIRM_ID, NAME, EMAIL, PASSWORD_HASH, ROLE, OAB, AVATAR_COLOR, ACTIVE, CREATED_AT)
     VALUES (:id, :firmId, :name, :email, :passwordHash, 'socio', :oab, '#4f46e5', 1, :createdAt)`,
    { id: userId, firmId, name, email, passwordHash, oab, createdAt: now }
  );

  await executeOracleSql(
    `UPDATE LGH_REGISTRATION_REQUESTS
     SET STATUS = 'approved', PLAN = :plan, REVIEW_NOTES = :reviewNotes, REVIEWED_BY = :reviewedBy, REVIEWED_AT = :reviewedAt
     WHERE ID = :id`,
    { id, plan, reviewNotes, reviewedBy: req.user.id, reviewedAt: now }
  );

  await logActivity(
    req.user.firmId,
    req.user.id,
    'APROVACAO_ESCRITORIO',
    'firm',
    firmId,
    `Escritório "${firmName}" (${email}) aprovado no plano ${plan}.`
  );
  await logActivity(
    firmId,
    userId,
    'CADASTRO_APROVADO',
    'firm',
    firmId,
    `Escritório "${firmName}" ativado pelo administrador.`
  );

  return res.json({
    ok: true,
    firm: { id: firmId, name: firmName, cnpj, plan, createdAt: now },
    user: { id: userId, firmId, name, email, role: 'socio', oab, active: true, createdAt: now },
  });
});

app.post('/api/admin/requests/:id/reject', requireAuth, requirePlatformAdmin, async (req, res) => {
  const id = cleanStr(req.params.id, 64);
  const reviewNotes = cleanStr(req.body?.reviewNotes, 1000) || null;

  const reqRows = await executeOracleSql(
    'SELECT ID, FIRM_NAME, EMAIL, STATUS FROM LGH_REGISTRATION_REQUESTS WHERE ID = :id',
    { id }
  );
  if (!reqRows.length) {
    return res.status(404).json({ error: 'Solicitação não encontrada.' });
  }
  const currentStatus = String(col(reqRows[0], 'STATUS') || '').toLowerCase();
  if (currentStatus !== 'pending') {
    return res.status(400).json({ error: `Esta solicitação já foi processada (${currentStatus}).` });
  }

  const now = new Date().toISOString();
  await executeOracleSql(
    `UPDATE LGH_REGISTRATION_REQUESTS
     SET STATUS = 'rejected', REVIEW_NOTES = :reviewNotes, REVIEWED_BY = :reviewedBy, REVIEWED_AT = :reviewedAt
     WHERE ID = :id`,
    { id, reviewNotes, reviewedBy: req.user.id, reviewedAt: now }
  );

  await logActivity(
    req.user.firmId,
    req.user.id,
    'RECUSA_ESCRITORIO',
    'request',
    id,
    `Solicitação de "${col(reqRows[0], 'FIRM_NAME')}" (${col(reqRows[0], 'EMAIL')}) recusada.`
  );

  return res.json({ ok: true, id, status: 'rejected', reviewNotes, reviewedAt: now });
});

app.post('/api/admin/firms', requireAuth, requirePlatformAdmin, async (req, res) => {
  const firmName = cleanStr(req.body?.firmName, 255);
  const cnpj = cleanStr(req.body?.cnpj, 40);
  const allowedPlans = ['Start', 'Pro', 'Enterprise'];
  const rawPlan = cleanStr(req.body?.plan, 40) || 'Pro';
  const plan = allowedPlans.includes(rawPlan) ? rawPlan : 'Pro';
  const name = cleanStr(req.body?.name, 180);
  const email = cleanStr(req.body?.email, 255)?.toLowerCase();
  const password = String(req.body?.password || '');
  const oab = cleanStr(req.body?.oab, 80);

  if (!firmName || firmName.length < 3) {
    return res.status(400).json({ error: 'Informe o nome do escritório.' });
  }
  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Informe nome e e-mail válidos do sócio titular.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'A senha inicial deve ter ao menos 6 caracteres.' });
  }

  const existing = await executeOracleSql(
    'SELECT ID FROM LGH_USERS WHERE LOWER(EMAIL) = :email',
    { email }
  );
  if (existing.length > 0) {
    return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });
  }

  const now = new Date().toISOString();
  const firmId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);

  await executeOracleSql(
    `INSERT INTO LGH_FIRMS (ID, NAME, CNPJ, PLAN, CREATED_AT)
     VALUES (:id, :name, :cnpj, :plan, :createdAt)`,
    { id: firmId, name: firmName, cnpj, plan, createdAt: now }
  );

  await executeOracleSql(
    `INSERT INTO LGH_USERS (ID, FIRM_ID, NAME, EMAIL, PASSWORD_HASH, ROLE, OAB, AVATAR_COLOR, ACTIVE, CREATED_AT)
     VALUES (:id, :firmId, :name, :email, :passwordHash, 'socio', :oab, '#4f46e5', 1, :createdAt)`,
    { id: userId, firmId, name, email, passwordHash, oab, createdAt: now }
  );

  await logActivity(
    req.user.firmId,
    req.user.id,
    'CRIACAO_ESCRITORIO_ADMIN',
    'firm',
    firmId,
    `Escritório "${firmName}" (${email}) criado diretamente pelo administrador no plano ${plan}.`
  );

  return res.status(201).json({
    firm: { id: firmId, name: firmName, cnpj, plan, createdAt: now, usersCount: 1, casesCount: 0 },
    user: { id: userId, firmId, name, email, role: 'socio', oab, active: true, createdAt: now },
  });
});

app.patch('/api/admin/firms/:id', requireAuth, requirePlatformAdmin, async (req, res) => {
  const id = cleanStr(req.params.id, 64);
  const rows = await executeOracleSql('SELECT ID, NAME, CNPJ, PLAN, CREATED_AT FROM LGH_FIRMS WHERE ID = :id', { id });
  if (!rows.length) {
    return res.status(404).json({ error: 'Escritório não encontrado.' });
  }
  const current = mapFirm(rows[0]);
  const allowedPlans = ['Start', 'Pro', 'Enterprise'];
  const nextName = req.body?.name !== undefined ? cleanStr(req.body.name, 255) || current.name : current.name;
  const nextCnpj = req.body?.cnpj !== undefined ? cleanStr(req.body.cnpj, 40) : current.cnpj;
  const requestedPlan = req.body?.plan !== undefined ? cleanStr(req.body.plan, 40) : current.plan;
  const nextPlan = allowedPlans.includes(requestedPlan) ? requestedPlan : current.plan;

  await executeOracleSql(
    `UPDATE LGH_FIRMS SET NAME = :name, CNPJ = :cnpj, PLAN = :plan WHERE ID = :id`,
    { id, name: nextName, cnpj: nextCnpj, plan: nextPlan }
  );

  return res.json({ ...current, name: nextName, cnpj: nextCnpj, plan: nextPlan });
});

// ── 404 & Error Handler (Express 5 compatible) ───────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Rota não encontrada.' });
});

app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Arquivo excede o limite máximo de 15MB.' });
  }
  if (err?.name === 'MulterError') {
    return res.status(400).json({ error: `Erro no upload: ${err.message}` });
  }
  console.error('[LegalHub API Error]', err?.message || err);
  return res.status(500).json({ error: 'Erro interno do servidor.' });
});

// ── Boot ─────────────────────────────────────────────────────────────
async function start() {
  try {
    console.log('[LegalHub] Verificando schema Oracle ATP...');
    await ensureLegalHubSchema();
    console.log('[LegalHub] Verificando seed inicial...');
    await seedDatabase();
  } catch (err) {
    console.error('[LegalHub] Erro na inicialização do Oracle ATP:', err.message);
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`[LegalHub API] Rodando em http://localhost:${PORT}`);
  });

  const shutdown = () => {
    console.log('[LegalHub API] Encerrando servidor...');
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start();
