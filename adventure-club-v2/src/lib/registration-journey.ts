import type { StatusTone } from "@/components/dashboard/shared/StatusBadge";

export type RegistrationState = "NOT_OPEN" | "OPEN" | "CLOSED";

export type TrekRegistrationWindow = {
  registrationClosedManually: boolean;
  registrationOpenedManually: boolean;
  registrationOpensAt?: string | Date | null;
  registrationClosesAt?: string | Date | null;
};

export type TrekCoreAccessWindow = TrekRegistrationWindow & {
  registrationOpenForCoreOnly?: boolean;
};

// Shared with /api/dashboard/next-trek so the two places that need "is
// registration open right now" (the hero journey card and My Treks' handful
// of registered/register/didn't-attend split) can't drift out of sync.
export function registrationStateFor(
  trek: TrekRegistrationWindow,
  now: Date = new Date()
): RegistrationState {
  if (trek.registrationClosedManually) return "CLOSED";
  if (trek.registrationOpenedManually) return "OPEN";

  if (trek.registrationOpensAt && now < new Date(trek.registrationOpensAt)) {
    return "NOT_OPEN";
  }

  if (trek.registrationClosesAt && now > new Date(trek.registrationClosesAt)) {
    return "CLOSED";
  }

  return "OPEN";
}

// The admin's "Open for Core Members" toggle layers on top of the normal
// state rather than replacing it — a core-team viewer sees OPEN even while
// the trek is still NOT_OPEN/CLOSED for everyone else. Takes an
// already-computed boolean (rather than a clubRole + isCoreTeamRole call)
// so this file doesn't need to depend on core-team-roles.ts.
export function registrationStateForViewer(
  trek: TrekCoreAccessWindow,
  isCoreTeamMember: boolean,
  now: Date = new Date()
): RegistrationState {
  if (trek.registrationOpenForCoreOnly && isCoreTeamMember) {
    return "OPEN";
  }

  return registrationStateFor(trek, now);
}

export type RegistrationLike = {
  id: string;
  status: string;
  // A JSON API response (e.g. /api/dashboard/next-trek) serializes this to a
  // string, but a server component passing a raw Prisma record straight to
  // a client component (e.g. TrekDetails) keeps it as a real Date — RSC's
  // serialization preserves Date instances, unlike JSON.stringify.
  initialPaymentDeadline?: string | Date | null;
  initialPaymentPaid: boolean;
  initialPaymentDidNotPay?: boolean;
  offlinePaymentCreated: boolean;
  offlinePaymentVerified: boolean;
  secondPaymentUnlocked?: boolean;
  secondPaymentPaid?: boolean;
  secondPaymentDidNotPay?: boolean;
  bondFormSubmitted: boolean;
  attendanceMarked: boolean;
  attendanceAbsent?: boolean;
  finalPaymentUnlocked: boolean;
  finalPaymentPaid: boolean;
  finalPaymentDidNotPay?: boolean;
  finalPaymentPaidAtOnce?: boolean;
  finalPaymentNoShow?: boolean;
  certificateIssued: boolean;
  trek?: {
    tripCentrePublished?: boolean;
    installments?: number;
    type?: string;
    price?: number;
    activityType?: string;
  };
};

export type JourneyStep = {
  key:
    | "registration"
    | "approval"
    | "initialPayment"
    | "secondPayment"
    | "bondForm"
    | "tripCentre"
    | "finalPayment"
    | "attendance"
    | "certificate"
    | "completed";
  title: string;
  subtitle: string;
  done: boolean;
  current: boolean;
};

export type JourneyBadge = {
  text: string;
  tone: "waiting" | "approved" | "open" | "rejected" | "waitlist" | "success";
};

export type JourneyAction = {
  text: string;
  href: string | null;
  variant:
    | "register"
    | "pay"
    | "secondPay"
    | "tripCentre"
    | "finalPay"
    | "certificate"
    | "disabled";
};

