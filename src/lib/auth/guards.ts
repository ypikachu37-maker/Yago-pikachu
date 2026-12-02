import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { recordAccessDenial } from "@/lib/auth/audit";
import type { Database } from "@/types/database";

type AppRole = Database["public"]["Enums"]["app_role"];

export async function requireUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    await recordAccessDenial(null, "access.denied.unauthenticated", { guard: "requireUser" });
    redirect("/entrar");
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.is_active) {
    await recordAccessDenial(user.id, "access.denied.inactive_account", { guard: "requireUser" });
    await supabase.auth.signOut();
    redirect("/entrar?motivo=conta-inativa");
  }
  return { supabase, user };
}

export async function requireRole(allowedRoles: AppRole[]) {
  const { supabase, user } = await requireUser();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role,is_active")
    .eq("id", user.id)
    .single();
  if (error || !profile || !profile.is_active || !allowedRoles.includes(profile.role)) {
    await recordAccessDenial(user.id, "access.denied.role_guard", {
      required_roles: allowedRoles,
      actual_role: profile?.role ?? null,
      active: profile?.is_active ?? false,
    });
    redirect("/");
  }
  return { supabase, user, profile };
}

export async function requireOwnerAal2() {
  const { supabase, user } = await requireRole(["owner"]);
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (!assurance || assurance.currentLevel !== "aal2") {
    await recordAccessDenial(user.id, "access.denied.owner_mfa", {
      current_level: assurance?.currentLevel ?? null,
      required_level: "aal2",
    });
    redirect("/admin/seguranca");
  }
  return { supabase, user };
}


export async function requirePermission(permission: string) {
  const { supabase, user } = await requireUser();
  const { data: allowed, error } = await supabase.rpc("has_app_permission", {
    p_permission: permission,
  });
  if (error || allowed !== true) {
    await recordAccessDenial(user.id, "access.denied.permission_guard", {
      permission,
      database_error: error?.message ?? null,
    });
    redirect("/");
  }
  return { supabase, user };
}
