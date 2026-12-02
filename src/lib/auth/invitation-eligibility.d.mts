export type InvitationEligibilityInput = {
  invitation: {
    status?: string | null;
    auth_user_id?: string | null;
    email?: string | null;
    expires_at?: string | null;
  } | null;
  user: { id?: string | null; email?: string | null } | null;
  now?: Date;
};
export function isInvitationEligible(input: InvitationEligibilityInput): boolean;
