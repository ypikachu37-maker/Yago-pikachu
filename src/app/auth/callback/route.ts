import { NextResponse, type NextRequest } from "next/server";
import { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { expirePendingInvitations, removeUnacceptedInvitationIdentity } from "@/lib/auth/invitations";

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

  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return NextResponse.redirect(new URL(next, origin));

  if (next === "/redefinir-senha") {
    return NextResponse.redirect(new URL("/redefinir-senha", origin));
  }

  try {
    const admin = createAdminClient();
    const expiredIds = await expirePendingInvitations(admin);
    if (expiredIds.includes(user.id)) {
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/entrar?erro=convite_expirado", origin));
    }

    const { data: result, error } = await admin.rpc("complete_user_invitation", {
      p_auth_user_id: user.id,
      p_email: user.email,
    });
    if (error) throw error;

    const completion = result as { status?: string; active?: boolean } | null;
    const status = String(completion?.status ?? "invalid");
    if (status === "no_invitation") {
      return NextResponse.redirect(new URL(next, origin));
    }
    if (status === "accepted" && completion?.active === true) {
      return NextResponse.redirect(new URL(next, origin));
    }
    if (status === "accepted") {
      const { data: profile, error: profileError } = await admin.from("profiles")
        .select("is_active").eq("id", user.id).maybeSingle();
      if (profileError) throw profileError;
      if (profile?.is_active) return NextResponse.redirect(new URL(next, origin));
      const { error: pendingBanError } = await admin.auth.admin.updateUserById(user.id, { ban_duration: "876000h" });
      if (pendingBanError) {
        await admin.from("access_audit_logs").insert({
          target_user_id: user.id,
          action: "user.pending_activation.ban_failed",
          details: { error: pendingBanError.message },
        });
        console.error("Pending staff identity could not be banned before owner activation", {
          userId: user.id, message: pendingBanError.message,
        });
      }
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/entrar?aviso=aguardando_ativacao", origin));
    }

    if (status === "expired" || status === "revoked" || status === "email_mismatch") {
      await removeUnacceptedInvitationIdentity(admin, user.id);
    }
    await admin.from("access_audit_logs").insert({
      target_user_id: user.id,
      action: "user.invitation.rejected",
      details: { status, email: user.email },
    });
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/entrar?erro=convite_invalido", origin));
  } catch (error) {
    try {
      await createAdminClient().from("access_audit_logs").insert({
        target_user_id: user.id,
        action: "user.invitation.activation_failed",
        details: { error: error instanceof Error ? error.message : "unknown" },
      });
    } catch (auditError) {
      console.error("Could not record invitation activation failure", auditError);
    }
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/entrar?erro=ativacao_pendente", origin));
  }
}
