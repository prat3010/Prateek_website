'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileArchive, FileImage, FileText, Film, Loader2, Paperclip, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import styles from './ProjectFilesPanel.module.css';

export interface ProjectFile {
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by_role: 'client' | 'admin';
  uploaded_by_email: string;
  created_at: string;
  signed_url: string | null;
}

interface ProjectFilesPanelProps {
  scopeCode: string;
  getAccessToken: () => Promise<string | null>;
  heading?: string;
  viewerRole?: 'client' | 'admin';
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function FileTypeIcon({ mimeType }: { mimeType: string }) {
  if (mimeType.startsWith('image/')) return <FileImage size={18} aria-hidden="true" />;
  if (mimeType.startsWith('video/')) return <Film size={18} aria-hidden="true" />;
  if (mimeType.includes('zip') || mimeType.includes('compressed') || mimeType.includes('rar')) {
    return <FileArchive size={18} aria-hidden="true" />;
  }
  return <FileText size={18} aria-hidden="true" />;
}

export function ProjectFilesPanel({
  scopeCode,
  getAccessToken,
  heading = 'Project Files',
  viewerRole = 'client',
}: ProjectFilesPanelProps) {
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [uploadNote, setUploadNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadFiles = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!scopeCode) return;
      if (!options?.silent) setIsLoading(true);
      setError(null);
      try {
        const token = await getAccessToken();
        if (!token) {
          setError('Sign in again to view project files.');
          return;
        }
        const res = await fetch(`/api/files?scopeCode=${encodeURIComponent(scopeCode)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setError(data?.error || 'Could not load project files.');
          return;
        }
        setFiles(Array.isArray(data?.files) ? data.files : []);
      } catch {
        setError('Network error while loading project files.');
      } finally {
        setIsLoading(false);
      }
    },
    [scopeCode, getAccessToken]
  );

  useEffect(() => {
    if (scopeCode) {
      void Promise.resolve().then(() => loadFiles());
    }
  }, [scopeCode, loadFiles]);

  const handleSelection = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = '';
    if (selected.length === 0 || isUploading || !scopeCode) return;

    const token = await getAccessToken();
    if (!token) {
      toast.error('Sign in again to upload files.');
      return;
    }

    setIsUploading(true);
    setError(null);
    const uploaded: ProjectFile[] = [];

    try {
      for (const [index, file] of selected.entries()) {
        if (file.size > MAX_FILE_BYTES) {
          toast.error(`${file.name} is larger than 25 MB.`);
          continue;
        }

        setUploadNote(`Uploading ${index + 1} of ${selected.length}: ${file.name}`);

        const prepareRes = await fetch('/api/files', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            scopeCode,
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
          }),
        });
        const prepared = await prepareRes.json().catch(() => null);
        if (!prepareRes.ok || !prepared?.upload?.signed_url || !prepared?.upload?.path) {
          toast.error(prepared?.error || `Could not prepare ${file.name}.`);
          continue;
        }

        const putRes = await fetch(prepared.upload.signed_url, {
          method: 'PUT',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        });
        if (!putRes.ok) {
          toast.error(`Upload failed for ${file.name}. Please retry.`);
          continue;
        }

        const confirmRes = await fetch('/api/files', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            scopeCode,
            path: prepared.upload.path,
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
          }),
        });
        const confirmed = await confirmRes.json().catch(() => null);
        if (!confirmRes.ok || !confirmed?.file) {
          toast.error(confirmed?.error || `Could not record ${file.name}.`);
          continue;
        }
        uploaded.push(confirmed.file as ProjectFile);
      }

      if (uploaded.length > 0) {
        setFiles((prev) => {
          const seen = new Set(uploaded.map((file) => file.id));
          return [...uploaded, ...prev.filter((file) => !seen.has(file.id))];
        });
        toast.success(uploaded.length === 1 ? 'File uploaded.' : `${uploaded.length} files uploaded.`);
      }
    } catch {
      toast.error('Network error while uploading. Please retry.');
    } finally {
      setIsUploading(false);
      setUploadNote('');
    }
  };

  const handleDelete = async (file: ProjectFile) => {
    if (deletingId) return;
    const token = await getAccessToken();
    if (!token) {
      toast.error('Sign in again to delete files.');
      return;
    }
    setDeletingId(file.id);
    try {
      const res = await fetch(`/api/files?fileId=${encodeURIComponent(file.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || `Could not delete ${file.file_name}.`);
        return;
      }
      setFiles((prev) => prev.filter((item) => item.id !== file.id));
      toast.success(`Removed ${file.file_name}.`);
    } catch {
      toast.error('Network error while deleting file.');
    } finally {
      setDeletingId(null);
    }
  };

  if (!scopeCode) return null;

  return (
    <section className={styles.panel} aria-label={heading}>
      <div className={styles.header}>
        <div>
          <h4 className={styles.title}>
            <Paperclip size={16} aria-hidden="true" /> {heading}
            {files.length > 0 && <span className={styles.count}>{files.length}</span>}
          </h4>
          <p className={styles.subtitle}>
            Brand kits, logos, screenshots, short screen recordings, PDFs, or ZIPs up to 25 MB. Private bucket — download
            links expire after 10 minutes.
          </p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.refreshBtn}
            onClick={() => void loadFiles({ silent: true })}
            disabled={isLoading || isUploading}
            aria-label="Refresh project files"
          >
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </button>
          <label className={styles.uploadBtn}>
            {isUploading ? (
              <Loader2 size={14} className={styles.spin} aria-hidden="true" />
            ) : (
              <Paperclip size={14} aria-hidden="true" />
            )}
            {isUploading ? 'Uploading…' : 'Upload file'}
            <input
              type="file"
              className={styles.fileInput}
              multiple
              disabled={isUploading}
              onChange={(event) => void handleSelection(event)}
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/heic,image/heif,image/avif,application/pdf,application/zip,application/x-zip-compressed,application/x-7z-compressed,application/vnd.rar,application/x-rar-compressed,video/mp4,video/quicktime,video/webm,text/plain,text/markdown,text/csv,application/json,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/postscript,application/octet-stream,.heic,.avif,.mp4,.mov,.webm,.7z,.rar"
            />
          </label>
        </div>
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <p className={styles.status} role="status" aria-live="polite">
        {uploadNote}
      </p>

      {isLoading && files.length === 0 ? (
        <p className={styles.empty}>Loading files…</p>
      ) : files.length === 0 ? (
        <p className={styles.empty}>
          No files yet. Upload your brand kit or a screenshot here instead of emailing attachments.
        </p>
      ) : (
        <ul className={styles.list} data-lenis-prevent>
          {files.map((file) => (
            <li key={file.id} className={styles.fileRow}>
              <span className={styles.fileIcon}>
                <FileTypeIcon mimeType={file.mime_type} />
              </span>
              <span className={styles.fileMeta}>
                <span className={styles.fileName} title={file.file_name}>
                  {file.file_name}
                </span>
                <span className={styles.fileSub}>
                  {formatBytes(file.size_bytes)} · {file.uploaded_by_role === 'admin' ? 'Prateek' : 'Client'} ·{' '}
                  {formatDate(file.created_at)}
                </span>
              </span>
              <div className={styles.rowActions}>
                {file.signed_url ? (
                  <a
                    className={styles.download}
                    href={file.signed_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Download ${file.file_name}`}
                  >
                    <Download size={14} aria-hidden="true" /> Download
                  </a>
                ) : (
                  <span className={styles.unavailable}>Unavailable</span>
                )}
                {(viewerRole === 'admin' || file.uploaded_by_role === 'client') && (
                  <button
                    type="button"
                    className={styles.deleteBtn}
                    onClick={() => void handleDelete(file)}
                    disabled={deletingId === file.id || isUploading}
                    aria-label={`Delete ${file.file_name}`}
                    title={`Delete ${file.file_name}`}
                  >
                    {deletingId === file.id ? (
                      <Loader2 size={13} className={styles.spin} aria-hidden="true" />
                    ) : (
                      <Trash2 size={13} aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
