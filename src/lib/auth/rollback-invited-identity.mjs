export async function rollbackInvitedIdentity(admin, userId, { removeBarber = false } = {}) {
  const failures = [];
  const removals = [
    ["user_invitations", "auth_user_id"],
    ...(removeBarber ? [["barbers", "id"]] : []),
    ["profiles", "id"],
  ];

  for (const [table, column] of removals) {
    try {
      const { error } = await admin.from(table).delete().eq(column, userId);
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