export function getJourneySteps(
  registration: RegistrationLike | null,
  registrationState?: RegistrationState,
  // Falls back to the trek itself (NextTrekCard already has it from the
  // dashboard's "upcoming treks" list) when there's no registration yet —
  // without this, a student viewing a free workshop's journey *before*
  // registering sees the full paid-trek roadmap (Bond Form, Initial/Final
  // Payment) because registration?.trek is the only other place isFree/
  // isWorkshop below could otherwise read type/price from.
  fallbackTrek?: { type?: string; price?: number }
): JourneyStep[] {
  const trekInfo = registration?.trek ?? fallbackTrek;

  const isSingleInstallment = registration?.trek?.installments === 1;
  const hasSecondInstallment = registration?.trek?.installments === 3;

  // A free trek/workshop (price 0) has nothing to collect, so the payment
  // step(s) would just sit there permanently "Pending" with nothing to ever
  // do about it — distinct from isWorkshop below, since a free *trek* still
  // needs this check (not every free entry is a workshop) while a *paid*
  // workshop still genuinely has something to pay.
  const isFree = trekInfo?.price === 0;

  // Workshops/sessions are on-campus and low-risk — no liability waiver to
  // sign, regardless of whether this particular one charges a fee.
  const isWorkshop = trekInfo?.type === "WORKSHOP";

  const steps: Omit<JourneyStep, "current">[] = [
    {
      key: "registration",
      title: "Registration",
      done: !!registration,
      subtitle: registration
        ? "Successfully Registered"
        : registrationState === "NOT_OPEN"
        ? "Opens Soon"
        : registrationState === "CLOSED"
        ? "Closed"
        : "Open",
    },
    {
      key: "approval",
      title: "Approval",
      done:
        registration?.status === "APPROVED" ||
        registration?.status === "COMPLETED" ||
        registration?.status === "MISSED",
      subtitle:
        registration?.status === "WAITING"
          ? "Waiting for Admin"
          : registration?.status === "APPROVED"
          ? "Approved"
          : "Pending",
    },
    ...(isFree
      ? []
      : [
          {
            key: "initialPayment" as const,
            title: isSingleInstallment ? "Full Payment" : "Initial Payment",
            done: !!(
              registration?.initialPaymentPaid ||
              registration?.offlinePaymentVerified
            ),
            subtitle:
              registration?.initialPaymentPaid ||
              registration?.offlinePaymentVerified
                ? "Verified"
                : registration?.offlinePaymentCreated
                ? "Verification Pending"
                : "Pending",
          },
        ]),
    // Only for a 3-installment trek — sits between Initial and the rest of
    // the journey, mirroring how Final Payment is spliced in/out below.
    ...(hasSecondInstallment && !isFree
      ? [
          {
            key: "secondPayment" as const,
            title: "Second Payment",
            done: !!registration?.secondPaymentPaid,
            subtitle: registration?.secondPaymentUnlocked
              ? registration?.secondPaymentPaid
                ? "Verified"
                : "Ready to Pay"
              : "Locked",
          },
        ]
      : []),
    ...(isWorkshop
      ? []
      : [
          {
            key: "bondForm" as const,
            title: "Bond Form",
            done: !!registration?.bondFormSubmitted,
            subtitle: registration?.bondFormSubmitted ? "Submitted" : "Pending",
          },
        ]),
    {
      key: "tripCentre",
      title: "Trip Centre",
      done: !!registration?.trek?.tripCentrePublished,
      subtitle: registration?.trek?.tripCentrePublished
        ? "Available"
        : "Waiting for Admin",
    },
    // A single-installment trek has no separate final payment — the one
    // payment above already covers it, so this step would just be a
    // redundant "done" duplicate of "Full Payment".
    ...(isSingleInstallment || isFree
      ? []
      : [
          {
            key: "finalPayment" as const,
            title: "Final Payment",
            done: !!registration?.finalPaymentPaid,
            subtitle: registration?.finalPaymentUnlocked
              ? registration?.finalPaymentPaid
                ? "Verified"
                : "Ready to Pay"
              : "Locked",
          },
        ]),
    {
      key: "attendance",
      title: "Attendance",
      done: !!registration?.attendanceMarked,
      subtitle: registration?.attendanceMarked
        ? "Present"
        : registration?.attendanceAbsent
        ? "Absent"
        : "Pending",
    },
    {
      key: "certificate",
      title: "Certificate",
      done: !!registration?.certificateIssued,
      subtitle: registration?.certificateIssued ? "Issued" : "Optional",
    },
    {
      key: "completed",
      title: "Trip Completed",
      done: registration?.status === "COMPLETED" || registration?.status === "MISSED",
      subtitle:
        registration?.status === "COMPLETED"
          ? "Adventure Completed"
          : registration?.status === "MISSED"
          ? "Trip Missed"
          : "Upcoming",
    },
  ];

  const firstPending = steps.findIndex((step) => !step.done);
  const currentIndex = firstPending === -1 ? steps.length - 1 : firstPending;

  return steps.map((step, i) => ({ ...step, current: i === currentIndex }));
}

