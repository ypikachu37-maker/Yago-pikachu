import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";

export async function recordAccessDenial(
  actorId: string | null,
  action: string,
  details: Json,
) {
  try {
    const { error } = await createAdminClient().from("access_audit_logs").insert({
      actor_id: actorId,
      action,
      details,
    });
    if (error) console.error("Access denial audit insert failed", { action, message: error.message });
  } catch (error) {
    console.error("Access denial audit could not be recorded", { action, error });
  }
}
