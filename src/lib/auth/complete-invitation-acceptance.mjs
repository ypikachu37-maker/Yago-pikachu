/**
 * Completes invitation acceptance through the authenticated, no-argument RPC.
 * The RPC binds the invitation to auth.uid() and the authenticated email, and
 * performs acceptance/audit atomically. This client-side read only determines
 * whether a privileged invitation is still awaiting independent approval.
 */
export async function completeInvitationAcceptance(supabase, userId) {
  if (!supabase || typeof userId !== "string" || userId.length === 0) {
    return { status: "error", reason: "invalid_context" };
  }

  const { error: acceptanceError } = await supabase.rpc("accept_user_invitation");
  if (acceptanceError) {
    return { status: "error", reason: "acceptance_failed" };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", userId)
    .maybeSingle();

  if (profileError || !profile) {
    return { status: "error", reason: "profile_unavailable" };
  }

  return profile.is_active
    ? { status: "active" }
    : { status: "pending_approval" };
}
