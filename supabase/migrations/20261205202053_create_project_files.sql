-- Private client project files (brand kits, logos, screenshots, documents).
-- Metadata lives in project_files; bytes live in the private `project-files`
-- Storage bucket. Browser uploads/downloads use short-lived signed URLs minted
-- by /api/files, so clients never receive bucket credentials.

CREATE TABLE IF NOT EXISTS public.project_files (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES public.client_scopes(id) ON DELETE CASCADE,
  uploaded_by_role TEXT NOT NULL CHECK (uploaded_by_role IN ('client', 'admin')),
  uploaded_by_email TEXT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_project_files_scope_created
  ON public.project_files (scope_id, created_at DESC);

ALTER TABLE public.project_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own project_files" ON public.project_files;
CREATE POLICY "Clients can select own project_files"
  ON public.project_files FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.client_scopes
      WHERE client_scopes.id = project_files.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Service role manages project_files" ON public.project_files;
CREATE POLICY "Service role manages project_files"
  ON public.project_files TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.project_files FROM anon, authenticated;
GRANT SELECT ON public.project_files TO authenticated;
GRANT ALL ON public.project_files TO service_role;

-- Private bucket: 25 MB cap, document/image/brand-kit MIME surface.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'project-files',
  'project-files',
  false,
  26214400,
  ARRAY[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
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
    'application/octet-stream'
  ]
) ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Deny public download for project-files" ON storage.objects;
CREATE POLICY "Deny public download for project-files"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'project-files' AND false);

DROP POLICY IF EXISTS "Service role manages project-files" ON storage.objects;
CREATE POLICY "Service role manages project-files"
  ON storage.objects TO service_role
  USING (bucket_id = 'project-files')
  WITH CHECK (bucket_id = 'project-files');
