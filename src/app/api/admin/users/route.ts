import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";

const allowedRoles = ["owner", "administrator", "barber", "reception"] as const;
type StaffRole = (typeof allowedRoles)[number];

export async function GET() {
  try {
    await requireOwnerAal2();
    const admin = createAdminClient();
    const [{ data: profiles, error }, { data: authUsers, error: authError }] = await Promise.all([
      admin.from("profiles").select("id,full_name,role,is_active,created_at,last_seen_at").order("created_at", { ascending: false }),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);
    if (error) throw error;
    if (authError) throw authError;
    const emails = new Map(authUsers.users.map((u) => [u.id, u.email ?? ""]));
    return NextResponse.json({ users: (profiles ?? []).map((p) => ({ ...p, email: emails.get(p.id) ?? "" })) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao consultar usuários." }, { status: 403 });
  }
}

export async function POST(request: NextRequest) {
  let admin: ReturnType<typeof createAdminClient> | undefined;
  let createdAuthUserId: string | undefined;
  try {
    const { user } = await requireOwnerAal2();
    const body = await request.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const fullName = String(body.full_name ?? "").trim();
    const role = String(body.role ?? "") as StaffRole;
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || fullName.length < 2 || fullName.length > 120 || !allowedRoles.includes(role)) {
      return NextResponse.json({ error: "Informe nome, e-mail e função válidos." }, { status: 400 });
    }

    admin = createAdminClient();
    const { data: availability, error: availabilityError } = await admin
      .from("role_availability").select("enabled").eq("role", role).single();
    if (availabilityError) throw availabilityError;
    if (!availability.enabled) {
      return NextResponse.json({ error: "Esta função está desabilitada pelo proprietário." }, { status: 403 });
    }

    if (role === "owner") {
      const [{ count: activeOwners, error: activeError }, { count: pendingOwners, error: pendingError }] = await Promise.all([
        admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "owner").eq("is_active", true),
        admin.from("user_invitations").select("id", { count: "exact", head: true }).eq("intended_role", "owner").eq("status", "pending").gt("expires_at", new Date().toISOString()),
      ]);
      if (activeError) throw activeError;
      if (pendingError) throw pendingError;
      if ((activeOwners ?? 0) + (pendingOwners ?? 0) >= 2) {
        return NextResponse.json({ error: "O limite de dois proprietários, incluindo convites pendentes, foi atingido." }, { status: 409 });
      }
    }

    const origin = new URL(request.url).origin;
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: origin + "/auth/callback?next=/admin",
      data: { full_name: fullName },
    });
    if (error) throw error;
    if (!data.user) throw new Error("O provedor não retornou o usuário convidado.");
    createdAuthUserId = data.user.id;

    const { data: profile, error: profileError } = await admin.from("profiles").update({
      full_name: fullName, role, is_active: false, deactivated_at: null,
    }).eq("id", data.user.id).select("id").maybeSingle();
    if (profileError) throw profileError;
    if (!profile) throw new Error("O perfil não foi criado pelo gatilho de autenticação; convite revertido.");

    if (role === "barber") {
      const { error: barberError } = await admin.from("barbers").upsert({
        id: data.user.id, display_name: fullName, active: false,
        can_call_customers: false, commission_percent: 0,
      });
      if (barberError) throw barberError;
    }

    const { error: inviteError } = await admin.from("user_invitations").insert({
      email, intended_role: role, invited_by: user.id, auth_user_id: data.user.id, status: "pending",
    });
    if (inviteError) throw inviteError;

    const { error: auditError } = await admin.from("access_audit_logs").insert({
      actor_id: user.id, target_user_id: data.user.id, action: "user.invited",
      details: { email, role },
    });
    if (auditError) throw auditError;

    return NextResponse.json({ ok: true, message: "Convite enviado. A conta será ativada após a confirmação pelo titular." }, { status: 202 });
  } catch (error) {
    // Auth and Postgres cannot share one transaction. If any DB step fails after
    // Auth invitation, remove every dependent row and delete the Auth identity.
    if (admin && createdAuthUserId) {
      await admin.from("user_invitations").delete().eq("auth_user_id", createdAuthUserId);
      await admin.from("barbers").delete().eq("id", createdAuthUserId);
      await admin.from("profiles").delete().eq("id", createdAuthUserId);
      const { error: rollbackError } = await admin.auth.admin.deleteUser(createdAuthUserId);
      if (rollbackError) {
        console.error("CRITICAL: invitation rollback could not delete Auth user", {
          userId: createdAuthUserId,
          rollbackError: rollbackError.message,
        });
      }
    }
    const message = error instanceof Error ? error.message : "Não foi possível criar o convite.";
    const missingConfig = message.includes("SUPABASE_SERVICE_ROLE_KEY");
    return NextResponse.json({
      error: missingConfig ? "Configure SUPABASE_SERVICE_ROLE_KEY no ambiente de servidor da Vercel." : message,
      rollback: createdAuthUserId ? "A operação foi revertida; se a remoção da identidade Auth falhar, o erro foi registrado no log do servidor." : "Nenhuma identidade foi criada.",
    }, { status: missingConfig ? 503 : 500 });
  }
}
