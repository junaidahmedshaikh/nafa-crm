import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult, BusinessSettings, Profile } from "@/lib/types";

/** Only id and email are ever read from the signed-in user. */
export type SessionUser = Pick<User, "id" | "email">;
export type MemberContext = { supabase: SupabaseClient; user: SessionUser; profile: Profile; theme: unknown };

/**
 * Resolves the signed-in, *authorised* team member for this request.
 * Returns null reason when there is no session, or when the user has no active profile
 * (they exist in Supabase Auth but were never granted access).
 *
 * Page loads (strict = false) verify the session JWT's signature and expiry locally (getClaims): no network call to the
 * Auth server per navigation. Mutations (strict = true) still ask the Auth server, so a revoked session cannot change
 * data. Row access is enforced by the database through the same JWT either way.
 * Profile and theme come from one query (theme_preference may not exist before its migration: retried without it).
 */
export const getMember = cache(async (strict: boolean = false): Promise<{ ctx: MemberContext } | { reason: "anonymous" | "no_access" }> => {
  const supabase = await createClient();
  let user: SessionUser | null = null;
  if (strict) {
    const { data, error } = await supabase.auth.getUser();
    if (!error && data.user) user = { id: data.user.id, email: data.user.email };
  } else {
    const { data, error } = await supabase.auth.getClaims();
    const sub = data?.claims?.sub;
    if (!error && sub) user = { id: sub, email: typeof data.claims.email === "string" ? data.claims.email : undefined };
  }
  if (!user) return { reason: "anonymous" };
  let res = await supabase.from("profiles").select("id, full_name, role, is_active, theme_preference").eq("id", user.id).maybeSingle();
  if (res.error) res = await supabase.from("profiles").select("id, full_name, role, is_active").eq("id", user.id).maybeSingle();
  const profile = res.data as (Profile & { theme_preference?: unknown }) | null;
  if (!profile || !profile.is_active) return { reason: "no_access" };
  const { theme_preference, ...rest } = profile;
  return { ctx: { supabase, user, profile: rest as Profile, theme: theme_preference } };
});

/** For pages / layouts / route handlers: redirects away unless the user is an authorised member. */
export async function requireMember(): Promise<MemberContext> {
  const result = await getMember();
  if ("reason" in result) redirect(result.reason === "anonymous" ? "/login?reason=expired" : "/no-access");
  return result.ctx;
}

/** Wraps a server action: authorises the caller, and converts unexpected errors into a safe result. */
export async function authorized<T = undefined>(
  fn: (ctx: MemberContext) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const result = await getMember(true);
  if ("reason" in result) {
    return {
      ok: false,
      error:
        result.reason === "anonymous"
          ? "Your session has expired. Please sign in again."
          : "Your account has not been granted access to NAFA CRM.",
    };
  }
  try {
    return await fn(result.ctx);
  } catch (e) {
    console.error("[action error]", e);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}

export const getSettings = cache(async (): Promise<BusinessSettings> => {
  const supabase = await createClient();
  const { data } = await supabase.from("business_settings").select("*").maybeSingle();
  return (
    (data as BusinessSettings | null) ?? {
      business_name: "NAFA Events & Activations",
      website: "https://www.nafaevents.in/",
      business_email: null,
      default_country_code: "+91",
      currency: "INR",
      default_follow_up_days: 3,
      default_follow_up_time: "10:00:00",
      default_follow_up_type: "call",
    }
  );
});

export const getTeam = cache(async (): Promise<Pick<Profile, "id" | "full_name">[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, full_name").eq("is_active", true).order("full_name");
  return data ?? [];
});
