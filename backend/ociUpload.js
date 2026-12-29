import https from 'https';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const UPLOADS_DIR = path.join(__dirname, 'uploads');

function sanitizeFileName(originalName) {
  const base = String(originalName || 'documento.bin')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  const safeBase = base || 'documento.bin';
  return `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeBase}`;
}

function putToOciUrl(targetUrlString, buffer, mimeType, timeoutMs = 20000) {
  const targetUrl = new URL(targetUrlString);
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: targetUrl.hostname,
        port: targetUrl.port || 443,
        path: targetUrl.pathname + targetUrl.search,
        method: 'PUT',
        timeout: timeoutMs,
        headers: {
          'Content-Type': mimeType || 'application/octet-stream',
          'Content-Length': buffer.length,
        },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve({ statusCode: res.statusCode });
          } else {
            reject(new Error(`OCI PUT falhou (HTTP ${res.statusCode}): ${body.slice(0, 200)}`));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`OCI PUT timeout após ${timeoutMs}ms`));
    });
    req.on('error', (err) => reject(err));
    req.write(buffer);
    req.end();
  });
}

function saveLocally(buffer, safeFileName) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const targetPath = path.join(UPLOADS_DIR, safeFileName);
  fs.writeFileSync(targetPath, buffer);
  return {
    url: `/uploads/${encodeURIComponent(safeFileName)}`,
    fileName: safeFileName,
    size: buffer.length,
    storage: 'local',
  };
}

export async function uploadBufferToOci(buffer, originalName, mimeType = 'application/octet-stream') {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Buffer de arquivo inválido ou vazio.');
  }

  const safeFileName = sanitizeFileName(originalName);
  const rawParUrl = (process.env.OCI_PAR_URL || '').trim();
  const rawPublicBase = (process.env.OCI_PUBLIC_BASE_URL || '').trim();

  if (rawParUrl) {
    const parBase = rawParUrl.endsWith('/') ? rawParUrl : `${rawParUrl}/`;
    const publicBase = rawPublicBase
      ? rawPublicBase.endsWith('/')
        ? rawPublicBase
        : `${rawPublicBase}/`
      : parBase;
    const encodedName = encodeURIComponent(safeFileName);

    try {
      await putToOciUrl(`${parBase}${encodedName}`, buffer, mimeType);
      return {
        url: `${publicBase}${encodedName}`,
        fileName: safeFileName,
        size: buffer.length,
        storage: 'oci',
      };
    } catch (err) {
      console.warn(`[LegalHub Storage] Falha no upload OCI, usando fallback local: ${err.message}`);
    }
  }

  return saveLocally(buffer, safeFileName);
}
