// Equipment constants and helpers safe for both client and server code.

export const FACULTY_HEAD_ROLE = "Faculty Head";
export const FACULTY_ROLE = "Faculty";

export const EQUIPMENT_HEAD_ROLE = "Equipment Head";

// Every request needs a President's approval AND the approval of whoever
// was picked under "Approval by" (one approval if the pick is a President).
// Either of them can reject.
export const PRESIDENT_ROLE = "President";

type ApprovalState = {
  approverId?: string | null;
  approverRole?: string | null;
  approverApprovedAt?: string | Date | null;
  presidentApprovedById?: string | null;
};

// The picked approver's own approval is needed (not just a President's).
export function needsApproverApproval(checkout: ApprovalState) {
  return !!checkout.approverId && checkout.approverRole !== PRESIDENT_ROLE;
}

export function isFullyApproved(checkout: ApprovalState) {
  return !!checkout.presidentApprovedById && (!needsApproverApproval(checkout) || !!checkout.approverApprovedAt);
}

// May approve or reject this request at all.
export function canApproveCheckout(viewer: { id: string; clubRole: string }, checkout: ApprovalState) {
  return viewer.clubRole === PRESIDENT_ROLE || (!!checkout.approverId && checkout.approverId === viewer.id);
}

// Still has an approval of their own to give on this request.
export function awaitsMyApproval(viewer: { id: string; clubRole: string }, checkout: ApprovalState) {
  if (viewer.clubRole === PRESIDENT_ROLE && !checkout.presidentApprovedById) return true;
  return needsApproverApproval(checkout) && checkout.approverId === viewer.id && !checkout.approverApprovedAt;
}

// Order the "Approval by" list: President first, then the heads, then teams.
export const APPROVER_ROLE_ORDER = [
  "President",
  "Equipment Head",
  "Logistics Head",
  "Event Head",
  "Treasurer",
  "Finance Head",
  "Marketing Head",
  "Visual Team Head",
  "Guides",
  "Logistics Team",
  "Event Team",
  "Finance Team",
  "Marketing Team",
  "Visual Team",
  "Web & Tech Team",
];

// Besides the President and the Equipment Head, these can add/edit/remove items.
export const EQUIPMENT_INVENTORY_ROLES = new Set(["Admin", "Logistics Head", "Logistics Team"]);

export const EQUIPMENT_CATEGORIES = [
  "Tents & Shelter",
  "Ropes & Climbing",
  "Water Sports",
  "Cycling",
  "Tools & Knives",
  "Lighting",
  "Safety",
  "Bags & Storage",
  "Other",
];

export type CheckoutStatus = "PENDING" | "APPROVED" | "REJECTED" | "RETURNED" | "CANCELLED";

// Form dates are plain "YYYY-MM-DD" — pin them to midnight in India so the
// stored day never shifts by one depending on the server's timezone.
export function parseEquipmentDate(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00+05:30`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toDateInputValue(value: string | Date) {
  return new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export function formatEquipmentDate(value: string | Date) {
  return new Date(value).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// Out past the end of its return day.
export function isOverdue(checkout: { status: string; returnDate: string | Date }, now = Date.now()) {
  return (
    checkout.status === "APPROVED" &&
    new Date(checkout.returnDate).getTime() + 24 * 60 * 60 * 1000 <= now
  );
}

// Whole days until (positive) or past (negative) the return day, in India time.
export function daysUntilReturn(returnDate: string | Date, now = new Date()) {
  const today = new Date(`${toDateInputValue(now)}T00:00:00+05:30`).getTime();
  const due = new Date(`${toDateInputValue(returnDate)}T00:00:00+05:30`).getTime();
  return Math.round((due - today) / (24 * 60 * 60 * 1000));
}
