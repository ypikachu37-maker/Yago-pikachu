import { NextResponse } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { removeUnacceptedInvitationIdentity } from "@/lib/auth/invitations";

type Context = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, context: Context) {
  let actorId: string | null = null;
  let invitationId: string | null = null;
  try {
    const { user } = await requireOwnerAal2();
    actorId = user.id;
    const { id } = await context.params;
    invitationId = id;
    const admin = createAdminClient();
    const { data: authUserId, error } = await admin.rpc("revoke_pending_user_invitation", {
      p_invitation_id: id,
      p_actor_id: user.id,
    });
    if (error) throw error;

    if (authUserId) {
      const removed = await removeUnacceptedInvitationIdentity(admin, authUserId);
      if (!removed) {
        return NextResponse.json({
          ok: true,
          warning: "Convite cancelado. A identidade não aceita foi bloqueada, mas não pôde ser removida automaticamente.",
        }, { status: 202 });
      }
    }
    return NextResponse.json({ ok: true, message: "Convite cancelado; a identidade não aceita foi removida." });
  } catch (error) {
    try {
      await createAdminClient().from("access_audit_logs").insert({
        actor_id: actorId, action: actorId ? "user.invitation.revocation_failed" : "access.denied.invitation_revocation",
        details: { invitation_id: invitationId, error: error instanceof Error ? error.message : "unknown" },
      });
    } catch (auditError) { console.error("Could not record invitation revocation failure", auditError); }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Não foi possível cancelar o convite." }, { status: 403 });
  }
}
