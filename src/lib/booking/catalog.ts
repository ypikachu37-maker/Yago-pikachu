import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function getBookingCatalog() {
  const supabase = await createClient();
  const [{ data: services, error: servicesError }, { data: barbers, error: barbersError }] = await Promise.all([
    supabase.from("services")
      .select("id,name,duration_minutes,price_cents")
      .eq("active", true)
      .order("display_order"),
    supabase.from("barbers")
      .select("id,display_name,avatar_url")
      .eq("active", true)
      .order("display_order"),
  ]);
  if (servicesError || barbersError) {
    throw new Error("Não foi possível carregar o catálogo de atendimento.");
  }
  return { services: services ?? [], barbers: barbers ?? [] };
}
