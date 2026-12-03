export type RollbackFailure = { step: string; message: string };
export function rollbackInvitedIdentity(
  admin: any,
  userId: string,
  options?: { removeBarber?: boolean }
): Promise<RollbackFailure[]>;
