"use client";

import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const PATH = "/manpower-registration";

/**
 * One button to share the public registration form. On phones (and browsers that support it) it opens the system share sheet,
 * so the link can go straight to WhatsApp, email or messages. Anywhere else it copies the link to the clipboard.
 */
export function ShareRegistrationButton() {
  async function share() {
    const url = `${window.location.origin}${PATH}`;
    const data = { title: "Join the NAFA Events Team", text: "Register with NAFA Events & Activations for upcoming event opportunities.", url };
    try {
      if (typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare(data))) {
        await navigator.share(data);
        return;
      }
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return; // the person closed the share sheet
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Registration link copied. Paste it into WhatsApp, email or a message.");
    } catch {
      window.prompt("Copy this registration link", url);
    }
  }
  return <Button variant="outline" onClick={() => void share()}><Share2 className="h-4 w-4" aria-hidden />Share registration form</Button>;
}
