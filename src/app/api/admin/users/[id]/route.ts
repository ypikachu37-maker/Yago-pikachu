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
    const { id } = await context.params;
    targetId = id;
    if (id === actor.id) return NextResponse.json({ error: "Não é permitido alterar a própria conta por esta tela." }, { status: 409 });

    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    admin = createAdminClient();

    const { data: profile, error: targetError } = await admin.from("profiles")
      .select("id,full_name,role,is_active,deactivated_at").eq("id", id).single();
    if (targetError) throw targetError;
    if (!profile || profile.role === "customer") {
      return NextResponse.json({ error: "Esta conta não pode ser alterada por esta operação." }, { status: 409 });
    }
    target = profile as TargetProfile;

    if (target.role === "owner" && (Object.keys(input).some((key) => key !== "is_active") || typeof input.is_active !== "boolean")) {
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
      const { data: available, error } = await admin.from("role_availability").select("enabled").eq("role", role).single();
      if (error) throw error;
      if (!available?.enabled) return NextResponse.json({ error: "Esta função está desabilitada." }, { status: 409 });
      changes.role = role;
    }
    if (Object.hasOwn(input, "is_active") && typeof input.is_active !== "boolean") {
      return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    }

    const nextActive = typeof input.is_active === "boolean" ? input.is_active : target.is_active;
    if (nextActive !== target.is_active) {
      if (target.role === "owner" && !nextActive) {
        const { count, error } = await admin.from("profiles").select("id", { count: "exact", head: true })
          .eq("role", "owner").eq("is_active", true);
        if (error) throw error;
        if ((count ?? 0) <= 1) return NextResponse.json({ error: "O último proprietário ativo não pode ser bloqueado." }, { status: 409 });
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
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao atualizar usuário." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  let admin: ReturnType<typeof createAdminClient> | undefined;
  let barberSnapshot: Record<string, unknown> | null = null;
  let barberWasRemoved = false;
  let actorId: string | undefined;
  let targetId: string | undefined;
  try {
    const { user: actor } = await requireOwnerAal2();
    actorId = actor.id;
    const { id } = await context.params;
    targetId = id;
    if (id === actor.id) return NextResponse.json({ error: "Você não pode excluir sua própria conta." }, { status: 409 });

    const body: unknown = await request.json();
    if (!body || typeof body !== "object" ||
        (body as Record<string, unknown>).confirmation !== "EXCLUIR PERMANENTEMENTE" ||
        typeof (body as Record<string, unknown>).email !== "string") {
      return NextResponse.json({ error: "Confirmação inválida. Digite a frase exigida e o e-mail da conta." }, { status: 400 });
    }

    admin = createAdminClient();
    const { data: target, error: targetError } = await admin.from("profiles")
      .select("id,full_name,role,is_active").eq("id", id).single();
    if (targetError) throw targetError;
    if (!target || target.role === "owner") {
      return NextResponse.json({ error: "Contas de proprietário não podem ser excluídas permanentemente." }, { status: 409 });
    }

    const { data: authResult, error: authLookupError } = await admin.auth.admin.getUserById(id);
    if (authLookupError) throw authLookupError;
    const targetEmail = authResult.user?.email?.toLowerCase() ?? "";
    if (!targetEmail || targetEmail !== String((body as Record<string, unknown>).email).trim().toLowerCase()) {
      return NextResponse.json({ error: "O e-mail informado não corresponde à conta selecionada." }, { status: 409 });
    }

    const [appointments, queue, reviews] = await Promise.all([
      admin.from("appointments").select("id", { count: "exact", head: true })
        .or(`customer_id.eq.${id},barber_id.eq.${id}`),
      admin.from("queue_entries").select("id", { count: "exact", head: true })
        .or(`customer_id.eq.${id},barber_id.eq.${id}`),
      admin.from("reviews").select("id", { count: "exact", head: true }).eq("customer_id", id),
    ]);
    if (appointments.error) throw appointments.error;
    if (queue.error) throw queue.error;
    if (reviews.error) throw reviews.error;
    if ((appointments.count ?? 0) > 0 || (queue.count ?? 0) > 0 || (reviews.count ?? 0) > 0) {
      return NextResponse.json({
        error: "Esta conta possui histórico operacional. Para preservar agendamentos, fila e avaliações, bloqueie a conta em vez de excluí-la.",
        references: { appointments: appointments.count ?? 0, queue: queue.count ?? 0, reviews: reviews.count ?? 0 },
      }, { status: 409 });
    }

    if (target.role === "barber") {
      const { data: barber, error: barberReadError } = await admin.from("barbers").select("*").eq("id", id).maybeSingle();
      if (barberReadError) throw barberReadError;
      barberSnapshot = barber as Record<string, unknown> | null;
      if (barberSnapshot) {
        const { error } = await admin.from("barbers").delete().eq("id", id);
        if (error) throw error;
        barberWasRemoved = true;
      }
    }

    const { error: auditError } = await admin.from("access_audit_logs").insert({
      actor_id: actor.id,
      target_user_id: id,
      action: "user.deletion.authorized",
      details: { email: targetEmail, full_name: target.full_name, role: target.role, was_active: target.is_active },
    });
    if (auditError) throw auditError;

    const { error: deleteError } = await admin.auth.admin.deleteUser(id);
    if (deleteError) throw deleteError;

    return NextResponse.json({ ok: true, message: "Conta excluída permanentemente. Registros operacionais não foram apagados." });
  } catch (error) {
    if (admin && barberWasRemoved && barberSnapshot) {
      const { error: restoreError } = await admin.from("barbers").upsert(barberSnapshot);
      if (restoreError) console.error("CRITICAL: failed to restore barber record after deletion error", { targetId, message: restoreError.message });
    }
    if (admin && actorId && targetId) {
      await admin.from("access_audit_logs").insert({
        actor_id: actorId,
        target_user_id: targetId,
        action: "user.deletion.failed",
        details: { error: error instanceof Error ? error.message : "unknown" },
      });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao excluir conta." }, { status: 500 });
  }
}