export function getJourneyBadge(
  registration: RegistrationLike | null,
  registrationState?: RegistrationState
): JourneyBadge {
  if (!registration) {
    switch (registrationState) {
      case "NOT_OPEN":
        return { text: "Registration Opens Soon", tone: "waiting" };
      case "CLOSED":
        return { text: "Registrations Closed", tone: "rejected" };
      default:
        return { text: "Registration Open", tone: "open" };
    }
  }

  switch (registration.status) {
    case "WAITING":
      return { text: "Waiting Approval", tone: "waiting" };
    case "APPROVED":
      return { text: "Approved", tone: "approved" };
    case "WAITLIST":
      return { text: "Waitlisted", tone: "waitlist" };
    case "REJECTED":
      return { text: "Rejected", tone: "rejected" };
    case "TIMED_OUT":
      return { text: "Registration Timed Out", tone: "rejected" };
    case "COMPLETED":
      // Tone "completed" renders as a muted gray (StatusBadge.module.scss),
      // which all but disappears over a trek cover photo — "success" is the
      // same green used everywhere else for a good outcome, and reads far
      // better here.
      return { text: "Completed", tone: "success" };
    case "MISSED":
      return { text: "Trip Missed", tone: "rejected" };
    default:
      return { text: "", tone: "waiting" };
  }
}

export function getJourneyAction(
  trekId: string,
  registration: RegistrationLike | null,
  registrationState?: RegistrationState
): JourneyAction {
  if (!registration) {
    if (registrationState === "NOT_OPEN") {
      return {
        text: "Registration Opens Soon",
        href: null,
        variant: "disabled",
      };
    }

    if (registrationState === "CLOSED") {
      return {
        text: "Registrations Closed",
        href: null,
        variant: "disabled",
      };
    }

    return { text: "Register Now", href: `/treks/${trekId}`, variant: "register" };
  }

  if (registration.status === "WAITING") {
    return { text: "Waiting for Approval", href: null, variant: "disabled" };
  }

  if (registration.status === "REJECTED") {
    return { text: "Registration Rejected", href: null, variant: "disabled" };
  }

  if (registration.status === "TIMED_OUT") {
    return { text: "Registration Timed Out", href: null, variant: "disabled" };
  }

  const isSingleInstallment = registration.trek?.installments === 1;
  const hasSecondInstallment = registration.trek?.installments === 3;
  const isWorkshop = registration.trek?.type === "WORKSHOP";
  const workshopNoun = registration.trek?.activityType === "SESSION" ? "Session" : "Workshop";

  if (
    registration.status === "APPROVED" &&
    registration.offlinePaymentCreated &&
    !registration.offlinePaymentVerified
  ) {
    // Whichever leg is currently "in flight" — offlinePaymentCreated/
    // Verified are shared flags reused across every installment (see
    // payments/verify's comment), so the pending one is whichever hasn't
    // been marked paid yet, in journey order.
    const pendingLabel = isSingleInstallment
      ? "Payment"
      : !registration.initialPaymentPaid
      ? "Initial Payment"
      : hasSecondInstallment && !registration.secondPaymentPaid
      ? "Second Payment"
      : "Final Payment";

    return {
      text: `Waiting for ${pendingLabel} Verification`,
      href: null,
      variant: "disabled",
    };
  }

  if (
    registration.status === "APPROVED" &&
    !registration.initialPaymentPaid &&
    !registration.offlinePaymentCreated
  ) {
    return {
      text: isSingleInstallment ? "Pay Full Payment" : "Pay Initial Payment",
      href: `/student/payments/${registration.id}`,
      variant: "pay",
    };
  }

  // A 3-installment trek's second leg takes priority over trip centre —
  // same idea as the final-payment gate below, just earlier in the journey.
  if (
    hasSecondInstallment &&
    registration.initialPaymentPaid &&
    registration.secondPaymentUnlocked &&
    !registration.secondPaymentPaid
  ) {
    return {
      text: "Pay Second Payment",
      href: `/student/payments/${registration.id}?type=SECOND`,
      variant: "secondPay",
    };
  }

  // A single-installment trek's one payment auto-completes the final-payment
  // flags too (see the payments/verify and payments/offline routes), so
  // there's no separate final-payment leg to gate this on — trip centre
  // stays the focus straight through to attendance being marked.
  if (
    registration.initialPaymentPaid &&
    (isSingleInstallment ? !registration.attendanceMarked : !registration.finalPaymentUnlocked)
  ) {
    if (registration.trek?.tripCentrePublished) {
      return {
        text: "Open Trip Centre",
        href: `/student/trip-centre/${registration.id}`,
        variant: "tripCentre",
      };
    }

    return {
      text: "Waiting for Trip Centre",
      href: null,
      variant: "disabled",
    };
  }

  if (registration.finalPaymentUnlocked && !registration.finalPaymentPaid) {
    return {
      text: "Pay Final Payment",
      href: `/student/payments/${registration.id}?type=FINAL`,
      variant: "finalPay",
    };
  }

  if (registration.status === "MISSED") {
    return { text: "Trip Missed", href: null, variant: "disabled" };
  }

  if (registration.status === "COMPLETED" && registration.certificateIssued) {
    return {
      text: "Download Certificate",
      href: "/dashboard/certificates",
      variant: "certificate",
    };
  }

  if (registration.status === "COMPLETED") {
    return { text: "Trip Completed", href: null, variant: "disabled" };
  }

  if (registration.finalPaymentPaid && !registration.attendanceMarked) {
    return {
      text: isWorkshop ? `Waiting for ${workshopNoun} Day` : "Waiting for Trek Day",
      href: null,
      variant: "disabled",
    };
  }

  if (registration.finalPaymentPaid && registration.attendanceMarked) {
    return {
      text: isWorkshop ? `Awaiting ${workshopNoun} Completion` : "Awaiting Trek Completion",
      href: null,
      variant: "disabled",
    };
  }

  if (registration.certificateIssued) {
    return {
      text: "Download Certificate",
      href: "/dashboard/certificates",
      variant: "certificate",
    };
  }

  return {
    text: isWorkshop ? `View ${workshopNoun}` : "View Trek",
    href: `/dashboard/trip-centre/${trekId}`,
    variant: "tripCentre",
  };
}

