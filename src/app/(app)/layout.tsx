import { AppShell } from "@/components/layout/app-shell";
import { InstallTracker } from "@/components/pwa/install-tracker";
import { ThemeSync } from "@/components/theme/theme-toggle";
import { getSettings, requireMember } from "@/lib/auth";
import { isThemePreference, DEFAULT_THEME } from "@/lib/theme";

// Every page here is per-user and reads the session cookie, so nothing may be prerendered or cached.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, theme: savedTheme } = await requireMember();
  const settings = await getSettings();
  const theme = isThemePreference(savedTheme) ? savedTheme : DEFAULT_THEME;
  return (
    <AppShell
      userName={profile.full_name || user.email || "Account"}
      userEmail={user.email ?? ""}
      businessName={settings.business_name}
      userId={user.id}
      theme={theme}
      isAdmin={profile.role === "admin"}
    >
      <ThemeSync preference={theme} />
      <InstallTracker userId={user.id} />
      {children}
    </AppShell>
  );
}
