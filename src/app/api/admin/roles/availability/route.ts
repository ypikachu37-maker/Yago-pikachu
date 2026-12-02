import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request: NextRequest) {
  let actorId: string | null = null;
  try {
    const { user } = await requireOwnerAal2();
    actorId = user.id;
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    if (input.role !== "administrator" || typeof input.enabled !== "boolean") {
      return NextResponse.json({ error: "Informe a disponibilidade do perfil de administrador." }, { status: 400 });
    }

    const { error } = await createAdminClient().rpc("set_role_availability", {
      p_role: "administrator",
      p_enabled: input.enabled,
      p_actor_id: user.id,
    });
    if (error) throw error;
    return NextResponse.json({ ok: true, enabled: input.enabled });
  } catch (error) {
    try {
      await createAdminClient().from("access_audit_logs").insert({
        actor_id: actorId,
        action: actorId ? "role.availability.update_failed" : "access.denied.role_availability_update",
        details: { route: "/api/admin/roles/availability", error: error instanceof Error ? error.message : "unknown" },
      });
    } catch (auditError) { console.error("Could not record role availability failure", auditError); }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Não foi possível alterar a disponibilidade." }, { status: 403 });
  }
}
