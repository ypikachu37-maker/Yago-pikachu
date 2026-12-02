import { NextResponse, type NextRequest } from "next/server";
import { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isInvitationEligible } from "@/lib/auth/invitation-eligibility.mjs";

const FIRST_OWNER_EMAIL = "ravelray432@gmail.com";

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

  // Password recovery uses the verified recovery session and does not need the
  // privileged invitation-management client or service-role key.
  if (next === "/redefinir-senha") {
    return NextResponse.redirect(new URL("/redefinir-senha", origin));
  }

  try {
    const admin = createAdminClient();
    const { data: invitation, error: invitationError } = await admin.from("user_invitations")
      .select("id,intended_role,email,auth_user_id,expires_at,status")
      .eq("auth_user_id", user.id).eq("status", "pending")
      .gt("expires_at", new Date().toISOString()).maybeSingle();
    if (invitationError) throw invitationError;

    if (invitation && isInvitationEligible({ invitation, user })) {
      let mayActivate = invitation.intended_role !== "administrator" && invitation.intended_role !== "owner";

      // The allowlisted first owner is the sole exception to owner-controlled
      // activation. A second owner must be explicitly activated by an existing
      // owner from the protected user-management screen.
      if (invitation.intended_role === "owner" && user.email.toLowerCase() === FIRST_OWNER_EMAIL) {
        const { count, error } = await admin.from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "owner").eq("is_active", true);
        if (error) throw error;
        mayActivate = (count ?? 0) === 0;
      }

      const profileChanges: Record<string, unknown> = {
        role: invitation.intended_role,
        is_active: mayActivate,
        deactivated_at: mayActivate ? null : new Date().toISOString(),
      };
      const { error: profileError } = await admin.from("profiles").update(profileChanges).eq("id", user.id);
      if (profileError) throw profileError;

      const { error: acceptedError } = await admin.from("user_invitations")
        .update({ status: "accepted", accepted_at: new Date().toISOString() }).eq("id", invitation.id);
      if (acceptedError) throw acceptedError;

      const { error: auditError } = await admin.from("access_audit_logs").insert({
        target_user_id: user.id,
        action: mayActivate ? "user.invitation_accepted" : "user.invitation_accepted_pending_owner_activation",
        details: { role: invitation.intended_role },
      });
      if (auditError) throw auditError;

      if (!mayActivate) {
        await supabase.auth.signOut();
        return NextResponse.redirect(new URL("/entrar?aviso=aguardando_ativacao", origin));
      }
    }
  } catch {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/entrar?erro=ativacao_pendente", origin));
  }

  return NextResponse.redirect(new URL(next, origin));
}
