import { createHmac, timingSafeEqual } from "crypto";
import { getSiteUrl } from "@/lib/email";

// The invite email's "Join WhatsApp Group" button points here instead of
// straight at WhatsApp, so a tap can tick "In group" on the WhatsApp tab.
// The token is an HMAC of the registration id: links can't be guessed or
// made up for someone else.
function sign(registrationId: string) {
  return createHmac("sha256", process.env.JWT_SECRET || "")
    .update(`whatsapp-join:${registrationId}`)
    .digest("hex")
    .slice(0, 32);
}

export function whatsappJoinUrl(registrationId: string) {
  return `${getSiteUrl()}/whatsapp/join/${registrationId}?t=${sign(registrationId)}`;
}

export function isValidJoinToken(registrationId: string, token: string | null) {
  if (!token || !/^[a-f0-9]{32}$/.test(token)) return false;
  const expected = Buffer.from(sign(registrationId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
