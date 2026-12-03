export type StaffInvitationRole = "owner" | "administrator" | "barber" | "reception";

export class InvitationAlreadyPendingError extends Error {}

export function createStaffInvitation(args: {
  admin: any;
  email: string;
  fullName: string;
  role: StaffInvitationRole;
  invitedBy: string;
  redirectTo?: string;
}): Promise<{ userId: string; invitationId: string }>;