export type PaymentInfo = {
  type: "INITIAL" | "SECOND" | "FINAL";
  amount: number;
  status: "LOCKED" | "PENDING" | "PAID";
  paidAt?: string | null;
  displayOverride?: string | null;
};

export type PaymentRow = {
  label: string;
  amount: number;
  text: string;
  tone: StatusTone;
  paidAt?: string | null;
  displayOverride?: string | null;
};

export type PaymentRegistrationLike = RegistrationLike & {
  payments: PaymentInfo[];
  trek?: {
    initialPayment: number;
    secondPayment?: number;
    finalPayment: number;
    tripCentrePublished?: boolean;
    installments?: number;
  };
};

export function getPaymentBadge(
  reg: PaymentRegistrationLike
): { text: string; tone: StatusTone } {
  if (reg.finalPaymentPaid) return { text: "Fully Paid", tone: "success" };
  if (reg.finalPaymentNoShow) return { text: "Didn't Attend", tone: "neutral" };
  if (reg.finalPaymentDidNotPay) return { text: "Didn't Pay", tone: "danger" };
  if (reg.finalPaymentUnlocked) return { text: "Final Payment Due", tone: "waiting" };
  if (reg.secondPaymentPaid) return { text: "Second Paid", tone: "success" };
  if (reg.secondPaymentDidNotPay) return { text: "Didn't Pay", tone: "danger" };
  if (reg.secondPaymentUnlocked) return { text: "Second Payment Due", tone: "waiting" };
  if (reg.initialPaymentPaid) return { text: "Initial Paid", tone: "success" };
  if (reg.initialPaymentDidNotPay) return { text: "Didn't Pay", tone: "danger" };
  if (reg.offlinePaymentCreated) return { text: "Verification Pending", tone: "waiting" };
  return { text: "Payment Pending", tone: "neutral" };
}

