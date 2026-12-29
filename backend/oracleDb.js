import https from 'https';
import { URL } from 'url';

export function getOrdsConfig() {
  return {
    host: (process.env.ORDS_HOST || '').trim(),
    path: (process.env.ORDS_PATH || '/ords/admin/_/sql').trim(),
    auth: (process.env.ORDS_AUTH || '').trim(),
  };
}

export function isOrdsConfigured() {
  const cfg = getOrdsConfig();
  return Boolean(cfg.host && cfg.auth);
}

function escapeSqlString(str) {
  return str.replace(/'/g, "''").replace(/&/g, "' || CHR(38) || '");
}

function formatOracleValue(val, key) {
  if (val === null || val === undefined) {
    return 'NULL';
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) {
      throw new Error(`Bind numérico inválido para :${key}`);
    }
    return String(val);
  }
  if (typeof val === 'boolean') {
    return val ? '1' : '0';
  }
  if (val instanceof Date) {
    return `'${val.toISOString().replace(/'/g, "''")}'`;
  }
  const str = String(val);
  if (str.length === 0) {
    return 'NULL';
  }
  // Fatia strings > 3200 chars em TO_CLOB(...) concatenados (evita limite literal VARCHAR2 Oracle)
  if (str.length > 3200) {
    const chunks = [];
    for (let i = 0; i < str.length; i += 3000) {
      chunks.push(`TO_CLOB('${escapeSqlString(str.slice(i, i + 3000))}')`);
    }
    return chunks.join(' || ');
  }
  return `'${escapeSqlString(str)}'`;
}

export function bindOracleSql(sqlText, binds = {}) {
  const keys = Object.keys(binds);
  if (keys.length === 0) return sqlText;

  // Substituição em passagem única evita re-substituição quando valores contêm ":outroCampo"
  const sortedKeys = keys.sort((a, b) => b.length - a.length);
  const pattern = sortedKeys
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const regex = new RegExp(`:(${pattern})\\b`, 'g');

  return sqlText.replace(regex, (_, key) => formatOracleValue(binds[key], key));
}

