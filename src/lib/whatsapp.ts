/**
 * WhatsApp helpers. Files can never be attached through a link: wa.me only opens a chat with a
 * prepared text. Files are shared through the device share sheet (Web Share API) or downloaded
 * and attached by hand.
 */

export const SIGNATURE = "Tonia – Personal Trainer";

export const DEFAULT_SHARE_MESSAGE = {
  workout: `Ciao! Ti invio la tua nuova scheda di allenamento. Buon allenamento!\n\n${SIGNATURE}`,
  nutrition: `Ciao! Ti invio la tua nuova scheda alimentare. Per qualsiasi dubbio scrivimi pure.\n\n${SIGNATURE}`,
} as const;

/**
 * Digits for wa.me (international format without "+" or "00").
 * Italian numbers typed without prefix (e.g. 333 123 4567) get +39.
 * Returns null when the number is not plausible.
 */
export function whatsappNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.trim().replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (/^3\d{8,9}$/.test(digits)) digits = `39${digits}`; // Italian mobile without prefix
  digits = digits.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** Opens a chat (with the client when the number is known) with the message ready to send. */
export function whatsappLink(message: string, phone?: string | null): string {
  const n = whatsappNumber(phone);
  return `https://wa.me/${n ?? ""}?text=${encodeURIComponent(message)}`;
}

/** Fills {nome} with the client's first name (optional placeholder). */
export function personalize(message: string, firstName: string | null | undefined): string {
  return message.replace(/\{nome\}/gi, firstName?.trim() || "").replace(/Ciao\s+!/g, "Ciao!");
}
