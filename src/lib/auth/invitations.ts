import "server-only";
import type { Database } from "@/types/database";
import { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;
type StaffRole = Exclude<Database["public"]["Enums"]["app_role"], "customer">;

export async function removeUnacceptedInvitationIdentity(admin: AdminClient, userId: string) {
  const { data: invitation, error: invitationError } = await admin.from("user_invitations")
    .select("id,status").eq("auth_user_id", userId).in("status", ["expired", "revoked"]).maybeSingle();
  if (invitationError) throw invitationError;
  if (!invitation) return false;

  const { data: profile, error: profileReadError } = await admin.from("profiles")
    .select("role").eq("id", userId).maybeSingle();
  if (profileReadError) {
    console.error("Could not inspect profile for unaccepted invitation cleanup", { userId, message: profileReadError.message });
    await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
    return false;
  }

  if (profile?.role === "owner") {
    const { error: demotionError } = await admin.from("profiles").update({
      role: "customer", is_active: false, deactivated_at: new Date().toISOString(),
    }).eq("id", userId);
    if (demotionError) {
      await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
      await admin.from("access_audit_logs").insert({
        target_user_id: userId,
        action: "user.invitation.cleanup_failed",
        details: { invitation_id: invitation.id, error: demotionError.message },
      });
      console.error("Unaccepted owner invitation could not be neutralized", { userId, message: demotionError.message });
      return false;
    }
  }

  const { error: barberError } = await admin.from("barbers").delete().eq("id", userId);
  if (barberError) {
    console.error("Unaccepted invitation cleanup could not remove barber row", { userId, message: barberError.message });
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
    await admin.from("profiles").update({ is_active: false, deactivated_at: new Date().toISOString() }).eq("id", userId);
    await admin.from("access_audit_logs").insert({
      target_user_id: userId,
      action: "user.invitation.cleanup_failed",
      details: { invitation_id: invitation.id, error: deleteError.message },
    });
    console.error("CRITICAL: unaccepted invitation identity could not be removed and was disabled", {
      userId, message: deleteError.message,
    });
    return false;
  }
  return true;
}

export async function expirePendingInvitations(admin: AdminClient) {
  const { data, error } = await admin.rpc("expire_pending_user_invitations");
  if (error) throw error;

  const cleanupIds = new Set<string>();
  for (const invitation of data ?? []) {
    if (invitation.auth_user_id) cleanupIds.add(invitation.auth_user_id);
  }

  // Retry identities left behind by an earlier failed cleanup of an expired or revoked invite.
  const { data: staleInvitations, error: staleError } = await admin.from("user_invitations")
    .select("auth_user_id")
    .in("status", ["expired", "revoked"])
    .not("auth_user_id", "is", null)
    .limit(100);
  if (staleError) {
    console.error("Could not list stale invitation identities for cleanup", staleError);
  } else {
    for (const invitation of staleInvitations ?? []) {
      if (invitation.auth_user_id) cleanupIds.add(invitation.auth_user_id);
    }
  }

  for (const userId of cleanupIds) {
    try {
      await removeUnacceptedInvitationIdentity(admin, userId);
    } catch (cleanupError) {
      console.error("Unaccepted invitation cleanup will be retried", { userId, cleanupError });
    }
  }
  return [...cleanupIds];
}

export async function createUserInvitation(input: {
  email: string;
  fullName: string;
  role: StaffRole;
  invitedBy: string | null;
  redirectTo?: string;
}) {
  const admin = createAdminClient();
  await expirePendingInvitations(admin);

  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName },
    ...(input.redirectTo ? { redirectTo: input.redirectTo } : {}),
  });
  if (error) {
    await admin.from("access_audit_logs").insert({
      actor_id: input.invitedBy,
      action: "user.invitation.send_failed",
      details: { email, role: input.role, error: error.message },
    });
    throw error;
  }
  if (!data.user) {
    await admin.from("access_audit_logs").insert({
      actor_id: input.invitedBy,
      action: "user.invitation.send_failed",
      details: { email, role: input.role, error: "No Auth user returned" },
    });
    throw new Error("O provedor não retornou o usuário convidado.");
  }

  const { data: invitationId, error: registrationError } = await admin.rpc("register_user_invitation", {
    p_auth_user_id: data.user.id,
    p_email: email,
    p_full_name: fullName,
    p_role: input.role,
    p_invited_by: input.invitedBy,
  });

  if (registrationError || !invitationId) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(data.user.id);
    if (cleanupError) {
      await admin.auth.admin.updateUserById(data.user.id, { ban_duration: "876000h" });
      await admin.from("profiles").update({ is_active: false, deactivated_at: new Date().toISOString() })
        .eq("id", data.user.id);
      await admin.from("access_audit_logs").insert({
        actor_id: input.invitedBy,
        target_user_id: data.user.id,
        action: "user.invitation.rollback_failed",
        details: {
          email,
          role: input.role,
          registration_error: registrationError?.message ?? "No invitation id returned",
          cleanup_error: cleanupError.message,
        },
      });
      console.error("CRITICAL: invitation compensation failed; Auth identity was banned", {
        userId: data.user.id, message: cleanupError.message,
      });
    } else {
      await admin.from("access_audit_logs").insert({
        actor_id: input.invitedBy,
        action: "user.invitation.creation_rolled_back",
        details: { email, role: input.role, reason: registrationError?.message ?? "No invitation id returned" },
      });
    }
    throw new Error(registrationError?.message ?? "O registro do convite não foi confirmado.");
  }

  return { userId: data.user.id, invitationId };
}
