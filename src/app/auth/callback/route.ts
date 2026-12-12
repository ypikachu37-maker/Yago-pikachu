import { NextResponse, type NextRequest } from "next/server";
import { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { completeInvitationAcceptance } from "@/lib/auth/complete-invitation-acceptance.mjs";

function safeNextPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\\\")) return "/";
  return value;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const otpType = searchParams.get("type");
  const next = safeNextPath(searchParams.get("next"));
  const supabase = await createClient();

  let verified = false;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    verified = !error;
  } else if (tokenHash && otpType) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: otpType as EmailOtpType });
    verified = !error;
  }

  if (!verified) return NextResponse.redirect(new URL("/entrar?erro=verificacao_email", origin));

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user?.email) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/entrar?erro=verificacao_email", origin));
  }

  // Recovery links only establish the recovery session; they must not consume
  // an invitation as a side effect.
  if (next === "/redefinir-senha") {
    return NextResponse.redirect(new URL("/redefinir-senha", origin));
  }

  const acceptance = await completeInvitationAcceptance(supabase, user.id);
  if (acceptance.status === "error") {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/entrar?erro=ativacao_pendente", origin));
  }

  if (acceptance.status === "pending_approval") {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/entrar?aviso=aguardando_ativacao", origin));
  }

  return NextResponse.redirect(new URL(next, origin));
}