// A registration can end up with more than one Payment row of the same
// type — e.g. a first proof submission left PENDING, then a resubmission
// that actually got verified. /api/admin/payments/verify only ever flips
// the most recently created row for that type, so a stale older PENDING
// row can otherwise outrank the real PAID one here and show "Verification
// Pending" even though the registration's own finalPaymentPaid/
// initialPaymentPaid flag (and the badge next to it) already say Paid.
function latestRelevantPayment(
  payments: PaymentInfo[],
  type: "INITIAL" | "SECOND" | "FINAL"
): PaymentInfo | undefined {
  const matches = payments.filter((p) => p.type === type);
  return matches.find((p) => p.status === "PAID") ?? matches[matches.length - 1];
}

export function getPaymentRows(reg: PaymentRegistrationLike): PaymentRow[] {
  const isSingleInstallment = reg.trek?.installments === 1;
  const hasSecondInstallment = reg.trek?.installments === 3;
  const initialLabel = isSingleInstallment ? "Full Payment" : "Initial Payment";

  const initial = latestRelevantPayment(reg.payments, "INITIAL");
  const second = latestRelevantPayment(reg.payments, "SECOND");
  const final = latestRelevantPayment(reg.payments, "FINAL");

  const rows: PaymentRow[] = [
    initial?.status === "PAID"
      ? {
          label: initialLabel,
          amount: initial.amount,
          text: "Paid & Verified",
          tone: "success",
          paidAt: initial.paidAt,
          displayOverride: initial.displayOverride,
        }
      : initial?.status === "PENDING"
      ? {
          label: initialLabel,
          amount: initial.amount,
          text: "Verification Pending",
          tone: "waiting",
        }
      : reg.initialPaymentDidNotPay
      ? {
          label: initialLabel,
          amount: reg.trek?.initialPayment ?? 0,
          text: "Didn't Pay",
          tone: "danger",
        }
      : {
          label: initialLabel,
          amount: reg.trek?.initialPayment ?? 0,
          text: "Not Paid Yet",
          tone: "neutral",
        },
  ];

  if (hasSecondInstallment && (reg.secondPaymentUnlocked || second)) {
    rows.push(
      second?.status === "PAID"
        ? {
            label: "Second Payment",
            amount: second.amount,
            text: "Paid & Verified",
            tone: "success",
            paidAt: second.paidAt,
            displayOverride: second.displayOverride,
          }
        : second?.status === "PENDING"
        ? {
            label: "Second Payment",
            amount: second.amount,
            text: "Verification Pending",
            tone: "waiting",
          }
        : reg.secondPaymentDidNotPay
        ? {
            label: "Second Payment",
            amount: reg.trek?.secondPayment ?? 0,
            text: "Didn't Pay",
            tone: "danger",
          }
        : {
            label: "Second Payment",
            amount: reg.trek?.secondPayment ?? 0,
            text: "Not Paid Yet",
            tone: "neutral",
          }
    );
  }

  if (!isSingleInstallment && (reg.finalPaymentUnlocked || final || reg.finalPaymentNoShow)) {
    rows.push(
      final?.status === "PAID"
        ? {
            label: "Final Payment",
            amount: final.amount,
            text: "Paid & Verified",
            tone: "success",
            paidAt: final.paidAt,
            displayOverride: final.displayOverride,
          }
        : final?.status === "PENDING"
        ? {
            label: "Final Payment",
            amount: final.amount,
            text: "Verification Pending",
            tone: "waiting",
          }
        : reg.finalPaymentPaidAtOnce
        ? {
            label: "Final Payment",
            amount: 0,
            text: "Paid At Once",
            tone: "success",
          }
        : reg.finalPaymentNoShow
        ? {
            label: "Final Payment",
            amount: 0,
            text: "Not Needed (Didn't Attend)",
            tone: "neutral",
          }
        : reg.finalPaymentDidNotPay
        ? {
            label: "Final Payment",
            amount: reg.trek?.finalPayment ?? 0,
            text: "Didn't Pay",
            tone: "danger",
          }
        : {
            label: "Final Payment",
            amount: reg.trek?.finalPayment ?? 0,
            text: "Not Paid Yet",
            tone: "neutral",
          }
    );
  }

  return rows;
}
