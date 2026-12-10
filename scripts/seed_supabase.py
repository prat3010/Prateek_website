#!/usr/bin/env python3
"""
Seed Supabase tables with data from TypeScript data files.
Reads .env.local for credentials. Uses Supabase REST API directly.
Usage: python3 scripts/seed_supabase.py
"""

import os, json, sys, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ── helpers ──────────────────────────────────────────────────────────

def load_env():
    path = os.path.join(ROOT, '.env.local')
    if os.path.exists(path):
        with open(path) as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    k, v = line.split('=', 1)
                    os.environ.setdefault(k, v)
    
    # Check if required environment variables are set
    if 'NEXT_PUBLIC_SUPABASE_URL' not in os.environ or 'SUPABASE_SERVICE_ROLE_KEY' not in os.environ:
        print("Error: Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.")
        sys.exit(1)

def supabase_rest(method, table, body=None):
    url = os.environ['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/') + f'/rest/v1/{table}'
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    headers = {
        'apikey': key,
        'Authorization': f'Bearer {key}',
        'Content-Type': 'application/json',
        'Prefer': 'return=representation',
    }
    data = json.dumps(body).encode() if body else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        print(f'  HTTP {e.code}: {e.read().decode()}')
        return None

def upsert(table, rows, conflict_col='id'):
    """Upsert rows using POST with on_conflict."""
    if not rows:
        return []
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    url = os.environ['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/') + f'/rest/v1/{table}?on_conflict={conflict_col}'
    headers = {
        'apikey': key,
        'Authorization': f'Bearer {key}',
        'Content-Type': 'application/json',
        'Prefer': f'resolution=merge-duplicates,return=representation',
    }
    body = rows if isinstance(rows, list) else [rows]
    data = json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, headers=headers, method='POST')
    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        print(f'  HTTP {e.code}: {e.read().decode()}')
        return None

def clear_table(table):
    supabase_rest('DELETE', f'{table}?id=not.is.null')

SAFE_SYNC = '--safe-sync' in sys.argv or os.environ.get('SAFE_SYNC', '').lower() in ('1', 'true')

def get_existing_db_records(table, conflict_col='id'):
    """Fetch existing table records with updated_at timestamp to check for drift."""
    try:
        url = os.environ['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/') + f'/rest/v1/{table}?select={conflict_col},updated_at'
        key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
        headers = {
            'apikey': key,
            'Authorization': f'Bearer {key}',
        }
        req = urllib.request.Request(url, headers=headers, method='GET')
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read())
            return {row[conflict_col]: row.get('updated_at') for row in data if conflict_col in row}
    except Exception:
        return {}

def filter_drift_protected_rows(table, rows, file_path, conflict_col='id'):
    """Filter out rows where Supabase DB updated_at is newer than local JSON file mtime."""
    if not SAFE_SYNC or not rows or not os.path.exists(file_path):
        return rows
    
    file_mtime = os.path.getmtime(file_path)
    existing = get_existing_db_records(table, conflict_col)
    if not existing:
        return rows

    safe_rows = []
    skipped_count = 0
    from datetime import datetime, timezone
    file_dt = datetime.fromtimestamp(file_mtime, timezone.utc)

    for row in rows:
        key_val = row.get(conflict_col)
        db_updated_str = existing.get(key_val)
        if db_updated_str:
            try:
                db_dt = datetime.fromisoformat(db_updated_str.replace('Z', '+00:00'))
                if db_dt > file_dt:
                    skipped_count += 1
                    continue
            except Exception:
                pass
        safe_rows.append(row)
    
    if skipped_count > 0:
        print(f'  [Drift Protect] Skipped {skipped_count} row(s) in {table} because live Supabase data is newer than local file.')
    return safe_rows


def load_certificates(root=ROOT):
    """Load certificates.json; return (rows, parsed_ok)."""
    path = os.path.join(root, 'src', 'data', 'certificates.json')
    try:
        with open(path, 'r') as f:
            return json.load(f), True
    except Exception as e:
        print(f'  Failed to load certificates.json: {e}')
        return [], False


