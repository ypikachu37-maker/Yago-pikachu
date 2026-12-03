import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  try {
    await requireOwnerAal2();
    const { id } = await context.params;
    const admin = createAdminClient();
    const [{ data: target, error: targetError }, { data: catalog, error: catalogError }, { data: overrides, error: overridesError }] = await Promise.all([
      admin.from("profiles").select("id,role,is_active").eq("id", id).single(),
      admin.from("permission_catalog").select("permission_key,label,description,area").order("area").order("label"),
      admin.from("user_permissions").select("permission_key,enabled").eq("user_id", id),
    ]);
    if (targetError) throw targetError;
    if (catalogError) throw catalogError;
    if (overridesError) throw overridesError;
    if (!target || target.role === "owner") return NextResponse.json({ error: "Permissões individuais não se aplicam a proprietários." }, { status: 409 });
    return NextResponse.json({ user: target, catalog: catalog ?? [], overrides: overrides ?? [] });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao consultar permissões." }, { status: 403 });
  }
}

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const { user } = await requireOwnerAal2();
    const { id } = await context.params;
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !("permissions" in body) || !body.permissions || typeof body.permissions !== "object" || Array.isArray(body.permissions)) {
      return NextResponse.json({ error: "Envie um objeto de permissões." }, { status: 400 });
    }
    const entries = Object.entries(body.permissions as Record<string, unknown>);
    if (entries.length < 1 || entries.length > 100 || entries.some(([key, value]) => !/^[a-z][a-z0-9._-]{2,100}$/.test(key) || (value !== null && typeof value !== "boolean"))) {
      return NextResponse.json({ error: "Há permissões ou valores inválidos." }, { status: 400 });
    }
    const admin = createAdminClient();
    const { data: target, error: targetError } = await admin.from("profiles").select("id,role,is_active").eq("id", id).single();
    if (targetError) throw targetError;
    if (!target || target.role === "owner" || !target.is_active) return NextResponse.json({ error: "A conta não permite edição individual de permissões." }, { status: 409 });

    const keys = entries.map(([key]) => key);
    const { data: known, error: knownError } = await admin.from("permission_catalog").select("permission_key").in("permission_key", keys);
    if (knownError) throw knownError;
    const knownKeys = new Set((known ?? []).map((item) => item.permission_key));
    if (keys.some((key) => !knownKeys.has(key))) return NextResponse.json({ error: "Uma ou mais permissões não existem no catálogo." }, { status: 400 });

    const removals = entries.filter(([, value]) => value === null).map(([key]) => key);
    const changes = entries.filter(([, value]) => typeof value === "boolean").map(([permission_key, value]) => ({
      user_id: id, permission_key, enabled: value as boolean, updated_by: user.id, updated_at: new Date().toISOString(),
    }));
    if (removals.length) {
      const { error } = await admin.from("user_permissions").delete().eq("user_id", id).in("permission_key", removals);
      if (error) throw error;
    }
    if (changes.length) {
      const { error } = await admin.from("user_permissions").upsert(changes, { onConflict: "user_id,permission_key" });
      if (error) throw error;
    }
    const { error: auditError } = await admin.from("access_audit_logs").insert({
      actor_id: user.id, target_user_id: id, action: "user.permissions.updated",
      details: { changes: entries.map(([permission_key, enabled]) => ({ permission_key, enabled })) },
    });
    if (auditError) throw auditError;
    return NextResponse.json({ ok: true, message: "Permissões atualizadas." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao atualizar permissões." }, { status: 403 });
  }
}