export function executeOracleSql(sqlText, binds = {}, timeoutMs = 20000) {
  const ords = getOrdsConfig();
  if (!ords.host || !ords.auth) {
    return Promise.reject(new Error('ORDS_HOST ou ORDS_AUTH não configurados no .env'));
  }

  const boundSql = bindOracleSql(sqlText, binds);
  const bodyBuf = Buffer.from(boundSql, 'utf8');
  const targetUrl = new URL(ords.path, ords.host);

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: targetUrl.hostname,
        port: targetUrl.port || 443,
        path: targetUrl.pathname + targetUrl.search,
        method: 'POST',
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/sql',
          'Content-Length': bodyBuf.length,
          Authorization: `Basic ${ords.auth}`,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`ORDS HTTP ${res.statusCode}: ${raw.slice(0, 300)}`));
          }
          try {
            const parsed = JSON.parse(raw);
            const firstItem = parsed?.items?.[0];
            if (firstItem?.errorCode || firstItem?.errorDetails) {
              const err = new Error(firstItem.errorDetails || `ORA-${firstItem.errorCode}`);
              err.oracleErrorCode = firstItem.errorCode;
              return reject(err);
            }
            if (firstItem?.resultSet) {
              return resolve(firstItem.resultSet.items || []);
            }
            return resolve(parsed?.items || []);
          } catch (e) {
            return reject(new Error(`Falha ao parsear resposta ORDS: ${e.message}`));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Timeout ORDS após ${timeoutMs}ms`));
    });
    req.on('error', (err) => reject(err));
    req.write(bodyBuf);
    req.end();
  });
}

export function col(row, name) {
  if (!row) return undefined;
  const lower = name.toLowerCase();
  if (lower in row) return row[lower];
  const upper = name.toUpperCase();
  if (upper in row) return row[upper];
  return undefined;
}

const DDL_STATEMENTS = [
  `CREATE TABLE LGH_FIRMS (
    ID VARCHAR2(64) PRIMARY KEY,
    NAME VARCHAR2(255) NOT NULL,
    CNPJ VARCHAR2(40),
    PLAN VARCHAR2(40) DEFAULT 'Pro',
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_USERS (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    NAME VARCHAR2(180) NOT NULL,
    EMAIL VARCHAR2(255) NOT NULL UNIQUE,
    PASSWORD_HASH VARCHAR2(255) NOT NULL,
    ROLE VARCHAR2(40) DEFAULT 'advogado' NOT NULL,
    OAB VARCHAR2(80),
    AVATAR_COLOR VARCHAR2(30),
    ACTIVE NUMBER(1) DEFAULT 1 NOT NULL,
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_CLIENTS (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    NAME VARCHAR2(255) NOT NULL,
    TYPE VARCHAR2(20) DEFAULT 'PF',
    DOCUMENT VARCHAR2(40),
    EMAIL VARCHAR2(255),
    PHONE VARCHAR2(40),
    STAGE VARCHAR2(40) DEFAULT 'lead',
    AREA VARCHAR2(120),
    ORIGIN VARCHAR2(120),
    NOTES CLOB,
    CREATED_AT VARCHAR2(40) NOT NULL,
    UPDATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_CASES (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    CLIENT_ID VARCHAR2(64) REFERENCES LGH_CLIENTS(ID) ON DELETE SET NULL,
    CNJ_NUMBER VARCHAR2(60),
    TITLE VARCHAR2(300) NOT NULL,
    COURT VARCHAR2(180),
    AREA VARCHAR2(120),
    STAGE VARCHAR2(40) DEFAULT 'distribuicao',
    RESPONSIBLE_ID VARCHAR2(64) REFERENCES LGH_USERS(ID) ON DELETE SET NULL,
    CASE_VALUE NUMBER(14, 2) DEFAULT 0,
    PRIORITY VARCHAR2(30) DEFAULT 'media',
    TIMELINE_JSON CLOB,
    NOTES CLOB,
    CREATED_AT VARCHAR2(40) NOT NULL,
    UPDATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_DEADLINES (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    CASE_ID VARCHAR2(64) REFERENCES LGH_CASES(ID) ON DELETE SET NULL,
    TITLE VARCHAR2(300) NOT NULL,
    DUE_DATE VARCHAR2(40) NOT NULL,
    DEADLINE_TYPE VARCHAR2(60),
    RESPONSIBLE_ID VARCHAR2(64) REFERENCES LGH_USERS(ID) ON DELETE SET NULL,
    STATUS VARCHAR2(40) DEFAULT 'pendente',
    PRIORITY VARCHAR2(30) DEFAULT 'media',
    NOTES CLOB,
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_DOCUMENTS (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    CASE_ID VARCHAR2(64) REFERENCES LGH_CASES(ID) ON DELETE SET NULL,
    CLIENT_ID VARCHAR2(64) REFERENCES LGH_CLIENTS(ID) ON DELETE SET NULL,
    TITLE VARCHAR2(300) NOT NULL,
    CATEGORY VARCHAR2(80),
    FILE_URL VARCHAR2(1000),
    FILE_NAME VARCHAR2(300),
    FILE_SIZE NUMBER DEFAULT 0,
    COLLECT_TOKEN VARCHAR2(120),
    STATUS VARCHAR2(40) DEFAULT 'ativo',
    CONTENT_TEXT CLOB,
    UPLOADED_BY VARCHAR2(64),
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_FINANCE (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    CASE_ID VARCHAR2(64) REFERENCES LGH_CASES(ID) ON DELETE SET NULL,
    CLIENT_ID VARCHAR2(64) REFERENCES LGH_CLIENTS(ID) ON DELETE SET NULL,
    TITLE VARCHAR2(300) NOT NULL,
    TX_TYPE VARCHAR2(30) NOT NULL,
    CATEGORY VARCHAR2(80),
    AMOUNT NUMBER(14, 2) DEFAULT 0 NOT NULL,
    DUE_DATE VARCHAR2(40),
    STATUS VARCHAR2(40) DEFAULT 'pendente',
    NOTES CLOB,
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_CALCULATIONS (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    CASE_ID VARCHAR2(64) REFERENCES LGH_CASES(ID) ON DELETE SET NULL,
    TITLE VARCHAR2(300) NOT NULL,
    PRINCIPAL NUMBER(14, 2) DEFAULT 0 NOT NULL,
    START_DATE VARCHAR2(40),
    END_DATE VARCHAR2(40),
    INDEX_NAME VARCHAR2(60),
    INTEREST_MONTHLY NUMBER(8, 4) DEFAULT 1,
    FINE_PERCENT NUMBER(8, 4) DEFAULT 0,
    RESULT_JSON CLOB,
    CREATED_BY VARCHAR2(64),
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_JURISPRUDENCE (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    TRIBUNAL VARCHAR2(60),
    PROCESS_REF VARCHAR2(180),
    RELATOR VARCHAR2(180),
    THEME VARCHAR2(300) NOT NULL,
    SUMMARY CLOB,
    CITATION CLOB,
    TAGS VARCHAR2(400),
    FAVORITE NUMBER(1) DEFAULT 0,
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_AUTOMATIONS (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    NAME VARCHAR2(255) NOT NULL,
    TRIGGER_EVENT VARCHAR2(120),
    ACTION_TYPE VARCHAR2(120),
    CONFIG_JSON CLOB,
    ACTIVE NUMBER(1) DEFAULT 1,
    RUN_COUNT NUMBER DEFAULT 0,
    LAST_RUN_AT VARCHAR2(40),
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_AI_HISTORY (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    USER_ID VARCHAR2(64),
    CASE_ID VARCHAR2(64) REFERENCES LGH_CASES(ID) ON DELETE SET NULL,
    PROMPT CLOB,
    RESPONSE CLOB,
    TASK_TYPE VARCHAR2(80),
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_ACTIVITY_LOG (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_ID VARCHAR2(64) NOT NULL REFERENCES LGH_FIRMS(ID),
    USER_ID VARCHAR2(64),
    ACTION VARCHAR2(120) NOT NULL,
    ENTITY_TYPE VARCHAR2(80),
    ENTITY_ID VARCHAR2(64),
    DETAILS CLOB,
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
  `CREATE TABLE LGH_REGISTRATION_REQUESTS (
    ID VARCHAR2(64) PRIMARY KEY,
    FIRM_NAME VARCHAR2(255) NOT NULL,
    CNPJ VARCHAR2(40),
    NAME VARCHAR2(180) NOT NULL,
    EMAIL VARCHAR2(255) NOT NULL,
    PHONE VARCHAR2(60),
    OAB VARCHAR2(80),
    PASSWORD_HASH VARCHAR2(255) NOT NULL,
    PLAN VARCHAR2(40) DEFAULT 'Pro',
    STATUS VARCHAR2(30) DEFAULT 'pending' NOT NULL,
    REVIEW_NOTES CLOB,
    REVIEWED_BY VARCHAR2(64),
    REVIEWED_AT VARCHAR2(40),
    CREATED_AT VARCHAR2(40) NOT NULL
  )`,
];

export const LEGALHUB_TABLES = [
  'LGH_FIRMS',
  'LGH_USERS',
  'LGH_CLIENTS',
  'LGH_CASES',
  'LGH_DEADLINES',
  'LGH_DOCUMENTS',
  'LGH_FINANCE',
  'LGH_CALCULATIONS',
  'LGH_JURISPRUDENCE',
  'LGH_AUTOMATIONS',
  'LGH_AI_HISTORY',
  'LGH_ACTIVITY_LOG',
  'LGH_REGISTRATION_REQUESTS',
];

export async function ensureLegalHubSchema() {
  if (!isOrdsConfigured()) {
    console.warn('[LegalHub OracleATP] ORDS_HOST/ORDS_AUTH não configurados.');
    return false;
  }

  for (const ddl of DDL_STATEMENTS) {
    try {
      await executeOracleSql(ddl);
    } catch (err) {
      if (err.oracleErrorCode === 955 || /ORA-00955/i.test(err.message)) {
        continue;
      }
      throw err;
    }
  }

  // Migrações aditivas idempotentes
  const migrations = [
    'ALTER TABLE LGH_CASES ADD (PUBLIC_TOKEN VARCHAR2(120))',
  ];
  for (const alter of migrations) {
    try {
      await executeOracleSql(alter);
    } catch (err) {
      // ORA-01430: coluna já existe
      if (err.oracleErrorCode === 1430 || /ORA-01430/i.test(err.message)) {
        continue;
      }
      throw err;
    }
  }
  return true;
}
