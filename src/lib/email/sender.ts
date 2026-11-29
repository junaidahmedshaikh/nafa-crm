/**
 * Sender-address safety for Resend.
 * Resend only sends from a domain you have verified (here: nafaevents.in). Free mailbox providers such as gmail.com can never
 * be verified by anyone but Google, so a From address on one is always rejected with "The gmail.com domain is not verified".
 * These helpers catch that before a request is made, explain it in plain language, and (for marketing mail) fall back to the
 * verified business sender while keeping replies going to the address the person entered.
 */
const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "ymail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com",
  "aol.com", "proton.me", "protonmail.com", "rediffmail.com", "zoho.com", "mail.com", "gmx.com",
]);

/** "NAFA Events <contact@nafaevents.in>" or "contact@nafaevents.in" -> the bare address, lower-cased. */
export function bareAddress(from: string | null | undefined): string {
  const s = (from ?? "").trim();
  const m = /<([^<>]+)>\s*$/.exec(s);
  return (m ? m[1] : s).trim().toLowerCase();
}
export const addressDomain = (from: string | null | undefined): string => bareAddress(from).split("@")[1] ?? "";
export const isFreeMailAddress = (from: string | null | undefined): boolean => FREE_MAIL.has(addressDomain(from));
const displayName = (from: string): string => (/^(.*?)\s*<[^<>]+>\s*$/.exec(from.trim())?.[1] ?? "").replace(/^"|"$/g, "").trim();

/** Message shown when the configured sender is on a free-mail domain. */
export function freeMailMessage(from: string, where: "server" | "settings" = "server"): string {
  const d = addressDomain(from) || "that";
  return where === "server"
    ? `The sender address (EMAIL_FROM) is on ${d}, which cannot be used with Resend. Set EMAIL_FROM to an address on your verified business domain, for example "NAFA Events <contact@nafaevents.in>", in the server environment and redeploy.`
    : `Use an address on your verified business domain (for example contact@nafaevents.in) as the sender. ${d} addresses cannot be used to send through Resend. Put your ${d} address in "Reply-to" instead.`;
}

/** Checks the server-wide sender (EMAIL_FROM). Returns an error message, or null when it is usable. */
export function serverSenderProblem(): string | null {
  const from = process.env.EMAIL_FROM ?? "";
  if (!from) return "Email is not configured (set RESEND_API_KEY and EMAIL_FROM).";
  if (isFreeMailAddress(from)) return freeMailMessage(from);
  return null;
}

/** Turns the provider's raw message into something a person can act on. */
export function explainProviderError(message: string | undefined, from?: string): string {
  const m = message ?? "";
  if (/domain is not verified/i.test(m)) {
    const d = addressDomain(from) || /The ([\w.-]+) domain/i.exec(m)?.[1] || "sender";
    return `${m} The sender address is on ${d}. Send from an address on your verified domain, such as contact@nafaevents.in (set EMAIL_FROM on the server and the sender email in Email Settings).`;
  }
  return m;
}

/**
 * The From / Reply-To to use for marketing mail. A free-mail sender (a gmail address typed into Email Settings) is replaced by the
 * verified business sender from EMAIL_FROM, keeping the chosen display name, and the typed address becomes the Reply-To so replies
 * still reach it. If there is no usable business sender at all, returns an error instead of a doomed request.
 */
export function safeMarketingFrom(from: string, replyTo?: string): { ok: true; from: string; replyTo?: string } | { ok: false; error: string } {
  if (!isFreeMailAddress(from)) return { ok: true, from, replyTo };
  const env = process.env.EMAIL_FROM ?? "";
  if (!env || isFreeMailAddress(env)) return { ok: false, error: freeMailMessage(env || from, env ? "server" : "settings") };
  const name = displayName(from) || displayName(env);
  const bare = bareAddress(env);
  return { ok: true, from: name ? `${name.replace(/["<>]/g, "")} <${bare}>` : bare, replyTo: replyTo || bareAddress(from) };
}
