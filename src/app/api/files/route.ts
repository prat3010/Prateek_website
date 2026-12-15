import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { sendProjectFileUploadedNotification } from '@/lib/emailNotification';
import { shouldSendClientEmail } from '@/lib/notificationPreferences';
import { resolveClientScopeRole } from '@/lib/scopeAccess';
import { canPerformScopeAction, type ScopeAction } from '@/lib/scopePermissions';

const BUCKET = 'project-files';
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 600;
const MAX_FILE_NAME_LENGTH = 200;

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'image/heic',
  'image/heif',
  'image/avif',
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-7z-compressed',
  'application/vnd.rar',
  'application/x-rar-compressed',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/postscript',
  'application/octet-stream',
]);

interface ScopeRow {
  id: string;
  scope_code: string;
  company_name: string;
  client_email: string;
}

interface FileRow {
  id: string;
  scope_id: string;
  uploaded_by_role: 'client' | 'admin';
  uploaded_by_email: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

function sanitizeFileName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f/\\]/g, '_')
    .trim()
    .slice(0, MAX_FILE_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : null;
}

function normalizeMime(value: unknown): string {
  if (typeof value !== 'string') return 'application/octet-stream';
  return value.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
}

function normalizeSize(value: unknown): number | null {
  const size = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(size) || size <= 0 || size > MAX_FILE_BYTES) return null;
  return size;
}

function extensionFor(fileName: string): string {
  const match = fileName.match(/(\.[A-Za-z0-9]{1,10})$/);
  return match ? match[1].toLowerCase() : '';
}

async function resolveActor(req: Request) {
  const verifiedEmail = await getVerifiedSessionEmail(req);
  if (!verifiedEmail) return null;
  const email = verifiedEmail.toLowerCase();
  return { email, admin: isAdminEmail(email) };
}

async function loadAuthorizedScope(
  scopeCode: string,
  actor: { email: string; admin: boolean },
  requiredAction: ScopeAction = 'view_files'
): Promise<{ scope: ScopeRow | null; response: NextResponse | null }> {
  if (!supabase) {
    return {
      scope: null,
      response: NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 }),
    };
  }

  const { data, error } = await supabase
    .from('client_scopes')
    .select('id, scope_code, company_name, client_email')
    .eq('scope_code', scopeCode)
    .maybeSingle();

  if (error) {
    return { scope: null, response: NextResponse.json({ error: error.message }, { status: 500 }) };
  }
  if (!data) {
    return { scope: null, response: NextResponse.json({ error: 'Scope not found.' }, { status: 404 }) };
  }

  const scope = data as ScopeRow;
  const role = await resolveClientScopeRole(scope, actor.email, actor.admin);
  if (!role || !canPerformScopeAction(role, requiredAction)) {
    return {
      scope: null,
      response: NextResponse.json({ error: 'Forbidden: scope belongs to another account.' }, { status: 403 }),
    };
  }

  return { scope, response: null };
}

type PublicFileRow = Omit<FileRow, 'storage_path'> & { signed_url: string | null };

async function withSignedUrl(file: FileRow): Promise<PublicFileRow> {
  const { storage_path: storagePath, ...publicFields } = file;
  if (!supabase) return { ...publicFields, signed_url: null };
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS, { download: file.file_name });
  if (error || !data?.signedUrl) {
    console.warn('Project file signed URL warning:', error);
    return { ...publicFields, signed_url: null };
  }
  return { ...publicFields, signed_url: data.signedUrl };
}

