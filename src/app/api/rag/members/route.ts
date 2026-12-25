import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import {
  ProvisioningError,
  removeRetrieverEngineUser,
  rotateRetrieverEngineTenantKey,
} from '@/lib/retrieverProvision';
import { persistTenantApiKey } from '@/lib/ragTenantKeys';

export async function GET(req: Request) {
  try {
    const callerEmail = await getVerifiedSessionEmail(req);
    if (!callerEmail) {
      return NextResponse.json({ error: 'Unauthorized: Session authentication required.' }, { status: 401 });
    }

    if (!supabase) {
      return NextResponse.json({ members: [] });
    }

    const { searchParams } = new URL(req.url);
    const requestedTenantId = searchParams.get('tenantId');

    // First check caller's membership in the target tenant
    let tenantId = requestedTenantId;

    if (tenantId) {
      // Confirm caller belongs to requestedTenantId
      const { data: callerMembership } = await supabase
        .from('rag_tenant_members')
        .select('tenant_id')
        .eq('email', callerEmail)
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (!callerMembership) {
        return NextResponse.json({ error: 'Forbidden: Access denied to requested tenant workspace.' }, { status: 403 });
      }
    } else {
      const { data: memberRecord } = await supabase
        .from('rag_tenant_members')
        .select('tenant_id')
        .eq('email', callerEmail)
        .maybeSingle();

      if (memberRecord) {
        tenantId = memberRecord.tenant_id;
      }
    }

    if (!tenantId) {
      return NextResponse.json({ members: [] });
    }

    const { data: members, error } = await supabase
      .from('rag_tenant_members')
      .select('id, tenant_id, user_id, email, role, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Failed to fetch team members from Supabase:', error.message);
      return NextResponse.json({ error: 'Failed to retrieve team members.' }, { status: 500 });
    }

    return NextResponse.json({ members: members || [] });
  } catch (err: unknown) {
    console.error('RAG Members GET API error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const callerEmail = await getVerifiedSessionEmail(req);
    if (!callerEmail) {
      return NextResponse.json({ error: 'Unauthorized: Session authentication required.' }, { status: 401 });
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Database instance not initialized.' }, { status: 500 });
    }

    const payload = await req.json().catch(() => ({}));
    const memberId = payload.memberId as string;
    const email = payload.email as string;

    if (!memberId && !email) {
      return NextResponse.json({ error: 'memberId or email is required.' }, { status: 400 });
    }

    // Look up target member first to identify target tenant
    let targetQuery = supabase.from('rag_tenant_members').select('id, tenant_id, role, email');
    if (memberId) {
      targetQuery = targetQuery.eq('id', memberId);
    } else {
      targetQuery = targetQuery.eq('email', email);
    }
    const { data: targetMember, error: findError } = await targetQuery.maybeSingle();

    if (findError || !targetMember) {
      return NextResponse.json({ error: 'Team member not found.' }, { status: 404 });
    }

    // Verify caller is an owner or admin of targetMember.tenant_id
    const { data: callerRoleRecord } = await supabase
      .from('rag_tenant_members')
      .select('role')
      .eq('email', callerEmail)
      .eq('tenant_id', targetMember.tenant_id)
      .maybeSingle();

    if (!callerRoleRecord || !['owner', 'admin'].includes(callerRoleRecord.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Only tenant owners or admins can remove team members.' },
        { status: 403 }
      );
    }

    // An admin must not be able to remove an owner, and an owner can never
    // remove the final owner of a workspace. Without this guard a valid admin
    // session could permanently orphan a tenant.
    if (targetMember.role === 'owner') {
      if (callerRoleRecord.role !== 'owner') {
        return NextResponse.json(
          { error: 'Forbidden: Only an owner can remove another owner.' },
          { status: 403 }
        );
      }

      const { data: owners, error: ownersError } = await supabase
        .from('rag_tenant_members')
        .select('id')
        .eq('tenant_id', targetMember.tenant_id)
        .eq('role', 'owner');

      if (ownersError) {
        console.error('Failed to verify tenant owners:', ownersError.message);
        return NextResponse.json({ error: 'Failed to verify tenant ownership.' }, { status: 500 });
      }
      if ((owners || []).length <= 1) {
        return NextResponse.json(
          { error: 'A workspace must retain at least one owner.' },
          { status: 409 }
        );
      }
    }

    // H13: sync the removal to the Retriever engine and rotate the shared
    // workspace key so a removed teammate's copied API key stops working.
    try {
      await removeRetrieverEngineUser({
        tenantId: targetMember.tenant_id,
        email: targetMember.email,
      });
      const rotation = await rotateRetrieverEngineTenantKey(targetMember.tenant_id);
      if (rotation.rotated && rotation.apiKey) {
        const persisted = await persistTenantApiKey({
          tenantId: targetMember.tenant_id,
          apiKey: rotation.apiKey,
        });
        if (!persisted) {
          return NextResponse.json(
            { error: 'Could not persist rotated Retriever workspace key.' },
            { status: 500 }
          );
        }
      }
    } catch (revokeErr) {
      if (revokeErr instanceof ProvisioningError) {
        console.warn('RAG member removal engine revocation failed:', revokeErr.message);
        return NextResponse.json(
          { error: 'Could not revoke Retriever engine access for this member. Please retry.' },
          { status: 503 }
        );
      }
      throw revokeErr;
    }

    const { error: deleteError } = await supabase
      .from('rag_tenant_members')
      .delete()
      .eq('id', targetMember.id);

    if (deleteError) {
      console.error('Failed to remove team member from Supabase:', deleteError.message);
      return NextResponse.json({ error: 'Failed to remove team member.' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error('RAG Members DELETE API error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
