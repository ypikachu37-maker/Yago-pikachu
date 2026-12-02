import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

const OWNER_EMAIL = "ravelray432@gmail.com";

export async function POST(request: NextRequest) {
  let admin: ReturnType<typeof createAdminClient> | undefined;
  let createdAuthUserId: string | undefined;
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email ?? "").trim().toLowerCase();
    if (email !== OWNER_EMAIL) {
      return NextResponse.json({ error: "Este endereço não está autorizado para o primeiro proprietário." }, { status: 403 });
    }

    admin = createAdminClient();
    const { count, error: countError } = await admin
      .from("profiles").select("id", { count: "exact", head: true })
      .eq("role", "owner").eq("is_active", true);
    if (countError) throw countError;
    if ((count ?? 0) > 0) {
      return NextResponse.json({ error: "A configuração do primeiro proprietário já foi concluída." }, { status: 409 });
    }

    const { data: existing } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (existing.users.some((u) => u.email?.toLowerCase() === OWNER_EMAIL)) {
      return NextResponse.json({ error: "Já existe uma conta Auth para este e-mail. Use recuperação de acesso ou peça a um proprietário para reenviar o convite." }, { status: 409 });
    }

    const origin = new URL(request.url).origin;
    const { data, error } = await admin.auth.admin.inviteUserByEmail(OWNER_EMAIL, {
      redirectTo: origin + "/auth/callback?next=/admin",
      data: { full_name: "Proprietário Yago Pikachu Barber" },
    });
    if (error) throw error;
    if (!data.user) throw new Error("O provedor não retornou o usuário convidado.");
    createdAuthUserId = data.user.id;

    const { error: profileError } = await admin.from("profiles").update({
      full_name: "Proprietário Yago Pikachu Barber",
      role: "owner",
      is_active: false,
      deactivated_at: null,
    }).eq("id", data.user.id);
    if (profileError) throw profileError;

    const { error: invitationError } = await admin.from("user_invitations").insert({
      email: OWNER_EMAIL,
      intended_role: "owner",
      invited_by: null,
      auth_user_id: data.user.id,
      status: "pending",
    });
    if (invitationError) throw invitationError;

    return NextResponse.json({ ok: true, message: "Convite enviado. O proprietário só será ativado após abrir o e-mail e concluir a autenticação." }, { status: 202 });
  } catch (error) {
    if (admin && createdAuthUserId) {
      await admin.from("user_invitations").delete().eq("auth_user_id", createdAuthUserId);
      await admin.from("profiles").delete().eq("id", createdAuthUserId);
      const { error: rollbackError } = await admin.auth.admin.deleteUser(createdAuthUserId);
      if (rollbackError) {
        console.error("CRITICAL: first-owner bootstrap rollback could not delete Auth user", {
          userId: createdAuthUserId,
          rollbackError: rollbackError.message,
        });
      }
    }
    const message = error instanceof Error ? error.message : "Não foi possível enviar o convite.";
    const missingConfig = message.includes("SUPABASE_SERVICE_ROLE_KEY");
    return NextResponse.json({ error: missingConfig ? "Configure SUPABASE_SERVICE_ROLE_KEY no ambiente de servidor da Vercel e tente novamente." : message }, { status: missingConfig ? 503 : 500 });
  }
}
