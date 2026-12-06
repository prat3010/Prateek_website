import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';

interface AccountScope {
  scopeCode: string;
  companyName: string;
  status: string;
  depositPaid: boolean;
  isFullyPaid: boolean;
  totalInr: number;
  totalUsd: number;
  currency: string;
  createdAt: string;
}

interface AccountProfile {
  fullName: string;
  companyName: string;
  phone: string;
  country: string;
}

interface Account {
  email: string;
  userId: string | null;
  signedUpAt: string | null;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  profile: AccountProfile | null;
  scopes: AccountScope[];
}

async function authorize(req: Request): Promise<NextResponse | null> {
  const email = await getVerifiedSessionEmail(req);
  if (!email) {
    return NextResponse.json({ error: 'Unauthorized: Session authentication required.' }, { status: 401 });
  }
  if (!isAdminEmail(email)) {
    return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
  }
  return null;
}

export async function GET(req: Request) {
  try {
    const denied = await authorize(req);
    if (denied) return denied;
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const [usersResult, clientsResult, scopesResult] = await Promise.all([
      supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      supabase.from('clients').select('email, full_name, company_name, phone, country'),
      supabase
        .from('client_scopes')
        .select(
          'scope_code, client_email, company_name, status, deposit_paid, is_fully_paid, total_cost_inr, total_cost_usd, currency, created_at'
        )
        .order('created_at', { ascending: false }),
    ]);

    if (usersResult.error) {
      console.error('Admin accounts auth lookup error:', usersResult.error);
      return NextResponse.json({ error: 'Could not load signed-up accounts.' }, { status: 500 });
    }
    if (clientsResult.error) {
      console.error('Admin accounts clients lookup error:', clientsResult.error);
      return NextResponse.json({ error: 'Could not load client profiles.' }, { status: 500 });
    }
    if (scopesResult.error) {
      console.error('Admin accounts scopes lookup error:', scopesResult.error);
      return NextResponse.json({ error: 'Could not load client scopes.' }, { status: 500 });
    }

    const accounts = new Map<string, Account>();

    const ensureAccount = (email: string): Account => {
      const key = email.toLowerCase().trim();
      const existing = accounts.get(key);
      if (existing) return existing;
      const account: Account = {
        email: key,
        userId: null,
        signedUpAt: null,
        lastSignInAt: null,
        emailConfirmed: false,
        profile: null,
        scopes: [],
      };
      accounts.set(key, account);
      return account;
    };

    (usersResult.data.users || []).forEach((user) => {
      const email = user.email?.toLowerCase().trim();
      if (!email) return;
      const account = ensureAccount(email);
      account.userId = user.id;
      account.signedUpAt = user.created_at || null;
      account.lastSignInAt = user.last_sign_in_at || null;
      account.emailConfirmed = Boolean(user.email_confirmed_at);
      const metaName = (user.user_metadata?.full_name || user.user_metadata?.name) as string | undefined;
      if (metaName && !account.profile) {
        account.profile = { fullName: metaName, companyName: '', phone: '', country: '' };
      }
    });

    (clientsResult.data || []).forEach((client) => {
      const email = String(client.email || '').toLowerCase().trim();
      if (!email) return;
      const account = ensureAccount(email);
      account.profile = {
        fullName: client.full_name || account.profile?.fullName || '',
        companyName: client.company_name || '',
        phone: client.phone || '',
        country: client.country || '',
      };
    });

    (scopesResult.data || []).forEach((scope) => {
      const email = String(scope.client_email || '').toLowerCase().trim();
      if (!email) return;
      ensureAccount(email).scopes.push({
        scopeCode: scope.scope_code,
        companyName: scope.company_name || '',
        status: scope.status || 'Draft Proposal',
        depositPaid: Boolean(scope.deposit_paid),
        isFullyPaid: Boolean(scope.is_fully_paid),
        totalInr: Number(scope.total_cost_inr) || 0,
        totalUsd: Number(scope.total_cost_usd) || 0,
        currency: scope.currency || 'INR',
        createdAt: scope.created_at || '',
      });
    });

    const list = Array.from(accounts.values()).sort((a, b) =>
      String(b.signedUpAt || b.scopes[0]?.createdAt || '').localeCompare(
        String(a.signedUpAt || a.scopes[0]?.createdAt || '')
      )
    );

    return NextResponse.json({ accounts: list });
  } catch (err) {
    console.error('Admin accounts GET error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
