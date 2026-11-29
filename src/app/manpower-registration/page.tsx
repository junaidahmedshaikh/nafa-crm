import { RegistrationForm } from "@/components/manpower/registration-form";

export const metadata = {
  title: "Join the NAFA Events Team",
  description: "Register with NAFA Events & Activations for upcoming corporate events, brand activations, promotions, weddings and other event opportunities.",
  robots: { index: false, follow: false },
};

/** Public sign-up page: no CRM login, no CRM navigation. Submissions go to /api/manpower-registration. */
export default function ManpowerRegistrationPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-nav text-nav-foreground">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4">
          <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-md bg-nav-foreground text-base font-bold text-nav">N</span>
          <span className="leading-tight"><span className="block text-sm font-semibold tracking-wide">NAFA Events &amp; Activations</span><span className="block text-[11px] text-nav-muted">Event manpower registration</span></span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8 sm:pt-12">
        <div className="mb-8 text-center sm:mb-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-muted">Careers &amp; freelance</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Join the NAFA Events Team</h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted sm:text-base">Register with NAFA Events &amp; Activations for upcoming corporate events, brand activations, promotions, weddings and other event opportunities.</p>
        </div>
        <RegistrationForm />
        <p className="mt-8 text-center text-xs text-muted">Your information is used only by NAFA Events &amp; Activations to consider you for work. Your documents are private.</p>
      </main>
    </div>
  );
}
