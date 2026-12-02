import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUserInvitation, expirePendingInvitations } from "@/lib/auth/invitations";

const allowedRoles = ["owner", "administrator", "barber", "reception"] as const;
type StaffRole = (typeof allowedRoles)[number];

async function auditDenied(actorId: string | null, action: string, details: Record<string, unknown>) {
  try {
    await createAdminClient().from("access_audit_logs").insert({
      actor_id: actorId, action, details: { route: "/api/admin/users", ...details },
    });
  } catch (error) {
    console.error("Could not record denied user-management operation", error);
  }
}

export async function GET() {
  let actorId: string | null = null;
  try {
    const { user } = await requireOwnerAal2();
    actorId = user.id;
    const admin = createAdminClient();
    await expirePendingInvitations(admin);
    const [{ data: profiles, error }, { data: authUsers, error: authError }, { data: invitations, error: invitationError }] = await Promise.all([
      admin.from("profiles").select("id,full_name,role,is_active,created_at,last_seen_at").order("created_at", { ascending: false }),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("user_invitations").select("id,email,intended_role,status,expires_at,created_at,invited_by,auth_user_id").order("created_at", { ascending: false }).limit(100),
    ]);
    if (error) throw error;
    if (authError) throw authError;
    if (invitationError) throw invitationError;
    const emails = new Map(authUsers.users.map((u) => [u.id, u.email ?? ""]));
    return NextResponse.json({
      users: (profiles ?? []).map((p) => ({ ...p, email: emails.get(p.id) ?? "" })),
      invitations: invitations ?? [],
    });
  } catch (error) {
    await auditDenied(actorId, "access.denied.user_management_read", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao consultar usuários." }, { status: 403 });
  }
}

export async function POST(request: NextRequest) {
  let actorId: string | null = null;
  try {
    const { user } = await requireOwnerAal2();
    actorId = user.id;
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Dados inválidos.");
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Envie dados JSON válidos." }, { status: 400 });
    }

    const email = String(body.email ?? "").trim().toLowerCase();
    const fullName = String(body.full_name ?? "").trim();
    const role = String(body.role ?? "") as StaffRole;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || fullName.length < 2 || fullName.length > 120 || !allowedRoles.includes(role)) {
      return NextResponse.json({ error: "Informe nome, e-mail e função válidos." }, { status: 400 });
    }

    const redirectTo = new URL("/auth/callback?next=/admin", request.url).toString();
    await createUserInvitation({ email, fullName, role, invitedBy: user.id, redirectTo });
    return NextResponse.json({ ok: true, message: "Convite enviado. A conta será ativada após a confirmação pelo titular." }, { status: 202 });
  } catch (error) {
    await auditDenied(actorId, actorId ? "user.invitation.create_failed" : "access.denied.user_invitation_create", {
      error: error instanceof Error ? error.message : "unknown",
    });
    const message = error instanceof Error ? error.message : "Não foi possível criar o convite.";
    const missingConfig = message.includes("SUPABASE_SERVICE_ROLE_KEY");
    return NextResponse.json({
      error: missingConfig ? "A configuração administrativa do servidor está indisponível." : message,
    }, { status: missingConfig ? 503 : 403 });
  }
}
