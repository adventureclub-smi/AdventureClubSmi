// Server-side gate for the student payment page and payment-proof submit.
//
// Approval emails carry a direct "Pay" link, so the page can't rely on the
// dashboard hiding the button: if an admin approves someone by mistake and
// moves them back to Waiting, that old link must stop working. Every check
// here reads the registration fresh from the database at request time.

type PaymentLeg = "INITIAL" | "SECOND" | "FINAL";

type RegistrationForPayment = {
  userId: string | null;
  status: string;
  initialPaymentPaid: boolean;
  secondPaymentUnlocked: boolean;
  secondPaymentPaid: boolean;
  finalPaymentUnlocked: boolean;
  finalPaymentPaid: boolean;
  finalPaymentNoShow?: boolean | null;
};

type Viewer = { id: string; role: string } | null;

// A member's registration can only be paid for by that member (or an
// admin). Guest registrations have no account to log in with, so they're
// left open — they only get a link if an admin shares one.
export function canAccessRegistrationPayment(registration: RegistrationForPayment, viewer: Viewer) {
  if (!registration.userId) return true;
  if (!viewer) return false;
  return viewer.role === "admin" || viewer.id === registration.userId;
}

// null when this leg can be paid right now, otherwise the message to show.
export function paymentBlockReason(registration: RegistrationForPayment, leg: PaymentLeg): string | null {
  const status = registration.status;

  if (status === "WAITING" || status === "WAITLIST") {
    return "Your registration is waiting for approval, so payment isn't open. Please don't pay until it's approved; you'll get an email when it is.";
  }
  if (status === "REJECTED" || status === "TIMED_OUT") {
    return "This registration is no longer active, so it can't take a payment. Contact the club if you think this is a mistake.";
  }

  if (leg === "INITIAL") {
    if (status !== "APPROVED") return "This payment isn't open right now.";
    if (registration.initialPaymentPaid) return "Your initial payment is already verified.";
    return null;
  }

  // Second/final payments can come after the trek, when attendance has
  // already moved the status to COMPLETED (or MISSED).
  if (!["APPROVED", "COMPLETED", "MISSED"].includes(status)) {
    return "This payment isn't open right now.";
  }

  if (leg === "SECOND") {
    if (registration.secondPaymentPaid) return "Your second payment is already verified.";
    if (!registration.secondPaymentUnlocked) return "The second payment hasn't been opened yet.";
    return null;
  }

  if (registration.finalPaymentPaid) return "Your final payment is already verified.";
  if (registration.finalPaymentNoShow) return "No final payment is needed for this registration.";
  if (!registration.finalPaymentUnlocked) return "The final payment hasn't been opened yet.";
  return null;
}

export function parsePaymentLeg(value: unknown): PaymentLeg {
  return value === "FINAL" ? "FINAL" : value === "SECOND" ? "SECOND" : "INITIAL";
}
