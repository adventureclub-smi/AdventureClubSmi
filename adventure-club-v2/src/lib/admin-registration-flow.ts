// The admin-side view of a registration's journey. registration-journey.ts
// answers "what should the *student* do next"; this answers the admin's
// questions instead: which step is each person on, and is that step
// waiting on me (approve, check a payment proof, confirm the WhatsApp group,
// mark attendance) or on the student (pay, sign the bond form)?
//
// Used by both the trek control centre (counts per step, "needs you now")
// and the registration drawer (one person's progress line + next step), so
// the two screens always use the same step names and the same rules.

export type FlowStepKey =
  | "request"
  | "initialPayment"
  | "whatsapp"
  | "secondPayment"
  | "bondForm"
  | "finalPayment"
  | "trekDay"
  | "certificate";

// done     - finished (or deliberately settled, e.g. paid at once)
// admin    - waiting on an admin right now
// student  - waiting on the student
// locked   - an admin has to open it when it's time (e.g. unlock final payment)
// upcoming - not reached yet
// failed   - settled the bad way (didn't pay, absent)
export type FlowStepState = "done" | "admin" | "student" | "locked" | "upcoming" | "failed";

export type FlowStep = {
  key: FlowStepKey;
  title: string;
  state: FlowStepState;
  detail: string;
};

export type FlowTrek = {
  id: string;
  price: number;
  installments: number;
  type: string;
  activityType?: string | null;
  date: string | Date;
};

export type FlowPayment = {
  type: "INITIAL" | "SECOND" | "FINAL" | string;
  status: "LOCKED" | "PENDING" | "PAID" | string;
  createdAt?: string | Date;
};

export type FlowRegistration = {
  status: string;
  initialPaymentDeadline?: string | Date | null;
  initialPaymentPaid: boolean;
  initialPaymentDidNotPay?: boolean;
  offlinePaymentCreated?: boolean;
  offlinePaymentVerified?: boolean;
  whatsappInviteSentAt?: string | Date | null;
  whatsappGroupJoined?: boolean;
  secondPaymentUnlocked?: boolean;
  secondPaymentPaid?: boolean;
  secondPaymentDidNotPay?: boolean;
  bondFormSubmitted?: boolean;
  finalPaymentUnlocked?: boolean;
  finalPaymentPaid?: boolean;
  finalPaymentDidNotPay?: boolean;
  finalPaymentPaidAtOnce?: boolean;
  finalPaymentNoShow?: boolean;
  attendanceMarked?: boolean;
  attendanceAbsent?: boolean;
  certificateIssued?: boolean;
  hiddenFromPayments?: boolean;
  payments?: FlowPayment[];
};

// Where on the trek's admin pages each step is handled. `filter` is read by
// the Payments / Registrations lists so a click lands on just those people.
export function stepHref(trek: FlowTrek, key: FlowStepKey, filter?: string): string {
  const base = `/admin/treks/${trek.id}`;
  const q = filter ? `?filter=${filter}` : "";
  const isFree = trek.price === 0;
  switch (key) {
    case "request":
      return `${base}/registrations${q}`;
    case "initialPayment":
    case "secondPayment":
    case "finalPayment":
      return `${base}/payments${q}`;
    case "whatsapp":
      return isFree ? `${base}/whatsapp` : `${base}/payments${q}`;
    case "bondForm":
      return `${base}/bond-forms`;
    case "trekDay":
      return `${base}/attendance`;
    case "certificate":
      return `${base}/certificates`;
  }
}

export function flowStepsFor(trek: FlowTrek): { key: FlowStepKey; title: string }[] {
  const isFree = trek.price === 0;
  const isWorkshop = trek.type === "WORKSHOP";
  const single = trek.installments === 1;
  const noun = isWorkshop ? (trek.activityType === "SESSION" ? "Session" : "Workshop") : "Trek";

  return [
    { key: "request", title: "Request" },
    ...(isFree ? [] : [{ key: "initialPayment" as const, title: single ? "Full payment" : "Initial payment" }]),
    { key: "whatsapp", title: "WhatsApp group" },
    ...(!isFree && trek.installments === 3 ? [{ key: "secondPayment" as const, title: "Second payment" }] : []),
    ...(!isFree && !isWorkshop ? [{ key: "bondForm" as const, title: "Bond form" }] : []),
    ...(!isFree && !single ? [{ key: "finalPayment" as const, title: "Final payment" }] : []),
    { key: "trekDay", title: `${noun} day` },
    { key: "certificate", title: "Certificate" },
  ];
}

