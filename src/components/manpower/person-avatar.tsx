/* eslint-disable @next/next/no-img-element */
import { User } from "lucide-react";
import { cn } from "@/lib/utils";

/** Consistent profile picture everywhere: a cropped photo, or a neutral silhouette when none has been uploaded. */
export function PersonAvatar({ src, name, size = 36, className, rounded = "full" }: { src?: string | null; name: string; size?: number; className?: string; rounded?: "full" | "lg" }) {
  const shape = rounded === "full" ? "rounded-full" : "rounded-lg";
  return src ? (
    <img src={src} alt={name} width={size} height={size} style={{ width: size, height: size }} className={cn("shrink-0 object-cover object-top", shape, className)} />
  ) : (
    <span role="img" aria-label={`${name} (no photo)`} style={{ width: size, height: size }} className={cn("inline-flex shrink-0 items-center justify-center bg-surface-muted text-muted", shape, className)}>
      <User style={{ width: size * 0.55, height: size * 0.55 }} aria-hidden />
    </span>
  );
}
