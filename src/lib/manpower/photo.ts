/** Shared (client + server) rules for manpower profile photos. The browser crops and shrinks every upload before saving. */
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
export const PHOTO_MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const PHOTO_FULL = { width: 480, height: 640, maxBytes: 450 * 1024 } as const; // portrait 3:4
export const PHOTO_THUMB = { size: 96, maxBytes: 40 * 1024 } as const; // square

const URI = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const MAGIC: Record<string, string> = { jpeg: "/9j/", png: "iVBORw0KGgo", webp: "UklGR" };

/** Returns an error message, or null when the value is a safe JPEG/PNG/WebP data URI within the size limit. */
export function checkPhotoUri(uri: unknown, maxBytes: number): string | null {
  if (typeof uri !== "string" || uri.length > maxBytes * 1.4) return "The photo is too large. Choose a smaller image.";
  const m = URI.exec(uri);
  if (!m) return "The photo must be a JPG, JPEG, PNG or WEBP image.";
  if (!m[2].startsWith(MAGIC[m[1]])) return "That file is not a valid image.";
  if (Math.floor((m[2].length * 3) / 4) > maxBytes) return "The photo is too large. Choose a smaller image.";
  return null;
}

/** Extra photos beside the main one: smaller, same 3:4 portrait crop. */
export const GALLERY = { width: 360, height: 480, maxBytes: 200 * 1024, max: 8, inPdf: 3 } as const;
