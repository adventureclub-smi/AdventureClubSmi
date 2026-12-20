import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail, emailShell } from "@/lib/email";

// "Login with email code": a 6-digit code emailed to the account's address,
// for students who have forgotten their password.
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_GAP_MS = 60 * 1000; // one new code per minute
const MAX_ATTEMPTS = 5; // wrong guesses before the code stops working

// MongoDB: a field that was never written is "unset", which Prisma's
// `usedAt: null` does not match — so "not used yet" has to accept both.
const NOT_USED = { OR: [{ usedAt: null }, { usedAt: { isSet: false } }] };

// 6 digits is guessable from a plain hash, so the stored value is an HMAC
// keyed with the server secret and tied to the user.
function hashCode(userId: string, code: string) {
  const secret = process.env.JWT_SECRET ?? "";
  return crypto.createHmac("sha256", secret).update(`${userId}:${code}`).digest("hex");
}

// Same lookup as the password login: email, phone number or NAVIRA ID.
export async function findUserByIdentifier(identifier: unknown) {
  if (typeof identifier !== "string" || !identifier.trim()) return null;
  const value = identifier.trim();

  return prisma.user.findFirst({
    where: {
      OR: [{ email: value }, { email: value.toLowerCase() }, { phoneNumber: value }, { clubId: value }],
    },
  });
}

// Returns false when a code was sent less than a minute ago (nothing sent).
export async function createAndSendLoginOtp(user: { id: string; email: string; fullName?: string | null }) {
  const latest = await prisma.loginOtp.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });

  if (latest && Date.now() - latest.createdAt.getTime() < RESEND_GAP_MS) {
    return false;
  }

  // Only the newest code works: older unused ones are retired.
  await prisma.loginOtp.updateMany({
    where: { userId: user.id, ...NOT_USED },
    data: { usedAt: new Date() },
  });

  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");

  await prisma.loginOtp.create({
    data: {
      userId: user.id,
      codeHash: hashCode(user.id, code),
      usedAt: null,
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
    },
  });

  await sendEmail({
    to: user.email,
    subject: `${code} is your NAVIRA login code`,
    html: emailShell(`
      <h2 style="color: #008862;">Your login code</h2>
      <p>Use this code to log in to your NAVIRA SMI account. It works once and expires in 10 minutes.</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:24px 0;color:#111;">${code}</p>
      <p style="color:#666;font-size:13px;">If you didn't ask to log in, you can ignore this email. Nobody can log in without this code.</p>
    `),
  });

  return true;
}

export type VerifyResult = "ok" | "invalid" | "expired" | "too_many";

export async function verifyLoginOtp(userId: string, code: unknown): Promise<VerifyResult> {
  const record = await prisma.loginOtp.findFirst({
    where: { userId, ...NOT_USED },
    orderBy: { createdAt: "desc" },
  });

  if (!record) return "expired";
  if (record.expiresAt < new Date()) return "expired";
  if (record.attempts >= MAX_ATTEMPTS) return "too_many";

  const clean = typeof code === "string" ? code.replace(/\D/g, "") : "";
  const expected = Buffer.from(record.codeHash, "hex");
  const given = Buffer.from(hashCode(userId, clean), "hex");
  const matches = clean.length === 6 && crypto.timingSafeEqual(expected, given);

  if (!matches) {
    const attempts = record.attempts + 1;
    await prisma.loginOtp.update({
      where: { id: record.id },
      data: { attempts, ...(attempts >= MAX_ATTEMPTS ? { usedAt: new Date() } : {}) },
    });
    return attempts >= MAX_ATTEMPTS ? "too_many" : "invalid";
  }

  // Single use: mark it used in the same step that accepts it. The `usedAt:
  // null` condition means two simultaneous requests can't both log in.
  const claimed = await prisma.loginOtp.updateMany({
    where: { id: record.id, ...NOT_USED },
    data: { usedAt: new Date() },
  });

  return claimed.count === 1 ? "ok" : "expired";
}
