import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerAal2 } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createStaffInvitation,
  InvitationAlreadyPendingError,
} from "@/lib/auth/invitation-service.mjs";

const allowedRoles = ["owner", "administrator", "barber", "reception"] as const;
type StaffRole = (typeof allowedRoles)[number];
const validEmail=(email:string)=>{
  const parts=email.split("@");
  return parts.length===2&&parts[0].length>0&&parts[1].includes(".")&&![...email].some(c=>c.charCodeAt(0)<=32);
};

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
  try {
    const { user } = await requireOwnerAal2();
    const body = await request.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const fullName = String(body.full_name ?? "").trim();
    const role = String(body.role ?? "") as StaffRole;
    if (!validEmail(email) || fullName.length < 2 || fullName.length > 120 || !allowedRoles.includes(role)) {
      return NextResponse.json({ error: "Informe nome, e-mail e função válidos." }, { status: 400 });
    }

    const admin = createAdminClient();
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
    await createStaffInvitation({
      admin, email, fullName, role, invitedBy: user.id,
      redirectTo: origin + "/auth/callback?next=/admin",
    });

    return NextResponse.json({ ok: true, message: "Convite enviado. A conta será ativada após a confirmação pelo titular." }, { status: 202 });
  } catch (error) {
    if (error instanceof InvitationAlreadyPendingError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    const message = error instanceof Error ? error.message : "Não foi possível criar o convite.";
    const missingConfig = message.includes("SUPABASE_SERVICE_ROLE_KEY");
    return NextResponse.json({
      error: missingConfig ? "Configure SUPABASE_SERVICE_ROLE_KEY no ambiente de servidor." : message,
    }, { status: missingConfig ? 503 : 500 });
  }
}
