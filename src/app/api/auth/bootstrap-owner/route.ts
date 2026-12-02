import { NextResponse, type NextRequest } from "next/server";
import { createUserInvitation } from "@/lib/auth/invitations";

const OWNER_EMAIL = "ravelray432@gmail.com";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email ?? "").trim().toLowerCase();
    if (email !== OWNER_EMAIL) {
      return NextResponse.json({ error: "Este endereço não está autorizado para o primeiro proprietário." }, { status: 403 });
    }

    const redirectTo = new URL("/auth/callback?next=/admin", request.url).toString();
    await createUserInvitation({
      email: OWNER_EMAIL,
      fullName: "Proprietário Yago Pikachu Barber",
      role: "owner",
      invitedBy: null,
      redirectTo,
    });

    return NextResponse.json({
      ok: true,
      message: "Convite enviado. O primeiro proprietário será ativado somente após confirmar o e-mail.",
    }, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível enviar o convite inicial.";
    const missingConfig = message.includes("SUPABASE_SERVICE_ROLE_KEY");
    return NextResponse.json({
      error: missingConfig ? "A configuração administrativa do servidor está indisponível." : message,
    }, { status: missingConfig ? 503 : 409 });
  }
}
