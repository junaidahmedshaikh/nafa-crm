import type { SupabaseClient } from "@supabase/supabase-js";
import { htmlToPdf } from "@/lib/documents/pdf";
import { getDocSettings, todayIST } from "@/lib/documents/repo";
import { PDF_MAX_PROFILES } from "./limits";
import { renderProfileCatalogueHtml } from "./profile-catalogue";
import { getProfilesForCatalogue } from "./repo";

/** Builds the client-ready PDF for the given people (one profile per page). Returns null when none of them can be read. */
export async function buildProfileCatalogue(supabase: SupabaseClient, ids: string[]) {
  const profiles = await getProfilesForCatalogue(supabase, ids.slice(0, PDF_MAX_PROFILES));
  if (!profiles.length) return null;
  const settings = await getDocSettings();
  const today = todayIST();
  const { pdf } = await htmlToPdf(renderProfileCatalogueHtml(profiles, { name: settings.company_name, website: settings.company_website }, today));
  return { pdf, today, profiles };
}