def sync_certificates(rows, parsed_ok):
    """Upsert certificates, or clear only when the file is explicitly empty.

    A missing or unparseable file must never wipe the live table.
    """
    if not parsed_ok:
        print('  Keeping existing certificates: source JSON did not parse.')
        return
    if rows:
        upsert('certificates', rows, 'slug')
    else:
        print('  certificates.json is explicitly empty; clearing table.')
        clear_table('certificates')


def merge_intake_defaults(resume_data, defaults):
    """Add missing questionnaire defaults without overwriting customizations."""
    intake = resume_data.get('intake')
    if not isinstance(intake, dict):
        intake = {}
    for key, fallback in defaults.items():
        intake.setdefault(key, fallback)
    resume_data['intake'] = intake
    return intake


def require_sync_api_key():
    """Return SYNC_API_KEY or fail. There is deliberately no fallback secret."""
    secret = os.getenv('SYNC_API_KEY', '').strip()
    if not secret:
        raise RuntimeError(
            'SYNC_API_KEY is required for cache revalidation; refusing to use a fallback secret.'
        )
    return secret


def main() -> None:
    print('')
    print('Seeding portfolio data into Supabase…')
    if SAFE_SYNC:
        print('  [Drift Protect Enabled: Checking record timestamps before upserting]')
    print('')

    load_env()
    revalidate_secret = require_sync_api_key()

    # ── 1. Projects ──────────────────────────────────────────────────────

    print('Projects…')
    projects_file = os.path.join(ROOT, 'src', 'data', 'projects.json')
    try:
        with open(projects_file, 'r') as f:
            projects_raw = json.load(f)
    except Exception as e:
        print(f'  Failed to load projects.json: {e}')
        projects_raw = []

    for p in projects_raw:
        p['slug'] = p.pop('id')
        p['isLive'] = p.get('isLive', False)
        p['status'] = p.get('status', 'soon')
        p.setdefault('longDescription', p.get('longDescription', ''))
        p.setdefault('description_business', '')
        p.setdefault('longDescription_business', '')
        p.setdefault('systemRole', '')
        p.setdefault('telemetryBadge', '')
        p.setdefault('sshCommand', '')
    if projects_raw:
        projects_to_upsert = filter_drift_protected_rows('projects', projects_raw, projects_file, 'slug')
        if projects_to_upsert:
            res = upsert('projects', projects_to_upsert, 'slug')
            if res is None:
                print('  Notice: Missing column detected on Supabase DB. Retrying with core project columns...')
                core_projects = []
                for item in projects_to_upsert:
                    cp = dict(item)
                    cp.pop('category', None)
                    cp.pop('systemRole', None)
                    cp.pop('telemetryBadge', None)
                    cp.pop('ctaLabel', None)
                    cp.pop('architectureHighlights', None)
                    cp.pop('challenges', None)
                    cp.pop('keyDeliverables', None)
                    cp.pop('sshCommand', None)
                    core_projects.append(cp)
                upsert('projects', core_projects, 'slug')
    print(f'  {len(projects_raw)} projects processed')

    # ── 2. Skills ────────────────────────────────────────────────────────

    print('Skills…')
    try:
        with open(os.path.join(ROOT, 'src', 'data', 'skills.json'), 'r') as f:
            skills_raw = json.load(f)
    except Exception as e:
        print(f'  Failed to load skills.json: {e}')
        skills_raw = []

    for s in skills_raw:
        s.pop('id', None)
        s.pop('created_at', None)
        s.pop('updated_at', None)
        s.setdefault('level', '')
        s.setdefault('prereq', '')
        s.setdefault('status', '')
        s.setdefault('projects', [])
        s.setdefault('description_business', '')
        s.setdefault('name_business', '')
    if skills_raw:
        upsert('skills', skills_raw, 'name')
    print(f'  {len(skills_raw)} skills synced')

    # ── 3. Certificates ──────────────────────────────────────────────────

    print('Certificates…')
    certs_raw, certs_parsed = load_certificates()
    sync_certificates(certs_raw, certs_parsed)
    print(f'  {len(certs_raw)} certificates processed')

    # ── 4. Profile (resume) ──────────────────────────────────────────────

    print('Profile…')
    try:
        with open(os.path.join(ROOT, 'src', 'data', 'resume.json'), 'r') as f:
            resume_data = json.load(f)
    except Exception as e:
        print(f'  Failed to load resume.json: {e}')
        resume_data = None

    if resume_data:
        try:
            with open(os.path.join(ROOT, 'src', 'data', 'intakeQuestionnaireDefaults.json'), 'r') as f:
                questionnaire_defaults = json.load(f)
        except Exception as e:
            print(f'  Failed to load intakeQuestionnaireDefaults.json: {e}')
            questionnaire_defaults = {}

        intake = merge_intake_defaults(resume_data, questionnaire_defaults)

        # Seed pricing_catalog_versions if empty or checksum changed
        if questionnaire_defaults:
            import hashlib
            canonical_catalog = json.dumps({
                'engines': questionnaire_defaults.get('engines', []),
                'features': questionnaire_defaults.get('features', []),
                'brandAssets': questionnaire_defaults.get('brandAssets', []),
                'maintenancePlans': questionnaire_defaults.get('maintenancePlans', []),
                'goals': questionnaire_defaults.get('goals', []),
                'quickServices': questionnaire_defaults.get('quickServices', []),
            }, separators=(',', ':'), sort_keys=False, ensure_ascii=False)
            checksum = hashlib.sha256(canonical_catalog.encode('utf-8')).hexdigest()
            try:
                active_rows = supabase_rest('GET', 'pricing_catalog_versions?status=eq.active&select=version,checksum_sha256&limit=1')
                if active_rows is not None:
                    if not active_rows or active_rows[0].get('checksum_sha256') != checksum:
                        if active_rows:
                            supabase_rest('PATCH', 'pricing_catalog_versions?status=eq.active', {'status': 'archived'})
                        supabase_rest('POST', 'pricing_catalog_versions', [{
                            'status': 'active',
                            'catalog_json': questionnaire_defaults,
                            'checksum_sha256': checksum,
                            'published_by': 'seed_supabase.py',
                            'notes': 'Auto-seeded from src/data/intakeQuestionnaireDefaults.json',
                        }])
                        print('  pricing_catalog_versions active row synced')
            except Exception as e:
                print(f'  pricing_catalog_versions sync skipped: {e}')

        row = {'id': 1, 'data': resume_data}
        res = upsert('profile', [row], 'id')
        if res is None:
            supabase_rest('PATCH', 'profile?id=eq.1', {'data': resume_data})
        try:
            with open(os.path.join(ROOT, 'src', 'data', 'resume.json'), 'w', encoding='utf-8') as f:
                json.dump(resume_data, f, indent=2, ensure_ascii=False)
                f.write('\n')
        except Exception as e:
            print(f'  Failed to write back updated resume.json: {e}')

        secret = revalidate_secret
        for u in [f"http://localhost:3000/api/revalidate?secret={secret}", f"https://prateeq.in/api/revalidate?secret={secret}"]:
            try:
                req = urllib.request.Request(u, method="POST")
                with urllib.request.urlopen(req, timeout=3) as resp:
                    pass
            except Exception:
                pass
    print('  resume profile synced (local & Supabase DB)')

    # ── 5. Blog Posts ────────────────────────────────────────────────────

    print('Blog Posts…')
    posts_dir = os.path.join(ROOT, 'src', 'content', 'posts')
    posts_to_sync = []
    if os.path.exists(posts_dir):
        for file_name in os.listdir(posts_dir):
            if file_name.endswith('.md'):
                slug = file_name[:-3]
                file_path = os.path.join(posts_dir, file_name)
                try:
                    with open(file_path, "r", encoding="utf-8") as f:
                        file_content = f.read()
                
                    title = slug
                    date = ""
                    excerpt = ""
                    cover_image = ""
                    tags = []
                    content_body = file_content
                
                    if file_content.startswith("---"):
                        parts = file_content.split("---", 2)
                        if len(parts) >= 3:
                            frontmatter = parts[1]
                            content_body = parts[2].strip()
                            for line in frontmatter.split("\n"):
                                line = line.strip()
                                if line.startswith("title:"):
                                    title = line.split("title:", 1)[1].strip().strip('"').strip("'")
                                elif line.startswith("date:"):
                                    date = line.split("date:", 1)[1].strip().strip('"').strip("'")
                                elif line.startswith("excerpt:"):
                                    excerpt = line.split("excerpt:", 1)[1].strip().strip('"').strip("'")
                                elif line.startswith("coverImage:"):
                                    cover_image = line.split("coverImage:", 1)[1].strip().strip('"').strip("'")
                                elif line.startswith("tags:"):
                                    tags_str = line.split("tags:", 1)[1].strip()
                                    try:
                                        tags = json.loads(tags_str)
                                    except Exception:
                                        tags_clean = tags_str.replace("[", "").replace("]", "").replace('%', '').replace('"', '').replace("'", "")
                                        tags = [t.strip() for t in tags_clean.split(",") if t.strip()]
                
                    posts_to_sync.append({
                        'slug': slug,
                        'title': title,
                        'date': date,
                        'excerpt': excerpt,
                        'tags': tags,
                        'coverImage': cover_image,
                        'content': content_body
                    })
                except Exception as e:
                    print(f'  Failed to parse {file_name}: {e}')

    if posts_to_sync:
        upsert('posts', posts_to_sync, 'slug')
    print(f'  {len(posts_to_sync)} blog posts synced')

    # ── 7. Playground Products ────────────────────────────────────────────
    print('\nSeeding playground_products...')
    playground_json_path = os.path.join(ROOT, 'src', 'data', 'playgroundItems.json')
    if os.path.exists(playground_json_path):
        try:
            with open(playground_json_path, 'r', encoding='utf-8') as f:
                pg_items = json.load(f)
            pg_rows = []
            for item in pg_items:
                pg_rows.append({
                    'slug': item.get('slug', ''),
                    'title': item.get('title', ''),
                    'tagline': item.get('tagline', ''),
                    'description': item.get('description', ''),
                    'kind': item.get('kind', 'saas'),
                    'taxonomy': item.get('taxonomy', 'toys-and-games'),
                    'is_commercial': item.get('isCommercial', False),
                    'price_inr': item.get('priceINR'),
                    'price_usd': item.get('priceUSD'),
                    'pricing_model': item.get('pricingModel', 'Free'),
                    'pricing_tiers': item.get('pricingTiers', []),
                    'status': item.get('status', 'live'),
                    'featured': item.get('featured', False),
                    'metrics_badge': item.get('metricsBadge', ''),
                    'preview_image': item.get('previewImage', ''),
                    'vibe_coded_date': item.get('vibeCodedDate', '2026-11-08'),
                    'tags': item.get('tags', []),
                    'tech_stack': item.get('techStack', []),
                    'highlights': item.get('highlights', []),
                    'controls_guide': item.get('controlsGuide', []),
                    'app_url': item.get('appUrl', ''),
                    'github_url': item.get('githubUrl', ''),
                    'component_name': item.get('componentName'),
                    'github_repo_source': item.get('githubRepoSource'),
                    'download_package_key': item.get('downloadPackageKey'),
                    'file_size': item.get('fileSize'),
                    'checksum_sha256': item.get('checksumSha256'),
                    'version': item.get('version', '1.0.0'),
                    'license_type': item.get('licenseType', 'free'),
                    'showcase_projects': item.get('showcaseProjects', []),
                    'parameters': item.get('parameters', {}),
                })
            if pg_rows:
                upsert('playground_products', pg_rows, 'slug')
                print(f'  {len(pg_rows)} playground products synced')
        except Exception as e:
            print(f'  Failed to seed playground_products: {e}')

    print('')
    print('Done!')


if __name__ == '__main__':
    main()
