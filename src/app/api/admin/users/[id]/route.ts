import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

type Context = { params: Promise<{ id: string }> };
const roles = ["administrator", "barber", "reception"] as const;

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const { user: actor } = await requireOwnerAal2();
    const { id } = await context.params;
    if (id === actor.id) return NextResponse.json({ error: "Não é permitido alterar a própria conta por esta tela." }, { status: 409 });
    const body: unknown = await request.json();
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    const input = body as Record<string, unknown>;
    const admin = createAdminClient();
    const { data: target, error: targetError } = await admin.from("profiles")
      .select("id,full_name,role,is_active").eq("id", id).single();
    if (targetError) throw targetError;
    if (!target || target.role === "customer") {
      return NextResponse.json({ error: "Esta conta não pode ser alterada por esta operação." }, { status: 409 });
    }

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
      if (!available.enabled) return NextResponse.json({ error: "Esta função está desabilitada." }, { status: 409 });
      changes.role = role;
    }
    if (Object.hasOwn(input, "is_active") && typeof input.is_active !== "boolean") {
      return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    }
    if (!Object.keys(changes).length && !Object.hasOwn(input, "is_active")) {
      return NextResponse.json({ error: "Nenhuma alteração informada." }, { status: 400 });
    }

    if (Object.hasOwn(input, "is_active")) {
      const active = input.is_active as boolean;
      if (active !== target.is_active) {
        const { error: authError } = await admin.auth.admin.updateUserById(id, {
          ban_duration: active ? "none" : "876000h",
        });
        if (authError) throw authError;
        changes.is_active = active;
        changes.deactivated_at = active ? null : new Date().toISOString();
      }
    }
    if (Object.keys(changes).length) {
      const { error } = await admin.from("profiles").update(changes).eq("id", id);
      if (error) throw error;
    }
    if (target.role !== "owner" && (typeof changes.full_name === "string" || typeof changes.role === "string" || Object.hasOwn(changes, "is_active"))) {
      const name = String(changes.full_name ?? target.full_name);
      const role = String(changes.role ?? target.role);
      if (role === "barber") {
        const { error } = await admin.from("barbers").upsert({ id, display_name: name, active: target.is_active && changes.is_active !== false });
        if (error) throw error;
      } else if (target.role === "barber") {
        const { error } = await admin.from("barbers").update({ active: false }).eq("id", id);
        if (error) throw error;
      }
    }
    const { error: auditError } = await admin.from("access_audit_logs").insert({
      actor_id: actor.id, target_user_id: id, action: target.role === "owner" ? "owner.status.updated" : "user.profile.updated",
      details: { before: { full_name: target.full_name, role: target.role, is_active: target.is_active }, changes },
    });
    if (auditError) throw auditError;
    return NextResponse.json({ ok: true, message: "Cadastro atualizado." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao atualizar usuário." }, { status: 403 });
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
