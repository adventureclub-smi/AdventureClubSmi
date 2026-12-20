// Cost breakdown on a trek: a list of "amount · what it's for" lines plus
// what the club covers per person. Shared by the create and edit APIs.

export type TrekCostItem = { label: string; amount: number };

const MAX_ITEMS = 20;

export function parseCostBreakdown(raw: unknown): TrekCostItem[] {
  if (!Array.isArray(raw)) return [];

  return raw
    .map((item) => ({
      label: typeof item?.label === "string" ? item.label.trim().slice(0, 80) : "",
      amount: Math.round(Number(item?.amount)),
    }))
    .filter((item) => item.label && Number.isFinite(item.amount) && item.amount >= 0)
    .slice(0, MAX_ITEMS);
}

export function parseOptionalAmount(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n >= 0 ? n : null;
}
