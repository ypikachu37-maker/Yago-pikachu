import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

type Context = { params: Promise<{ id: string }> };
const roles = ["administrator", "barber", "reception"] as const;
type TargetProfile = { id: string; full_name: string; role: string; is_active: boolean; deactivated_at: string | null };

export async function PATCH(request: NextRequest, context: Context) {
  let admin: ReturnType<typeof createAdminClient> | undefined;
  let actorId: string | undefined;
  let targetId: string | undefined;
  let target: TargetProfile | null = null;
  let barberSnapshot: Record<string, unknown> | null = null;
  let profileChanged = false;
  let barberChanged = false;
  let authChanged = false;

  try {
    const { user: actor } = await requireOwnerAal2();
    actorId = actor.id;
    admin = createAdminClient();
    const { id } = await context.params;
    targetId = id;
    if (id === actor.id) {
      await admin.from("access_audit_logs").insert({
        actor_id: actor.id, target_user_id: id, action: "access.denied.self_account_edit",
        details: { route: "/api/admin/users/[id]" },
      });
      return NextResponse.json({ error: "Não é permitido alterar a própria conta por esta tela." }, { status: 409 });
    }

    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    const { data: profile, error: targetError } = await admin.from("profiles")
      .select("id,full_name,role,is_active,deactivated_at").eq("id", id).single();
    if (targetError) throw targetError;
    if (!profile || profile.role === "customer") {
      await admin.from("access_audit_logs").insert({
        actor_id: actor.id, target_user_id: id, action: "access.denied.user_profile_edit",
        details: { reason: "target account is not manageable by this operation" },
      });
      return NextResponse.json({ error: "Esta conta não pode ser alterada por esta operação." }, { status: 409 });
    }
    target = profile as TargetProfile;

    if (target.role === "owner" && (Object.keys(input).some((key) => key !== "is_active") || typeof input.is_active !== "boolean")) {
      await admin.from("access_audit_logs").insert({
        actor_id: actor.id, target_user_id: id, action: "access.denied.owner_profile_change",
        details: { attempted_fields: Object.keys(input) },
      });
      return NextResponse.json({ error: "A conta de proprietário só permite alteração de status por outro proprietário com MFA." }, { status: 409 });
    }

    const changes: Record<string, unknown> = {};
    if (Object.hasOwn(input, "full_name")) {
      const name = String(input.full_name ?? "").trim();
      if (name.length < 2 || name.length > 120) return NextResponse.json({ error: "Nome deve ter entre 2 e 120 caracteres." }, { status: 400 });
      changes.full_name = name;
    }
    if (Object.hasOwn(input, "role")) {
      const role = input.role;
      if (typeof role !== "string" || !roles.includes(role as typeof roles[number])) {
        return NextResponse.json({ error: "Função inválida. Proprietários não podem ser promovidos por esta operação." }, { status: 400 });
      }
      if (role !== target.role) {
        const { data: available, error } = await admin.from("role_availability").select("enabled").eq("role", role).single();
        if (error) throw error;
        if (!available?.enabled) {
          await admin.from("access_audit_logs").insert({
            actor_id: actor.id, target_user_id: id, action: "access.denied.disabled_role_assignment",
            details: { attempted_role: role },
          });
          return NextResponse.json({ error: "Esta função está desabilitada." }, { status: 409 });
        }
      }
      changes.role = role;
    }
    if (Object.hasOwn(input, "is_active") && typeof input.is_active !== "boolean") {
      return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    }

    const nextActive = typeof input.is_active === "boolean" ? input.is_active : target.is_active;
    if (target.role === "administrator" && nextActive && !target.is_active) {
      const { data: availability, error: availabilityError } = await admin.from("role_availability")
        .select("enabled").eq("role", "administrator").single();
      if (availabilityError) throw availabilityError;
      if (!availability?.enabled) {
        await admin.from("access_audit_logs").insert({
          actor_id: actor.id, target_user_id: id, action: "access.denied.disabled_administrator_activation",
          details: { role: target.role },
        });
        return NextResponse.json({ error: "O proprietário precisa habilitar a função de administrador antes da ativação." }, { status: 409 });
      }
    }
    if (nextActive !== target.is_active) {
      if (target.role === "owner" && !nextActive) {
        const { count, error } = await admin.from("profiles").select("id", { count: "exact", head: true })
          .eq("role", "owner").eq("is_active", true);
        if (error) throw error;
        if ((count ?? 0) <= 1) {
          await admin.from("access_audit_logs").insert({
            actor_id: actor.id, target_user_id: id, action: "access.denied.last_owner_deactivation",
            details: { active_owner_count: count ?? 0 },
          });
          return NextResponse.json({ error: "O último proprietário ativo não pode ser bloqueado." }, { status: 409 });
        }
      }
      changes.is_active = nextActive;
      changes.deactivated_at = nextActive ? null : new Date().toISOString();
    }

    if (!Object.keys(changes).length) {
      return NextResponse.json({ error: "Nenhuma alteração foi informada." }, { status: 400 });
    }

    const nextRole = String(changes.role ?? target.role);
    const nextName = String(changes.full_name ?? target.full_name);
    const { data: oldBarber, error: barberReadError } = await admin.from("barbers").select("*").eq("id", id).maybeSingle();
    if (barberReadError) throw barberReadError;
    barberSnapshot = oldBarber as Record<string, unknown> | null;

    const { error: profileUpdateError } = await admin.from("profiles").update(changes).eq("id", id);
    if (profileUpdateError) throw profileUpdateError;
    profileChanged = true;

    if (nextRole === "barber") {
      const { error } = await admin.from("barbers").upsert({
        ...(barberSnapshot ?? {}),
        id,
        display_name: nextName,
        active: nextActive,
        can_call_customers: Boolean(barberSnapshot?.can_call_customers ?? false),
        commission_percent: Number(barberSnapshot?.commission_percent ?? 0),
      });
      if (error) throw error;
      barberChanged = true;
    } else if (target.role === "barber") {
      const { error } = await admin.from("barbers").update({ active: false }).eq("id", id);
      if (error) throw error;
      barberChanged = true;
    }

    if (nextActive !== target.is_active) {
      const { error } = await admin.auth.admin.updateUserById(id, {
        ban_duration: nextActive ? "none" : "876000h",
      });
      if (error) throw error;
      authChanged = true;
    }

    const { error: auditError } = await admin.from("access_audit_logs").insert({
      actor_id: actor.id,
      target_user_id: id,
      action: target.role === "owner" ? "owner.status.updated" : "user.profile.updated",
      details: {
        before: { full_name: target.full_name, role: target.role, is_active: target.is_active },
        changes,
      },
    });
    if (auditError) throw auditError;

    return NextResponse.json({ ok: true, message: "Cadastro atualizado." });
  } catch (error) {
    if (admin && targetId && target) {
      if (authChanged) {
        const { error: rollbackAuthError } = await admin.auth.admin.updateUserById(targetId, {
          ban_duration: target.is_active ? "none" : "876000h",
        });
        if (rollbackAuthError) console.error("CRITICAL: account status auth rollback failed", rollbackAuthError.message);
      }
      if (profileChanged) {
        const { error: rollbackProfileError } = await admin.from("profiles").update({
          full_name: target.full_name,
          role: target.role,
          is_active: target.is_active,
          deactivated_at: target.deactivated_at,
        }).eq("id", targetId);
        if (rollbackProfileError) console.error("CRITICAL: profile rollback failed", rollbackProfileError.message);
      }
      if (barberChanged) {
        const rollback = barberSnapshot
          ? await admin.from("barbers").upsert(barberSnapshot)
          : await admin.from("barbers").delete().eq("id", targetId);
        if (rollback.error) console.error("CRITICAL: barber record rollback failed", rollback.error.message);
      }
      if (actorId) {
        await admin.from("access_audit_logs").insert({
          actor_id: actorId,
          target_user_id: targetId,
          action: "user.profile.update_failed",
          details: { error: error instanceof Error ? error.message : "unknown" },
        });
      }
    }
    if (!actorId || !targetId) {
      try {
        await createAdminClient().from("access_audit_logs").insert({
          actor_id: actorId, target_user_id: targetId,
          action: "access.denied.user_profile_update",
          details: { route: "/api/admin/users/[id]", error: error instanceof Error ? error.message : "unknown" },
        });
      } catch (auditError) { console.error("Could not record denied profile update", auditError); }
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao atualizar usuário." }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: Context) {
  let actorId: string | null = null;
  try {
    const { user } = await requireOwnerAal2();
    actorId = user.id;
    const { id } = await context.params;
    await createAdminClient().from("access_audit_logs").insert({
      actor_id: actorId, target_user_id: id,
      action: "user.deletion.blocked_by_phase1_policy",
      details: { reason: "Existing accounts are preserved; use account deactivation instead." },
    });
    return NextResponse.json({
      error: "A exclusão de usuários está desabilitada nesta fase para preservar todas as contas. Utilize o bloqueio de acesso.",
    }, { status: 409 });
  } catch (error) {
    try {
      await createAdminClient().from("access_audit_logs").insert({
        actor_id: actorId, action: "access.denied.user_deletion",
        details: { route: "/api/admin/users/[id]", error: error instanceof Error ? error.message : "unknown" },
      });
    } catch (auditError) { console.error("Could not record user deletion denial", auditError); }
    return NextResponse.json({ error: "Operação não autorizada." }, { status: 403 });
  }
}
