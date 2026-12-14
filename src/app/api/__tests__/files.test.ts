import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => {
  const state: { scopes: Row[]; files: Row[] } = {
    scopes: [],
    files: [],
  };
  return state;
});

const storage = vi.hoisted(() => {
  const objects = new Map<string, { size: number; contentType: string }>();
  return {
    objects,
    signedUploadPaths: [] as string[],
    removed: [] as string[],
    reset() {
      objects.clear();
      this.signedUploadPaths = [];
      this.removed = [];
    },
    upload(path: string, size: number, contentType: string) {
      objects.set(path, { size, contentType });
    },
  };
});

vi.mock('@/data/supabase', () => {
  type Filter = (row: Row) => boolean;

  class FakeQuery {
    table: 'client_scopes' | 'project_files';
    op: 'select' | 'insert' | 'delete' = 'select';
    filters: Filter[] = [];
    orders: Array<{ col: string; ascending: boolean }> = [];
    singleMode: 'single' | 'maybe' | null = null;
    insertRow: Row | null = null;

    constructor(table: 'client_scopes' | 'project_files') {
      this.table = table;
    }

    select() {
      return this;
    }

    eq(col: string, value: unknown) {
      this.filters.push((row) => row[col] === value);
      return this;
    }

    order(col: string, options?: { ascending?: boolean }) {
      this.orders.push({ col, ascending: options?.ascending !== false });
      return this;
    }

    maybeSingle() {
      this.singleMode = 'maybe';
      return this;
    }

    single() {
      this.singleMode = 'single';
      return this;
    }

    insert(row: Row) {
      this.op = 'insert';
      this.insertRow = row;
      return this;
    }

    delete() {
      this.op = 'delete';
      return this;
    }

    private rows(): Row[] {
      return this.table === 'client_scopes' ? db.scopes : db.files;
    }

    private matching(): Row[] {
      let rows = [...this.rows()];
      this.filters.forEach((filter) => {
        rows = rows.filter(filter);
      });
      this.orders.forEach(({ col, ascending }) => {
        rows.sort((a, b) => {
          const av = String(a[col] ?? '');
          const bv = String(b[col] ?? '');
          return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      });
      return rows;
    }

    private execute() {
      if (this.op === 'insert' && this.insertRow) {
        const row: Row = {
          id: `file-${db.files.length + 1}`,
          created_at: new Date(Date.UTC(2026, 11, 6, 12, 0, db.files.length)).toISOString(),
          ...this.insertRow,
        };
        this.rows().push(row);
        return { data: this.singleMode ? row : [row], error: null };
      }

      if (this.op === 'delete') {
        const toDelete = new Set(this.matching());
        if (this.table === 'project_files') {
          db.files = db.files.filter((r) => !toDelete.has(r));
        }
        return { data: [...toDelete], error: null };
      }

      const rows = this.matching();
      if (this.singleMode) {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    }

    then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
      try {
        resolve(this.execute());
      } catch (err) {
        reject?.(err);
      }
    }
  }

  return {
    get supabase() {
      return {
        from: (table: 'client_scopes' | 'project_files') => new FakeQuery(table),
        storage: {
          from: () => ({
            createSignedUploadUrl: vi.fn(async (path: string) => {
              storage.signedUploadPaths.push(path);
              return {
                data: {
                  signedUrl: `https://storage.test/upload/${path}?token=test`,
                  token: 'test-token',
                  path,
                },
                error: null,
              };
            }),
            createSignedUrl: vi.fn(async (path: string, expiresIn: number) => {
              if (!storage.objects.has(path)) {
                return { data: null, error: { message: 'Object not found' } };
              }
              return {
                data: { signedUrl: `https://storage.test/object/${path}?expires=${expiresIn}` },
                error: null,
              };
            }),
            list: vi.fn(async (folder: string, options?: { search?: string }) => {
              const entries = [...storage.objects.entries()]
                .filter(([path]) => path.startsWith(`${folder}/`))
                .map(([path, object]) => ({
                  name: path.slice(folder.length + 1),
                  metadata: { size: object.size, mimetype: object.contentType },
                }))
                .filter((entry) => !options?.search || entry.name.includes(options.search));
              return { data: entries, error: null };
            }),
            remove: vi.fn(async (paths: string[]) => {
              paths.forEach((path) => {
                storage.objects.delete(path);
                storage.removed.push(path);
              });
              return { data: [], error: null };
            }),
          }),
        },
      };
    },
  };
});

const sessionEmail = vi.hoisted(() => ({ value: null as string | null }));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async (req: Request) => {
    const header = req.headers.get('authorization') || '';
    if (!header.startsWith('Bearer ')) return null;
    return sessionEmail.value;
  }),
}));

