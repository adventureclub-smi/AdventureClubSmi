import { NextResponse } from "next/server";
import { createAndSendLoginOtp, findUserByIdentifier } from "@/lib/login-otp";

// Same answer whether or not the account exists, so this can't be used to
// find out who is registered.
const GENERIC_MESSAGE =
  "If an account exists, we've emailed a 6-digit code to the email address on it.";

export async function POST(req: Request) {
  try {
    const { identifier } = await req.json();

    if (typeof identifier !== "string" || !identifier.trim()) {
      return NextResponse.json({ message: "Enter your email, phone number or NAVIRA ID." }, { status: 400 });
    }

    const user = await findUserByIdentifier(identifier);

    if (user) {
      try {
        const sent = await createAndSendLoginOtp(user);
        if (!sent) {
          return NextResponse.json(
            { message: "A code was just sent. Please wait a minute before asking for another." },
            { status: 429 }
          );
        }
      } catch (emailError) {
        console.error("Failed to send login code:", emailError);
      }
    }

    return NextResponse.json({ message: GENERIC_MESSAGE });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ message: "Something went wrong." }, { status: 500 });
  }
}