// A student has uploaded proof for this leg and an admin hasn't checked it
// yet. Works whichever order the payment rows come in (the trek page loads
// them oldest-first, the Payments list newest-first).
export function hasPendingProof(reg: FlowRegistration, type: "INITIAL" | "SECOND" | "FINAL"): boolean {
  const rows = (reg.payments ?? []).filter((p) => p.type === type);
  if (rows.some((p) => p.status === "PAID")) return false;
  const latest = rows.reduce<FlowPayment | undefined>(
    (a, p) => (!a || (p.createdAt && a.createdAt && new Date(p.createdAt) > new Date(a.createdAt)) ? p : a),
    undefined
  );
  return latest?.status === "PENDING";
}

// People who are out of the flow entirely: never got (or gave up) a seat.
export function isOutOfFlow(reg: FlowRegistration): boolean {
  return ["REJECTED", "WAITLIST", "TIMED_OUT"].includes(reg.status);
}

export function registrationFlow(
  reg: FlowRegistration,
  trek: FlowTrek,
  now: Date = new Date()
): FlowStep[] {
  const isFree = trek.price === 0;
  const approved = ["APPROVED", "COMPLETED", "MISSED"].includes(reg.status);
  const trekDate = new Date(trek.date);
  const trekDayReached = now >= new Date(trekDate.getFullYear(), trekDate.getMonth(), trekDate.getDate());
  // Once the trek is over, unanswered requests and WhatsApp-group checks
  // stop being jobs for anyone — they'd only nag forever on old treks.
  // Unchecked payment proofs, attendance and certificates still matter.
  const trekOver = now >= new Date(trekDate.getFullYear(), trekDate.getMonth(), trekDate.getDate() + 1);
  // "Paid at once" covers the initial payment too.
  const paidAtOnce = !!(reg.finalPaymentPaid && reg.finalPaymentPaidAtOnce);
  const initialPaid = isFree || reg.initialPaymentPaid || !!reg.offlinePaymentVerified || paidAtOnce;

  const steps: FlowStep[] = [];

  for (const { key, title } of flowStepsFor(trek)) {
    let state: FlowStepState = "upcoming";
    let detail = "";

    switch (key) {
      case "request":
        if (reg.status === "WAITING")
          [state, detail] = trekOver ? ["failed", "Never approved"] : ["admin", "Approve or reject"];
        else if (reg.status === "WAITLIST") [state, detail] = ["failed", "Waitlisted"];
        else if (reg.status === "REJECTED") [state, detail] = ["failed", "Rejected"];
        else if (reg.status === "TIMED_OUT") [state, detail] = ["failed", "Timed out (didn't pay in time)"];
        else [state, detail] = ["done", "Approved"];
        break;

      case "initialPayment":
        if (!approved) break;
        if (paidAtOnce) [state, detail] = ["done", "Paid at once"];
        else if (reg.initialPaymentPaid || reg.offlinePaymentVerified) [state, detail] = ["done", "Paid"];
        else if (reg.initialPaymentDidNotPay) [state, detail] = ["failed", "Didn't pay"];
        else if (hasPendingProof(reg, "INITIAL") || reg.offlinePaymentCreated)
          [state, detail] = ["admin", "Check payment proof"];
        else if (reg.initialPaymentDeadline && now > new Date(reg.initialPaymentDeadline))
          [state, detail] = ["student", "Deadline passed"];
        else [state, detail] = ["student", "Waiting for them to pay"];
        break;

      case "whatsapp":
        if (!approved || !initialPaid) break;
        if (reg.whatsappGroupJoined) [state, detail] = ["done", "In the group"];
        else if (trekOver) [state, detail] = ["done", "Trek is over"];
        else if (!isFree && !reg.whatsappInviteSentAt) [state, detail] = ["admin", "Send group invite"];
        else [state, detail] = ["admin", "Confirm they joined"];
        break;

      case "secondPayment":
        if (!approved || !initialPaid) break;
        if (reg.secondPaymentPaid) [state, detail] = ["done", "Paid"];
        else if (reg.secondPaymentDidNotPay) [state, detail] = ["failed", "Didn't pay"];
        else if (hasPendingProof(reg, "SECOND")) [state, detail] = ["admin", "Check payment proof"];
        else if (!reg.secondPaymentUnlocked) [state, detail] = ["locked", "Not unlocked yet"];
        else [state, detail] = ["student", "Waiting for them to pay"];
        break;

      case "bondForm":
        if (!approved || !initialPaid) break;
        [state, detail] = reg.bondFormSubmitted ? ["done", "Signed"] : ["student", "Waiting for them to sign"];
        break;

      case "finalPayment":
        if (!approved || !initialPaid) break;
        if (reg.finalPaymentPaid || reg.finalPaymentPaidAtOnce) [state, detail] = ["done", "Paid"];
        else if (reg.finalPaymentNoShow) [state, detail] = ["done", "Didn't show up, not needed"];
        else if (reg.finalPaymentDidNotPay) [state, detail] = ["failed", "Didn't pay"];
        else if (hasPendingProof(reg, "FINAL")) [state, detail] = ["admin", "Check payment proof"];
        else if (!reg.finalPaymentUnlocked) [state, detail] = ["locked", "Not unlocked yet"];
        else [state, detail] = ["student", "Waiting for them to pay"];
        break;

      case "trekDay":
        if (!approved) break;
        if (reg.attendanceMarked) [state, detail] = ["done", "Present"];
        else if (reg.attendanceAbsent || reg.status === "MISSED") [state, detail] = ["failed", "Absent"];
        else if (trekDayReached) [state, detail] = ["admin", "Mark attendance"];
        else detail = "Upcoming";
        break;

      case "certificate":
        if (reg.certificateIssued) [state, detail] = ["done", "Issued"];
        else if (reg.status === "COMPLETED") [state, detail] = ["admin", "Issue certificate"];
        break;
    }

    steps.push({ key, title, state, detail });
  }

  return steps;
}

