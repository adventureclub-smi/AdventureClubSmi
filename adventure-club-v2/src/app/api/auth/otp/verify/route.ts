import { NextResponse } from "next/server";
import { createToken } from "@/lib/auth";
import { findUserByIdentifier, verifyLoginOtp } from "@/lib/login-otp";

const MESSAGES = {
  invalid: "That code isn't right. Check the email and try again.",
  expired: "This code has expired or was already used. Ask for a new one.",
  too_many: "Too many wrong tries. Ask for a new code.",
} as const;

export async function POST(req: Request) {
  try {
    const { identifier, code, rememberMe } = await req.json();

    const user = await findUserByIdentifier(identifier);

    if (!user) {
      return NextResponse.json({ message: MESSAGES.invalid }, { status: 401 });
    }

    const result = await verifyLoginOtp(user.id, code);

    if (result !== "ok") {
      return NextResponse.json({ message: MESSAGES[result] }, { status: 401 });
    }

    // From here on identical to a password login (see /api/auth/login).
    const token = createToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    const response = NextResponse.json({
      message: "Login successful!",
      user: {
        id: user.id,
        clubId: user.clubId,
        fullName: user.fullName,
        email: user.email,
        phoneNumber: user.phoneNumber,
        institution: user.institution,
        department: user.department,
        year: user.year,
        role: user.role,
        clubRole: user.clubRole,
      },
    });

    response.cookies.set("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      ...(rememberMe === false ? {} : { maxAge: 60 * 60 * 24 * 7 }),
      path: "/",
    });

    return response;
  } catch (error) {
    console.error(error);
    return NextResponse.json({ message: "Server error." }, { status: 500 });
  }
}
