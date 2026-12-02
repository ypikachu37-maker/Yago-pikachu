import { NextResponse } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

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
      const { data: profile, error: profileError } = await admin.from("profiles").select("role").eq("id", authUserId).maybeSingle();
      if (profileError) throw profileError;
      if (profile?.role === "owner") {
        const { error: demotionError } = await admin.from("profiles").update({
          role: "customer", is_active: false, deactivated_at: new Date().toISOString(),
        }).eq("id", authUserId);
        if (demotionError) throw demotionError;
      }
      const { error: barberError } = await admin.from("barbers").delete().eq("id", authUserId);
      if (barberError) throw barberError;
      const { error: deleteError } = await admin.auth.admin.deleteUser(authUserId);
      if (deleteError) {
        await admin.auth.admin.updateUserById(authUserId, { ban_duration: "876000h" });
        await admin.from("access_audit_logs").insert({
          actor_id: user.id,
          target_user_id: authUserId,
          action: "user.invitation.revocation_cleanup_failed",
          details: { invitation_id: id, error: deleteError.message },
        });
        return NextResponse.json({
          ok: true,
          warning: "Convite cancelado e conta bloqueada, mas a identidade Auth não pôde ser removida.",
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