// The one thing to do next for this person, admin actions first.
export function nextStep(steps: FlowStep[]): FlowStep | null {
  return (
    steps.find((s) => s.state === "admin") ??
    steps.find((s) => s.state === "student" || s.state === "locked") ??
    null
  );
}

export type StepSummary = {
  key: FlowStepKey;
  title: string;
  done: number;
  admin: number;
  student: number;
  locked: number;
  failed: number;
  reached: number; // everyone who has got to this step (any state but upcoming)
  adminDetail: string | null; // most common admin action text at this step
  overdue: number; // initial payment deadline passed
};

export function summarizeFlow(
  regs: FlowRegistration[],
  trek: FlowTrek,
  now: Date = new Date()
): { steps: StepSummary[]; active: number; out: number; notGoing: number } {
  const order = flowStepsFor(trek);
  const sums: StepSummary[] = order.map(({ key, title }) => ({
    key,
    title,
    done: 0,
    admin: 0,
    student: 0,
    locked: 0,
    failed: 0,
    reached: 0,
    adminDetail: null,
    overdue: 0,
  }));
  const adminTexts: Record<string, Record<string, number>> = {};
  let out = 0;
  let notGoing = 0;

  for (const reg of regs) {
    if (isOutOfFlow(reg)) {
      out++;
      continue;
    }
    if (reg.hiddenFromPayments) {
      notGoing++;
      continue;
    }
    const steps = registrationFlow(reg, trek, now);
    steps.forEach((s, i) => {
      const sum = sums[i];
      if (s.state === "upcoming") return;
      sum.reached++;
      sum[s.state]++;
      if (s.state === "admin") {
        adminTexts[s.key] ??= {};
        adminTexts[s.key][s.detail] = (adminTexts[s.key][s.detail] ?? 0) + 1;
      }
      if (s.key === "initialPayment" && s.detail === "Deadline passed") sum.overdue++;
    });
  }

  for (const sum of sums) {
    const texts = adminTexts[sum.key];
    if (texts) sum.adminDetail = Object.entries(texts).sort((a, b) => b[1] - a[1])[0][0];
  }

  return { steps: sums, active: regs.length - out - notGoing, out, notGoing };
}

// Payments-list filter that shows the people behind a step's admin action.
export function paymentsFilterFor(key: FlowStepKey, state: "admin" | "student"): string | undefined {
  if (key === "initialPayment") return state === "admin" ? "initialProof" : "initialPending";
  if (key === "secondPayment") return state === "admin" ? "secondProof" : "secondPending";
  if (key === "finalPayment") return state === "admin" ? "finalProof" : "finalPending";
  if (key === "whatsapp") return "whatsappPending";
  if (key === "request") return "waiting";
  return undefined;
}
