export async function rollbackInvitedIdentity(
  admin,
  userId,
  { removeBarber = false, invitationId = null } = {},
) {
  const failures = [];
  const invitationFilter = invitationId
    ? ["id", invitationId]
    : ["auth_user_id", userId];
  const removals = [
    ["user_invitations", ...invitationFilter],
    ...(removeBarber ? [["barbers", "id", userId]] : []),
    ["profiles", "id", userId],
  ];

  for (const [table, column, value] of removals) {
    try {
      const { error } = await admin.from(table).delete().eq(column, value);
      if (error) failures.push({ step: table, message: error.message ?? "database cleanup failed" });
    } catch (error) {
      failures.push({ step: table, message: error instanceof Error ? error.message : "database cleanup failed" });
    }
  }

  try {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) failures.push({ step: "auth.users", message: error.message ?? "Auth identity cleanup failed" });
  } catch (error) {
    failures.push({ step: "auth.users", message: error instanceof Error ? error.message : "Auth identity cleanup failed" });
  }
  return failures;
}