const emailMocks = vi.hoisted(() => ({
  sendProjectFileUploadedNotification: vi.fn(async () => true),
  shouldSendClientEmail: vi.fn(async () => true),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendProjectFileUploadedNotification: emailMocks.sendProjectFileUploadedNotification,
}));

vi.mock('@/lib/notificationPreferences', () => ({
  shouldSendClientEmail: emailMocks.shouldSendClientEmail,
}));

import { GET, POST, PUT, DELETE } from '@/app/api/files/route';

const CLIENT = 'client@example.com';
const OTHER = 'other@example.com';
const ADMIN = 'prateeqsharma@gmail.com';
const SCOPE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_SCOPE_ID = '22222222-2222-4222-8222-222222222222';

function authedRequest(url: string, init?: RequestInit) {
  return new Request(url, {
    ...init,
    headers: {
      Authorization: 'Bearer token',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });
}

function asEmail(email: string) {
  sessionEmail.value = email;
}

function prepareBody(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    scopeCode: 'SCOPE-1',
    fileName: 'brand-kit.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    ...overrides,
  });
}

async function prepareUpload(overrides: Record<string, unknown> = {}) {
  const res = await POST(
    authedRequest('http://localhost/api/files', { method: 'POST', body: prepareBody(overrides) })
  );
  return { res, json: await res.json() };
}

beforeEach(() => {
  vi.clearAllMocks();
  emailMocks.shouldSendClientEmail.mockResolvedValue(true);
  emailMocks.sendProjectFileUploadedNotification.mockResolvedValue(true);
  sessionEmail.value = null;
  storage.reset();
  db.scopes = [
    {
      id: SCOPE_ID,
      scope_code: 'SCOPE-1',
      company_name: 'Acme',
      client_email: CLIENT,
    },
    {
      id: OTHER_SCOPE_ID,
      scope_code: 'SCOPE-2',
      company_name: 'Other Co',
      client_email: OTHER,
    },
  ];
  db.files = [
    {
      id: 'file-existing',
      scope_id: SCOPE_ID,
      uploaded_by_role: 'client',
      uploaded_by_email: CLIENT,
      storage_path: `${SCOPE_ID}/old-logo.png`,
      file_name: 'old-logo.png',
      mime_type: 'image/png',
      size_bytes: 2048,
      created_at: '2026-12-05T10:00:00.000Z',
    },
    {
      id: 'file-private',
      scope_id: OTHER_SCOPE_ID,
      uploaded_by_role: 'client',
      uploaded_by_email: OTHER,
      storage_path: `${OTHER_SCOPE_ID}/private.pdf`,
      file_name: 'private.pdf',
      mime_type: 'application/pdf',
      size_bytes: 4096,
      created_at: '2026-12-05T11:00:00.000Z',
    },
  ];
  storage.upload(`${SCOPE_ID}/old-logo.png`, 2048, 'image/png');
  storage.upload(`${OTHER_SCOPE_ID}/private.pdf`, 4096, 'application/pdf');
});

