import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatDate } from '../services/api';
import { Icon } from '../components/Icons';

const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export function PublicCollectPage() {
  const { token } = useParams();
  const fileInputRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [requestInfo, setRequestInfo] = useState(null);
  const [loadError, setLoadError] = useState('');

  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadedDoc, setUploadedDoc] = useState(null);

  useEffect(() => {
    let active = true;
    async function fetchRequest() {
      setLoading(true);
      setLoadError('');
      try {
        const res = await api.getCollectRequest(token);
        if (!active) return;
        const info = res?.document || res?.request || res;
        setRequestInfo(info);
        if (info?.title) setTitle(info.title);
      } catch (err) {
        if (!active) return;
        setLoadError(err.message || 'Link de coleta inválido ou expirado.');
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchRequest();
    return () => {
      active = false;
    };
  }, [token]);

  const validateAndSelectFile = (candidate) => {
    setUploadError('');
    if (!candidate) return;
    const isAllowedExt = /\.(pdf|jpe?g|png|webp)$/i.test(candidate.name || '');
    if (!ACCEPTED_TYPES.includes(candidate.type) && !isAllowedExt) {
      setUploadError('Formato não suportado. Envie apenas PDF, JPG, PNG ou WEBP.');
      return;
    }
    if (candidate.size > MAX_SIZE_BYTES) {
      setUploadError('O arquivo excede o limite máximo de 10 MB.');
      return;
    }
    setFile(candidate);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) validateAndSelectFile(dropped);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setUploadError('');
    if (!file) {
      setUploadError('Selecione um arquivo PDF ou imagem antes de enviar.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    if (title.trim()) formData.append('title', title.trim());
    if (notes.trim()) formData.append('notes', notes.trim());

    setUploading(true);
    try {
      const res = await api.uploadCollectFile(token, formData);
      setUploadedDoc(res?.document || res || { title: title || file.name });
      setFile(null);
      setNotes('');
    } catch (err) {
      setUploadError(err.message || 'Não foi possível enviar o arquivo. Tente novamente.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="collect-page">
      <div style={{ marginBottom: 24, textAlign: 'center' }}>
        <Link to="/" className="lh-brand" style={{ justifyContent: 'center' }}>
          <div className="lh-logo-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M12 3V19M5 7H19M7 19H17" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />
              <path d="M5 7L3 13C3 14.5 4.2 15.5 5.5 15.5C6.8 15.5 8 14.5 8 13L5 7Z" stroke="#fbbf24" strokeWidth="1.6" strokeLinejoin="round" />
              <path d="M19 7L16 13C16 14.5 17.2 15.5 18.5 15.5C19.8 15.5 21 14.5 21 13L19 7Z" stroke="#fbbf24" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="lh-brand-text" style={{ textAlign: 'left' }}>
            <div className="lh-brand-row">
              <strong>LEGALHUB</strong>
              <span className="lh-online-pill">DocCollect</span>
            </div>
            <span className="lh-tagline">Portal Seguro de Envio de Documentos</span>
          </div>
        </Link>
      </div>

      <div className="collect-card">
        {loading ? (
          <div className="loading-state">
            <span className="spinner" />
            <span>Validando link seguro de envio...</span>
          </div>
        ) : loadError ? (
          <div className="empty-state" style={{ padding: '24px 8px' }}>
            <span className="empty-state-icon"><Icon name="lock" size={32} /></span>
            <strong>Link indisponível</strong>
            <p>{loadError}</p>
            <Link to="/" className="btn btn-secondary btn-sm mt-2">
              Ir para LEGALHUB
            </Link>
          </div>
        ) : uploadedDoc ? (
          <div className="empty-state" style={{ padding: '24px 8px' }}>
            <span className="empty-state-icon" style={{ color: 'var(--green)' }}>
              <Icon name="checkCircle" size={44} />
            </span>
            <strong style={{ fontSize: '1.2rem' }}>Documento enviado com sucesso!</strong>
            <p>
              Recebemos seu arquivo{' '}
              <strong style={{ color: 'var(--text)' }}>
                {uploadedDoc.title || uploadedDoc.fileName || 'documento'}
              </strong>{' '}
              com segurança. A equipe jurídica já foi notificada.
            </p>
            <div className="flex gap-2 mt-4 flex-wrap" style={{ justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setUploadedDoc(null)}
              >
                Enviar outro arquivo
              </button>
              <Link to="/" className="btn btn-ghost btn-sm">
                Concluir
              </Link>
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-4">
              <span className="badge badge-green mb-2" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Icon name="lock" size={13} /> Envio criptografado • Sem login
              </span>
              <h1 style={{ fontSize: '1.35rem', color: 'var(--text)', marginTop: 6 }}>
                {requestInfo?.title || 'Solicitação de Documento'}
              </h1>
              <p style={{ fontSize: '0.9rem', color: 'var(--muted)', marginTop: 6 }}>
                {requestInfo?.description ||
                  requestInfo?.notes ||
                  'Envie abaixo o documento solicitado pelo seu advogado em formato PDF ou imagem (JPG, PNG ou WEBP).'}
              </p>

              {(requestInfo?.firmName || requestInfo?.clientName || requestInfo?.dueDate || requestInfo?.createdAt) && (
                <div
                  className="mt-4"
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    display: 'grid',
                    gap: 6,
                    fontSize: '0.84rem',
                  }}
                >
                  {requestInfo?.firmName && (
                    <div>
                      <span style={{ color: 'var(--muted)' }}>Escritório: </span>
                      <strong style={{ color: 'var(--text)' }}>{requestInfo.firmName}</strong>
                    </div>
                  )}
                  {requestInfo?.clientName && (
                    <div>
                      <span style={{ color: 'var(--muted)' }}>Cliente: </span>
                      <strong style={{ color: 'var(--text)' }}>{requestInfo.clientName}</strong>
                    </div>
                  )}
                  {(requestInfo?.dueDate || requestInfo?.createdAt) && (
                    <div>
                      <span style={{ color: 'var(--muted)' }}>
                        {requestInfo?.dueDate ? 'Prazo sugerido: ' : 'Solicitado em: '}
                      </span>
                      <strong style={{ color: 'var(--text)' }}>
                        {formatDate(requestInfo.dueDate || requestInfo.createdAt)}
                      </strong>
                    </div>
                  )}
                </div>
              )}
            </div>

            <form className="form-grid" onSubmit={handleSubmit}>
              <div className="field">
                <label className="label" htmlFor="collect-title">
                  Identificação do documento
                </label>
                <input
                  id="collect-title"
                  type="text"
                  className="input"
                  placeholder="Ex: RG e CPF, Comprovante de residência..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div
                className={`collect-dropzone ${dragOver ? 'dragover' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => validateAndSelectFile(e.target.files?.[0])}
                />
                <span style={{ color: file ? 'var(--green)' : 'var(--primary)' }}>
                  <Icon name={file ? 'fileText' : 'cloudUpload'} size={34} />
                </span>
                {file ? (
                  <>
                    <strong style={{ color: 'var(--green)', fontSize: '0.92rem' }}>{file.name}</strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                      {(file.size / 1024 / 1024).toFixed(2)} MB • Clique para trocar o arquivo
                    </span>
                  </>
                ) : (
                  <>
                    <strong style={{ color: 'var(--text)', fontSize: '0.92rem' }}>
                      Arraste seu arquivo aqui ou clique para selecionar
                    </strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                      PDF, JPG, PNG ou WEBP • Máximo 10 MB
                    </span>
                  </>
                )}
              </div>

              <div className="field">
                <label className="label" htmlFor="collect-notes">
                  Observações (opcional)
                </label>
                <textarea
                  id="collect-notes"
                  className="textarea"
                  style={{ minHeight: 74 }}
                  placeholder="Alguma informação adicional para o advogado..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              {uploadError && (
                <div
                  role="alert"
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'var(--red-soft)',
                    border: '1px solid var(--red-border)',
                    color: 'var(--red)',
                    fontSize: '0.84rem',
                  }}
                >
                  {uploadError}
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={uploading}>
                {uploading ? 'Enviando documento...' : 'Enviar Documento com Segurança →'}
              </button>
            </form>
          </div>
        )}
      </div>

      <p style={{ marginTop: 20, fontSize: '0.76rem', color: 'var(--muted)', textAlign: 'center' }}>
        Protegido em conformidade com a LGPD • LEGALHUB DocCollect
      </p>
    </div>
  );
}

export default PublicCollectPage;
