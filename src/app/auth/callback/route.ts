import { NextResponse, type NextRequest } from "next/server";
import { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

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

  if (verified) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.email) {
      try {
        const admin = createAdminClient();
        const { data: invitation } = await admin.from("user_invitations")
          .select("id,intended_role,email,auth_user_id,expires_at")
          .eq("auth_user_id", user.id).eq("status", "pending")
          .gt("expires_at", new Date().toISOString()).maybeSingle();
        if (invitation && invitation.email.toLowerCase() === user.email.toLowerCase()) {
          const { error: profileError } = await admin.from("profiles").update({
            role: invitation.intended_role, is_active: true, deactivated_at: null,
          }).eq("id", user.id);
          if (profileError) throw profileError;
          await admin.from("user_invitations").update({ status: "accepted", accepted_at: new Date().toISOString() }).eq("id", invitation.id);
          await admin.from("access_audit_logs").insert({
            target_user_id: user.id, action: "user.invitation_accepted",
            details: { role: invitation.intended_role },
          });
        }
      } catch {
        return NextResponse.redirect(new URL("/entrar?erro=ativacao_pendente", origin));
      }
    }
    return NextResponse.redirect(new URL(next, origin));
  }

  return NextResponse.redirect(new URL("/entrar?erro=verificacao_email", origin));
}
