import { rollbackInvitedIdentity } from "./rollback-invited-identity.mjs";

export class InvitationAlreadyPendingError extends Error {
  constructor() {
    super("Já existe um convite pendente para este e-mail.");
    this.name = "InvitationAlreadyPendingError";
  }
}

function messageOf(error) {
  return error instanceof Error ? error.message : "Não foi possível concluir o convite.";
}

async function removeReservation(admin, invitationId) {
  const { error } = await admin.from("user_invitations").delete().eq("id", invitationId);
  return error ? [{ step: "user_invitations.reservation", message: error.message }] : [];
}

/**
 * Shared invitation transaction across Auth and Postgres.
 * A pending-email row is reserved first using the existing unique index, so
 * concurrent requests cannot create two invitations for the same email.
 * Auth and Postgres cannot share a transaction; all later failures compensate
 * the rows and Auth identity created by this operation.
 */
export async function createStaffInvitation({
  admin,
  email,
  fullName,
  role,
  invitedBy,
  redirectTo,
}) {
  const normalizedEmail = String(email ?? "").trim().toLowerCase();
  const normalizedName = String(fullName ?? "").trim();

  const { data: reservation, error: reservationError } = await admin
    .from("user_invitations")
    .insert({
      email: normalizedEmail,
      intended_role: role,
      invited_by: invitedBy,
      auth_user_id: null,
      status: "pending",
    })
    .select("id")
    .single();

  if (reservationError) {
    if (reservationError.code === "23505") throw new InvitationAlreadyPendingError();
    throw new Error(messageOf(reservationError));
  }
  if (!reservation?.id) throw new Error("Não foi possível reservar o convite.");

  const invitationId = reservation.id;
  let authUserId;

  try {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(normalizedEmail, {
      data: { full_name: normalizedName },
      ...(redirectTo ? { redirectTo } : {}),
    });
    if (error) throw error;
    if (!data?.user?.id) throw new Error("O provedor não retornou o usuário convidado.");
    authUserId = data.user.id;

    // Link the reservation immediately after Auth returns the identity. The
    // callback only accepts invitations bound to this exact Auth user.
    const { data: linkedInvitation, error: linkError } = await admin
      .from("user_invitations")
      .update({ auth_user_id: authUserId })
      .eq("id", invitationId)
      .is("auth_user_id", null)
      .select("id")
      .maybeSingle();
    if (linkError) throw linkError;
    if (!linkedInvitation) throw new Error("Não foi possível vincular a identidade ao convite.");

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .update({
        full_name: normalizedName,
        role,
        is_active: false,
        deactivated_at: null,
      })
      .eq("id", authUserId)
      .select("id")
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile) throw new Error("O perfil não foi criado pelo gatilho de autenticação.");

    if (role === "barber") {
      const { error: barberError } = await admin.from("barbers").upsert({
        id: authUserId,
        display_name: normalizedName,
        active: false,
        can_call_customers: false,
        commission_percent: 0,
      });
      if (barberError) throw barberError;
    }

    const { error: auditError } = await admin.from("access_audit_logs").insert({
      actor_id: invitedBy,
      target_user_id: authUserId,
      action: "user.invited",
      details: { email: normalizedEmail, role },
    });
    if (auditError) throw auditError;

    return { userId: authUserId, invitationId };
  } catch (cause) {
    const rollbackFailures = authUserId
      ? await rollbackInvitedIdentity(admin, authUserId, {
          removeBarber: role === "barber",
          invitationId,
        })
      : await removeReservation(admin, invitationId);

    const originalMessage = messageOf(cause);
    if (rollbackFailures.length) {
      const details = rollbackFailures.map((failure) => failure.step).join(", ");
      throw new Error(
        `${originalMessage} A compensação ficou incompleta nas etapas: ${details}. Verifique os logs do servidor antes de repetir.`,
      );
    }
    throw new Error(`${originalMessage} A operação foi compensada.`);
  }
}