export async function GET(req: Request) {
  try {
    const actor = await resolveActor(req);
    if (!actor) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    const scopeCode = new URL(req.url).searchParams.get('scopeCode')?.trim();
    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }

    const { scope, response } = await loadAuthorizedScope(scopeCode, actor);
    if (response || !scope) return response ?? NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const { data, error } = await supabase
      .from('project_files')
      .select('id, scope_id, uploaded_by_role, uploaded_by_email, storage_path, file_name, mime_type, size_bytes, created_at')
      .eq('scope_id', scope.id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const files = await Promise.all(((data || []) as FileRow[]).map((file) => withSignedUrl(file)));
    return NextResponse.json({ files });
  } catch (err) {
    console.error('Project files GET error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const actor = await resolveActor(req);
    if (!actor) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    const payload = await req.json().catch(() => null);
    const scopeCode = typeof payload?.scopeCode === 'string' ? payload.scopeCode.trim() : '';
    const fileName = sanitizeFileName(payload?.fileName);
    const mimeType = normalizeMime(payload?.mimeType);
    const sizeBytes = normalizeSize(payload?.sizeBytes);

    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }
    if (!fileName) {
      return NextResponse.json({ error: 'A valid fileName is required.' }, { status: 400 });
    }
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        { error: 'That file type is not supported. Upload images, PDFs, documents, or ZIP archives.' },
        { status: 400 }
      );
    }
    if (sizeBytes === null) {
      return NextResponse.json({ error: 'Files must be between 1 byte and 25 MB.' }, { status: 400 });
    }

    const { scope, response } = await loadAuthorizedScope(scopeCode, actor, 'upload_file');
    if (response || !scope) return response ?? NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const storagePath = `${scope.id}/${crypto.randomUUID()}${extensionFor(fileName)}`;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(storagePath);

    if (error || !data?.signedUrl || !data.token) {
      console.error('Project file upload URL error:', error);
      return NextResponse.json({ error: 'Could not prepare the upload. Please retry.' }, { status: 500 });
    }

    return NextResponse.json({
      upload: {
        path: data.path || storagePath,
        token: data.token,
        signed_url: data.signedUrl,
      },
    });
  } catch (err) {
    console.error('Project files POST error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const actor = await resolveActor(req);
    if (!actor) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    const payload = await req.json().catch(() => null);
    const scopeCode = typeof payload?.scopeCode === 'string' ? payload.scopeCode.trim() : '';
    const storagePath = typeof payload?.path === 'string' ? payload.path.trim() : '';
    const fileName = sanitizeFileName(payload?.fileName);
    const mimeType = normalizeMime(payload?.mimeType);
    const sizeBytes = normalizeSize(payload?.sizeBytes);

    if (!scopeCode || !storagePath) {
      return NextResponse.json({ error: 'scopeCode and path are required.' }, { status: 400 });
    }
    if (!fileName) {
      return NextResponse.json({ error: 'A valid fileName is required.' }, { status: 400 });
    }
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json({ error: 'That file type is not supported.' }, { status: 400 });
    }
    if (sizeBytes === null) {
      return NextResponse.json({ error: 'Files must be between 1 byte and 25 MB.' }, { status: 400 });
    }

    const { scope, response } = await loadAuthorizedScope(scopeCode, actor, 'upload_file');
    if (response || !scope) return response ?? NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const pathPattern = new RegExp(`^${scope.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/[0-9a-f-]{36}(\\.[A-Za-z0-9]{1,10})?$`);
    if (!pathPattern.test(storagePath)) {
      return NextResponse.json({ error: 'Invalid upload path for this scope.' }, { status: 400 });
    }

    const folder = scope.id;
    const baseName = storagePath.slice(folder.length + 1);
    const { data: listing, error: listError } = await supabase.storage
      .from(BUCKET)
      .list(folder, { limit: 100, search: baseName });

    if (listError) {
      console.error('Project file upload lookup error:', listError);
      return NextResponse.json({ error: 'Could not verify the upload. Please retry.' }, { status: 500 });
    }

    const uploadedObject = (listing || []).find((entry) => entry.name === baseName);
    if (!uploadedObject) {
      return NextResponse.json({ error: 'Upload not found. Please retry the upload.' }, { status: 404 });
    }

    const actualSize = Number(uploadedObject.metadata?.size ?? sizeBytes);
    const actualMime = normalizeMime(uploadedObject.metadata?.mimetype || mimeType);
    if (!Number.isFinite(actualSize) || actualSize <= 0 || actualSize > MAX_FILE_BYTES) {
      await supabase.storage.from(BUCKET).remove([storagePath]).catch(() => {});
      return NextResponse.json({ error: 'Uploaded file failed the 25 MB size check.' }, { status: 400 });
    }
    if (!ALLOWED_MIME_TYPES.has(actualMime)) {
      await supabase.storage.from(BUCKET).remove([storagePath]).catch(() => {});
      return NextResponse.json({ error: 'Uploaded file has an unsupported content type.' }, { status: 400 });
    }

    const { data: inserted, error: insertError } = await supabase
      .from('project_files')
      .insert({
        scope_id: scope.id,
        uploaded_by_role: actor.admin ? 'admin' : 'client',
        uploaded_by_email: actor.email,
        storage_path: storagePath,
        file_name: fileName,
        mime_type: actualMime,
        size_bytes: actualSize,
      })
      .select('id, scope_id, uploaded_by_role, uploaded_by_email, storage_path, file_name, mime_type, size_bytes, created_at')
      .single();

    if (insertError) {
      if (insertError.code === '23505') {
        const { data: existing } = await supabase
          .from('project_files')
          .select('id, scope_id, uploaded_by_role, uploaded_by_email, storage_path, file_name, mime_type, size_bytes, created_at')
          .eq('storage_path', storagePath)
          .maybeSingle();
        if (existing) {
          return NextResponse.json({ file: await withSignedUrl(existing as FileRow) });
        }
      }
      console.error('Project file metadata insert error:', insertError);
      return NextResponse.json({ error: 'Could not record the uploaded file.' }, { status: 500 });
    }

    const signedFile = await withSignedUrl(inserted as FileRow);

    try {
      if (actor.admin) {
        if (scope.client_email && (await shouldSendClientEmail(scope.client_email, 'milestone_email'))) {
          await sendProjectFileUploadedNotification({
            recipientRole: 'client',
            recipientEmail: scope.client_email,
            uploaderEmail: actor.email,
            scopeCode: scope.scope_code,
            companyName: scope.company_name,
            fileName,
            fileSizeBytes: actualSize,
            contentType: actualMime,
          });
        }
      } else {
        await sendProjectFileUploadedNotification({
          recipientRole: 'admin',
          uploaderEmail: actor.email,
          scopeCode: scope.scope_code,
          companyName: scope.company_name,
          fileName,
          fileSizeBytes: actualSize,
          contentType: actualMime,
        });
      }
    } catch (notifyErr) {
      console.warn('Project file upload notification failed:', notifyErr);
    }

    return NextResponse.json({ file: signedFile }, { status: 201 });
  } catch (err) {
    console.error('Project files PUT error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const actor = await resolveActor(req);
    if (!actor) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const urlFileId = new URL(req.url).searchParams.get('fileId')?.trim() || '';
    let bodyFileId = '';
    if (!urlFileId) {
      const payload = await req.json().catch(() => null);
      bodyFileId = typeof payload?.fileId === 'string' ? payload.fileId.trim() : '';
    }
    const fileId = urlFileId || bodyFileId;
    if (!fileId) {
      return NextResponse.json({ error: 'fileId is required.' }, { status: 400 });
    }

    const { data: fileRow, error: fileErr } = await supabase
      .from('project_files')
      .select('id, scope_id, uploaded_by_role, uploaded_by_email, storage_path, file_name')
      .eq('id', fileId)
      .maybeSingle();

    if (fileErr) {
      return NextResponse.json({ error: fileErr.message }, { status: 500 });
    }
    if (!fileRow) {
      return NextResponse.json({ error: 'File not found.' }, { status: 404 });
    }

    const row = fileRow as Pick<
      FileRow,
      'id' | 'scope_id' | 'uploaded_by_role' | 'uploaded_by_email' | 'storage_path' | 'file_name'
    >;

    const { data: scopeRow, error: scopeErr } = await supabase
      .from('client_scopes')
      .select('id, scope_code, company_name, client_email')
      .eq('id', row.scope_id)
      .maybeSingle();

    if (scopeErr) {
      return NextResponse.json({ error: scopeErr.message }, { status: 500 });
    }
    if (!scopeRow) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }

    const scope = scopeRow as ScopeRow;
    const role = await resolveClientScopeRole(scope, actor.email, actor.admin);
    if (!role || !canPerformScopeAction(role, 'upload_file')) {
      return NextResponse.json({ error: 'Forbidden: scope belongs to another account.' }, { status: 403 });
    }
    if (!actor.admin && row.uploaded_by_role !== 'client') {
      return NextResponse.json(
        { error: 'Forbidden: operator deliverables can only be removed by an admin.' },
        { status: 403 }
      );
    }

    const { error: removeErr } = await supabase.storage.from(BUCKET).remove([row.storage_path]);
    if (removeErr) {
      console.warn('Project file storage remove warning:', removeErr);
    }

    const { error: deleteErr } = await supabase
      .from('project_files')
      .delete()
      .eq('id', row.id);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true, id: row.id });
  } catch (err) {
    console.error('Project files DELETE error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
