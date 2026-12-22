// Equipment constants and helpers safe for both client and server code.

export const FACULTY_HEAD_ROLE = "Faculty Head";
export const FACULTY_ROLE = "Faculty";

// Heads who approve taking gear out of the store.
export const EQUIPMENT_APPROVER_ROLES = new Set(["Admin", "President", "Logistics Head"]);

// Besides the approvers, the logistics team can add/edit/remove items.
export const EQUIPMENT_INVENTORY_ROLES = new Set(["Logistics Team"]);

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