describe('GET /api/files', () => {
  it('returns 401 without a valid session', async () => {
    const res = await GET(new Request('http://localhost/api/files?scopeCode=SCOPE-1'));
    expect(res.status).toBe(401);
  });

  it('returns only the verified client scope files with signed URLs', async () => {
    asEmail(CLIENT);
    const res = await GET(authedRequest('http://localhost/api/files?scopeCode=SCOPE-1'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.files).toHaveLength(1);
    expect(json.files[0].file_name).toBe('old-logo.png');
    expect(json.files[0].signed_url).toContain('expires=600');
    expect(json.files[0]).not.toHaveProperty('storage_path');
  });

  it('forbids reading another client scope', async () => {
    asEmail(CLIENT);
    const res = await GET(authedRequest('http://localhost/api/files?scopeCode=SCOPE-2'));
    expect(res.status).toBe(403);
  });

  it('allows admin access to any scope', async () => {
    asEmail(ADMIN);
    const res = await GET(authedRequest('http://localhost/api/files?scopeCode=SCOPE-2'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.files[0].file_name).toBe('private.pdf');
  });

  it('returns 404 for an unknown scope', async () => {
    asEmail(CLIENT);
    const res = await GET(authedRequest('http://localhost/api/files?scopeCode=SCOPE-404'));
    expect(res.status).toBe(404);
  });
});

describe('POST /api/files (prepare upload)', () => {
  it('rejects unsupported file types', async () => {
    asEmail(CLIENT);
    const { res } = await prepareUpload({ mimeType: 'text/html' });
    expect(res.status).toBe(400);
  });

  it('rejects files over the 25 MB cap', async () => {
    asEmail(CLIENT);
    const { res } = await prepareUpload({ sizeBytes: 25 * 1024 * 1024 + 1 });
    expect(res.status).toBe(400);
  });

  it('mints a signed upload URL inside the scope folder', async () => {
    asEmail(CLIENT);
    const { res, json } = await prepareUpload();
    expect(res.status).toBe(200);
    expect(json.upload.path.startsWith(`${SCOPE_ID}/`)).toBe(true);
    expect(json.upload.path.endsWith('.pdf')).toBe(true);
    expect(json.upload.signed_url).toContain('storage.test/upload');
    expect(storage.signedUploadPaths).toHaveLength(1);
  });

  it('forbids preparing an upload for another client scope', async () => {
    asEmail(CLIENT);
    const { res } = await prepareUpload({ scopeCode: 'SCOPE-2' });
    expect(res.status).toBe(403);
  });
});

describe('PUT /api/files (confirm upload)', () => {
  it('rejects a path outside the authorized scope', async () => {
    asEmail(CLIENT);
    const res = await PUT(
      authedRequest('http://localhost/api/files', {
        method: 'PUT',
        body: JSON.stringify({
          scopeCode: 'SCOPE-1',
          path: `${OTHER_SCOPE_ID}/stolen.pdf`,
          fileName: 'stolen.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 100,
        }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('returns 404 when the object was never uploaded', async () => {
    asEmail(CLIENT);
    const { json } = await prepareUpload();
    const res = await PUT(
      authedRequest('http://localhost/api/files', {
        method: 'PUT',
        body: JSON.stringify({
          scopeCode: 'SCOPE-1',
          path: json.upload.path,
          fileName: 'brand-kit.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
        }),
      })
    );
    expect(res.status).toBe(404);
  });

  it('records verified metadata and ignores forged role/email fields', async () => {
    asEmail(CLIENT);
    const { json } = await prepareUpload();
    storage.upload(json.upload.path, 1234, 'application/pdf');

    const res = await PUT(
      authedRequest('http://localhost/api/files', {
        method: 'PUT',
        body: JSON.stringify({
          scopeCode: 'SCOPE-1',
          path: json.upload.path,
          fileName: 'brand-kit.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
          uploaded_by_role: 'admin',
          uploaded_by_email: 'forged@example.com',
        }),
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.file.uploaded_by_role).toBe('client');
    expect(body.file.uploaded_by_email).toBe(CLIENT);
    expect(body.file.size_bytes).toBe(1234);
    expect(body.file.signed_url).toContain('expires=600');
    expect(body.file).not.toHaveProperty('storage_path');
    expect(db.files.some((file) => file.storage_path === json.upload.path)).toBe(true);
    expect(emailMocks.sendProjectFileUploadedNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientRole: 'admin',
        uploaderEmail: CLIENT,
        scopeCode: 'SCOPE-1',
        fileName: 'brand-kit.pdf',
      })
    );
  });

  it('records admin uploads with the admin role and notifies client when milestone_email is enabled', async () => {
    asEmail(ADMIN);
    const { json } = await prepareUpload({ scopeCode: 'SCOPE-2', fileName: 'deliverable.zip', mimeType: 'application/zip' });
    storage.upload(json.upload.path, 5000, 'application/zip');

    const res = await PUT(
      authedRequest('http://localhost/api/files', {
        method: 'PUT',
        body: JSON.stringify({
          scopeCode: 'SCOPE-2',
          path: json.upload.path,
          fileName: 'deliverable.zip',
          mimeType: 'application/zip',
          sizeBytes: 5000,
        }),
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.file.uploaded_by_role).toBe('admin');
    expect(body.file.uploaded_by_email).toBe(ADMIN);
    expect(emailMocks.shouldSendClientEmail).toHaveBeenCalledWith(OTHER, 'milestone_email');
    expect(emailMocks.sendProjectFileUploadedNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientRole: 'client',
        recipientEmail: OTHER,
        scopeCode: 'SCOPE-2',
        fileName: 'deliverable.zip',
      })
    );
  });

  it('skips client email notification on admin upload when milestone_email preference is false', async () => {
    asEmail(ADMIN);
    emailMocks.shouldSendClientEmail.mockResolvedValueOnce(false);
    const { json } = await prepareUpload({ scopeCode: 'SCOPE-2', fileName: 'silent.zip', mimeType: 'application/zip' });
    storage.upload(json.upload.path, 5000, 'application/zip');

    const res = await PUT(
      authedRequest('http://localhost/api/files', {
        method: 'PUT',
        body: JSON.stringify({
          scopeCode: 'SCOPE-2',
          path: json.upload.path,
          fileName: 'silent.zip',
          mimeType: 'application/zip',
          sizeBytes: 5000,
        }),
      })
    );

    expect(res.status).toBe(201);
    expect(emailMocks.sendProjectFileUploadedNotification).not.toHaveBeenCalled();
  });

  it('supports expanded screen recording and modern image MIME types', async () => {
    asEmail(CLIENT);
    const mp4 = await prepareUpload({ scopeCode: 'SCOPE-1', fileName: 'walkthrough.mp4', mimeType: 'video/mp4' });
    expect(mp4.res.status).toBe(200);

    const heic = await prepareUpload({ scopeCode: 'SCOPE-1', fileName: 'photo.heic', mimeType: 'image/heic' });
    expect(heic.res.status).toBe(200);
  });
});

describe('DELETE /api/files', () => {
  it('returns 401 without a valid session', async () => {
    const res = await DELETE(new Request('http://localhost/api/files?fileId=file-1', { method: 'DELETE' }));
    expect(res.status).toBe(401);
  });

  it('forbids deleting another client file or an admin deliverable as client', async () => {
    asEmail(ADMIN);
    const { json } = await prepareUpload({ scopeCode: 'SCOPE-1', fileName: 'deliverable.pdf', mimeType: 'application/pdf' });
    storage.upload(json.upload.path, 2000, 'application/pdf');
    const putRes = await PUT(
      authedRequest('http://localhost/api/files', {
        method: 'PUT',
        body: JSON.stringify({
          scopeCode: 'SCOPE-1',
          path: json.upload.path,
          fileName: 'deliverable.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 2000,
        }),
      })
    );
    const created = (await putRes.json()).file as { id: string };

    // Other client cannot delete
    asEmail(OTHER);
    const otherRes = await DELETE(
      authedRequest(`http://localhost/api/files?fileId=${created.id}`, { method: 'DELETE' })
    );
    expect(otherRes.status).toBe(403);

    // Owning client cannot delete admin deliverable
    asEmail(CLIENT);
    const clientDelivRes = await DELETE(
      authedRequest(`http://localhost/api/files?fileId=${created.id}`, { method: 'DELETE' })
    );
    expect(clientDelivRes.status).toBe(403);
    expect(db.files.some((f) => f.id === created.id)).toBe(true);

    // Admin can delete any file
    asEmail(ADMIN);
    const adminRes = await DELETE(
      authedRequest(`http://localhost/api/files?fileId=${created.id}`, { method: 'DELETE' })
    );
    expect(adminRes.status).toBe(200);
    expect(db.files.some((f) => f.id === created.id)).toBe(false);
    expect(storage.removed).toContain(json.upload.path);
  });

  it('allows owning client to delete their own uploaded file', async () => {
    asEmail(CLIENT);
    const { json } = await prepareUpload({ scopeCode: 'SCOPE-1', fileName: 'logo.png', mimeType: 'image/png' });
    storage.upload(json.upload.path, 1500, 'image/png');
    const putRes = await PUT(
      authedRequest('http://localhost/api/files', {
        method: 'PUT',
        body: JSON.stringify({
          scopeCode: 'SCOPE-1',
          path: json.upload.path,
          fileName: 'logo.png',
          mimeType: 'image/png',
          sizeBytes: 1500,
        }),
      })
    );
    const created = (await putRes.json()).file as { id: string };

    const delRes = await DELETE(
      authedRequest(`http://localhost/api/files?fileId=${created.id}`, { method: 'DELETE' })
    );
    expect(delRes.status).toBe(200);
    expect(db.files.some((f) => f.id === created.id)).toBe(false);
    expect(storage.removed).toContain(json.upload.path);
  });
});
