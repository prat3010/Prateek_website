export interface SiteDirectoryLink {
  label: string;
  href: string;
  description: string;
}

export interface SiteDirectoryGroup {
  id: string;
  title: string;
  noirFolder: string;
  links: SiteDirectoryLink[];
}

/**
 * Canonical navigation directory shared by Navbar ("Explore") and Footer.
 * Keeps every user-facing page discoverable while preserving auth/email-only routes:
 * - /admin is appended only when the signed-in user passes isAdminEmail().
 * - /rag/login (redirect alias) and /auth/confirm (email OTP token interstitial) stay unlisted.
 */
export const SITE_DIRECTORY_GROUPS: SiteDirectoryGroup[] = [
  {
    id: 'portfolio',
    title: 'Portfolio & Labs',
    noirFolder: '/portfolio',
    links: [
      { label: 'Home', href: '/', description: 'Main portfolio & overview' },
      { label: 'Blog', href: '/blog', description: 'Engineering notes & guides' },
      { label: 'Playground', href: '/playground', description: 'Prototypes, games & AI toys' },
      { label: 'Terminal', href: '/terminal', description: 'Interactive diagnostics CLI' },
      { label: 'Analytics', href: '/analytics', description: 'Public visitor telemetry' },
    ],
  },
  {
    id: 'services',
    title: 'Services & Client',
    noirFolder: '/client',
    links: [
      { label: 'Services', href: '/services', description: 'Fixed-scope plans & sprints' },
      { label: 'Async Process', href: '/async', description: 'No-call written delivery flow' },
      { label: 'Scoping Lab', href: '/scoping', description: 'Interactive instant quote' },
      { label: 'Demo Workspace', href: '/demo/dashboard', description: 'Read-only client portal tour' },
      { label: 'Client Portal', href: '/dashboard', description: 'Active scopes, files & invoices' },
    ],
  },
  {
    id: 'retriever',
    title: 'Retriever AI & Account',
    noirFolder: '/retriever',
    links: [
      { label: 'Retriever AI', href: '/rag', description: 'Hybrid pgvector RAG platform' },
      { label: 'Benchmarks', href: '/rag/benchmarks', description: 'Live VPS load & p50 telemetry' },
      { label: 'RAG Studio', href: '/rag/app', description: 'Knowledge base & embed studio' },
      { label: 'Sign In', href: '/login', description: 'Client & Studio authentication' },
      { label: 'Privacy', href: '/privacy', description: 'Privacy & telemetry architecture' },
    ],
  },
];

export function getSiteDirectoryGroups(isAdmin: boolean): SiteDirectoryGroup[] {
  if (!isAdmin) return SITE_DIRECTORY_GROUPS;

  return SITE_DIRECTORY_GROUPS.map((group) =>
    group.id === 'retriever'
      ? {
          ...group,
          links: [
            ...group.links,
            { label: 'Admin Control', href: '/admin', description: 'Master ops & outreach center' },
          ],
        }
      : group
  );
}
