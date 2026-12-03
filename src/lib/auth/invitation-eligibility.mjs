export function isInvitationEligible({ invitation, user, now = new Date() }) {
  if (!invitation || !user?.id || !user?.email) return false;
  if (invitation.status !== "pending") return false;
  if (invitation.auth_user_id !== user.id) return false;
  if (String(invitation.email ?? "").trim().toLowerCase() !== user.email.trim().toLowerCase()) return false;
  const expiresAt = new Date(invitation.expires_at).getTime();
  return Number.isFinite(expiresAt) && expiresAt > now.getTime();
}
