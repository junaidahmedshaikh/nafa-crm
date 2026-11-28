/** Shared (client + server) rules for signature images. Signatures are stored inline as data URIs, like proposal images. */
export const SIGNATURE_ALIGNS = ["left", "center", "right"] as const;
export type SignatureAlign = (typeof SIGNATURE_ALIGNS)[number];
export const SIGNATURE_MODES = ["default", "off", "custom"] as const;
export type SignatureMode = (typeof SIGNATURE_MODES)[number];

export const SIGNATURE_WIDTH = { min: 50, max: 200, default: 100 } as const;
/** The browser downsizes uploads to this before saving, so stored images stay small. */
export const SIGNATURE_MAX_PX = 800;
export const SIGNATURE_MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
export const SIGNATURE_MAX_STORED_BYTES = 400 * 1024;
export const SIGNATURE_ACCEPT = "image/png,image/jpeg";

/** What the templates print. */
export type SignatureInfo = { data_uri: string; width_pt: number; align: SignatureAlign };

const URI = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/;
const MAGIC: Record<string, string> = { png: "iVBORw0KGgo", jpeg: "/9j/" };

/** Returns an error message, or null when the value is a safe PNG/JPEG data URI within the size limit. */
export function checkSignatureUri(uri: unknown): string | null {
  if (typeof uri !== "string" || uri.length > SIGNATURE_MAX_STORED_BYTES * 1.4) return "The signature image is too large. Use a smaller image (under 400 KB).";
  const m = URI.exec(uri);
  if (!m) return "The signature must be a PNG, JPG or JPEG image.";
  if (!m[2].startsWith(MAGIC[m[1]])) return "That file is not a valid PNG or JPEG image.";
  if (Math.floor((m[2].length * 3) / 4) > SIGNATURE_MAX_STORED_BYTES) return "The signature image is too large. Use a smaller image (under 400 KB).";
  return null;
}

export const clampWidth = (n: unknown): number => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(SIGNATURE_WIDTH.max, Math.max(SIGNATURE_WIDTH.min, v)) : SIGNATURE_WIDTH.default;
};
export const asAlign = (a: unknown): SignatureAlign => (SIGNATURE_ALIGNS.includes(a as SignatureAlign) ? (a as SignatureAlign) : "right");
/** Height of the signature box relative to its width (a signature is wider than tall; the image is fitted inside). */
export const SIGNATURE_RATIO = 0.5;
