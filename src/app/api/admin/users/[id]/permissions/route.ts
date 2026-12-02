import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  let actorId: string | null = null;
  try {
    const { user } = await requireOwnerAal2();
    actorId = user.id;
    const { id } = await context.params;
    const admin = createAdminClient();
    const [{ data: target, error: targetError }, { data: catalog, error: catalogError }, { data: overrides, error: overridesError }] = await Promise.all([
      admin.from("profiles").select("id,role,is_active").eq("id", id).single(),
      admin.from("permission_catalog").select("permission_key,label,description,area").order("area").order("label"),
      admin.from("user_permissions").select("permission_key,enabled").eq("user_id", id).is("suspended_at", null),
    ]);
    if (targetError) throw targetError;
    if (catalogError) throw catalogError;
    if (overridesError) throw overridesError;
    if (!target || target.role === "owner" || target.role === "customer") {
      return NextResponse.json({ error: "Permissões individuais não se aplicam a esta conta." }, { status: 409 });
    }
    return NextResponse.json({ user: target, catalog: catalog ?? [], overrides: overrides ?? [] });
  } catch (error) {
    try {
      await createAdminClient().from("access_audit_logs").insert({
        actor_id: actorId, action: "access.denied.permissions_read",
        details: { route: "/api/admin/users/[id]/permissions", error: error instanceof Error ? error.message : "unknown" },
      });
    } catch (auditError) { console.error("Could not record permissions read denial", auditError); }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao consultar permissões." }, { status: 403 });
  }
}

export async function PATCH(request: NextRequest, context: Context) {
  let actorId: string | null = null;
  let targetId: string | null = null;
  try {
    const { user } = await requireOwnerAal2();
    actorId = user.id;
    const { id } = await context.params;
    targetId = id;
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !("permissions" in body) ||
        !body.permissions || typeof body.permissions !== "object" || Array.isArray(body.permissions)) {
      return NextResponse.json({ error: "Envie um objeto de permissões." }, { status: 400 });
    }

    const permissions = body.permissions as Record<string, unknown>;
    const entries = Object.entries(permissions);
    if (entries.length > 100 ||
        entries.some(([key, value]) => !/^[a-z][a-z0-9._-]{2,100}$/.test(key) ||
          (value !== null && typeof value !== "boolean"))) {
      return NextResponse.json({ error: "Há permissões ou valores inválidos." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { error } = await admin.rpc("set_user_permissions", {
      p_user_id: id,
      p_actor_id: user.id,
      p_permissions: permissions as Json,
    });
    if (error) throw error;
    return NextResponse.json({ ok: true, message: "Permissões atualizadas." });
  } catch (error) {
    try {
      await createAdminClient().from("access_audit_logs").insert({
        actor_id: actorId, target_user_id: targetId,
        action: actorId ? "user.permissions.update_failed" : "access.denied.permissions_update",
        details: { route: "/api/admin/users/[id]/permissions", error: error instanceof Error ? error.message : "unknown" },
      });
    } catch (auditError) { console.error("Could not record permissions update failure", auditError); }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao atualizar permissões." }, { status: 403 });
  }
}
