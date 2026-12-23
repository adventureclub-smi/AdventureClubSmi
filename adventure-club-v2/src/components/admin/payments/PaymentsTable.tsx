"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { hasPendingProof } from "@/lib/admin-registration-flow";
import {
  Search,
  CheckCircle2,
  XCircle,
  Lock,
  Clock,
  Unlock,
  FlagTriangleRight,
  MessageCircle,
  Download,
  LayoutGrid,
  Table2,
  List,
  ChevronRight,
  Copy,
} from "lucide-react";
import styles from "./PaymentsTable.module.scss";
import PaymentDrawer from "./PaymentDrawer";
import { participantInstitution, type PaymentRegistration } from "./types";
import { isOtherDepartment, shortInstitution } from "@/lib/academic-options";

type Registration = PaymentRegistration;

interface Props {
  trekId: string;
}

type FilterOption =
  | "all"
  | "initialPaid"
  | "initialDidNotPay"
  | "initialPending"
  | "secondPaid"
  | "secondDidNotPay"
  | "secondPending"
  | "finalPaid"
  | "finalDidNotPay"
  | "finalPending"
  | "finalNoShow"
  | "initialProof"
  | "secondProof"
  | "finalProof"
  | "whatsappPending"
  | "otherDept"
  | "removed";

type SortOption = "nameAsc" | "nameDesc" | "orderAsc" | "orderDesc";

const FILTER_OPTIONS: { value: FilterOption; label: string }[] = [
  { value: "all", label: "All Participants" },
  { value: "initialProof", label: "Initial: Proof to check" },
  { value: "secondProof", label: "Second: Proof to check" },
  { value: "finalProof", label: "Final: Proof to check" },
  { value: "whatsappPending", label: "WhatsApp: Not in group yet" },
  { value: "otherDept", label: "Other departments" },
  { value: "initialPaid", label: "Initial: Paid" },
  { value: "initialDidNotPay", label: "Initial: Didn't Pay" },
  { value: "initialPending", label: "Initial: Pending" },
  { value: "secondPaid", label: "Second: Paid" },
  { value: "secondDidNotPay", label: "Second: Didn't Pay" },
  { value: "secondPending", label: "Second: Pending" },
  { value: "finalPaid", label: "Final: Paid" },
  { value: "finalDidNotPay", label: "Final: Didn't Pay" },
  { value: "finalPending", label: "Final: Pending" },
  { value: "finalNoShow", label: "Final: Didn't show up" },
  { value: "removed", label: "Removed from Payments" },
];

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "nameAsc", label: "Name (A–Z)" },
  { value: "nameDesc", label: "Name (Z–A)" },
  { value: "orderAsc", label: "Registration # (Low–High)" },
  { value: "orderDesc", label: "Registration # (High–Low)" },
];

// Paid in one go ("Paid at once") covers the initial installment too, and a
// verified offline payment is the initial payment — neither always sets
// initialPaymentPaid itself, so every "has the initial been paid?" check on
// this tab goes through here.
const paidAtOnce = (r: Registration) => !!(r.finalPaymentPaid && r.finalPaymentPaidAtOnce);
function initialDone(r: Registration) {
  return r.initialPaymentPaid || !!r.offlinePaymentVerified || paidAtOnce(r);
}

// Single source of truth for a payment leg's text label — used by the
// table view and the Excel export below, so neither can drift out of
// sync with what the card view already shows for the same registration.
function paymentStatusText(
  registration: Registration,
  type: "initial" | "second" | "final"
): string {
  if (type === "initial") {
    if (paidAtOnce(registration)) return "Paid At Once";
    if (initialDone(registration)) return "Paid";
    if (registration.initialPaymentDidNotPay) return "Didn't Pay";
    return "Pending";
  }

  if (type === "second") {
    const second = registration.payments?.find((p) => p.type === "SECOND");
    if (registration.secondPaymentPaid) return "Paid";
    if (paidAtOnce(registration)) return "Paid At Once";
    if (registration.secondPaymentDidNotPay) return "Didn't Pay";
    if (second?.status === "PENDING") return "Waiting Verification";
    if (registration.secondPaymentUnlocked) return "Unlocked";
    return "Locked";
  }

  const final = registration.payments?.find((p) => p.type === "FINAL");
  if (registration.finalPaymentPaid) {
    return registration.finalPaymentPaidAtOnce ? "Paid At Once" : "Paid";
  }
  if (registration.finalPaymentNoShow) return "Didn't Show Up";
  if (registration.finalPaymentDidNotPay) return "Didn't Pay";
  if (final?.status === "PENDING") return "Waiting Verification";
  if (registration.finalPaymentUnlocked) return "Unlocked";
  return "Locked";
}

function yearRank(year: string) {
  const n = parseInt(year.replace(/\D+/g, " ").trim(), 10);
  return Number.isFinite(n) ? n : 99;
}

// The "copy contacts" lists: who still owes which payment. Rejected people
// and anyone removed from payments are left out; so is anyone marked
// "didn't show up" from the final-payment lists.
type CopyList = "initial" | "final" | "both";

function owesFinal(r: Registration) {
  return !r.finalPaymentPaid && !r.finalPaymentNoShow;
}

function inCopyList(r: Registration, list: CopyList) {
  if (r.hiddenFromPayments || r.status === "REJECTED") return false;
  if (list === "initial") return !initialDone(r);
  if (list === "final") return initialDone(r) && owesFinal(r);
  return !initialDone(r) && owesFinal(r);
}

const COPY_LIST_LABEL: Record<CopyList, string> = {
  initial: "Initial not paid",
  final: "Paid initial, final not paid",
  both: "Initial and final both not paid",
};

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers / non-secure contexts: fall back to a hidden textarea.
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

// Roll numbers and phone numbers are long digit-only strings — Excel's CSV
// importer auto-detects any such cell as a number and switches it to
// scientific notation (e.g. "251530130002" -> "2.52E+11"), silently
// mangling the actual value. Wrapping it as ="12345" forces Excel to
// evaluate it as a formula producing literal text instead of a number,
// the standard workaround since plain CSV has no per-cell type metadata.
function excelTextCell(value: string): string {
  return `="${value.replace(/"/g, '""')}"`;
}

// registration.paymentAmount is a single shared field that every offline
// record / proof submission overwrites unconditionally (see
// /api/admin/payments/offline and /api/student/payment/proof) — it's
// whichever leg was recorded most recently, not a running total. The real
// total paid so far is the sum of every payment row that's actually PAID.
function totalPaidAmount(registration: Registration): number {
  if (!registration.payments) return registration.paymentAmount ?? 0;

  return registration.payments
    .filter((p) => p.status === "PAID")
    .reduce((sum, p) => sum + p.amount, 0);
}

type PaymentStage = "none" | "initial" | "second" | "final";

// How far along the installment chain this registration has actually
// gotten — used to color-code the row/card. finalPaymentPaid is checked
// first rather than gated behind !isSingleInstallment: a single-installment
// trek's one payment auto-completes finalPaymentPaid too (see
// /api/admin/payments/verify and /offline), so this one check already
// correctly reads as "fully paid" for every trek type without needing to
// special-case installment count here.
function paymentStage(registration: Registration): PaymentStage {
  if (registration.finalPaymentPaid) return "final";
  if (registration.secondPaymentPaid) return "second";
  if (initialDone(registration)) return "initial";
  return "none";
}

// Short chip text for the phone-friendly list view.
function chipTone(text: string): "ok" | "wait" | "bad" | "off" {
  if (text.startsWith("Paid")) return "ok";
  if (text === "Didn't Pay" || text === "Pending") return "bad";
  if (text === "Locked" || text === "Didn't Show Up") return "off";
  return "wait";
}

const CHIP_TEXT: Record<string, string> = {
  "Waiting Verification": "Check proof",
  "Paid At Once": "Paid at once",
};

const STAGE_CLASS: Record<PaymentStage, string> = {
  none: "stageNone",
  initial: "stageInitial",
  second: "stageSecond",
  final: "stageFinal",
};

// Blue tag for students from outside SMI (no club cover, different cost).
function OtherDeptTag({ registration }: { registration: Registration }) {
  const inst = participantInstitution(registration);
  if (!isOtherDepartment(inst)) return null;
  return (
    <span className={styles.otherDeptTag} title={inst ?? undefined}>
      {shortInstitution(inst)}
    </span>
  );
}

export default function PaymentsTable({ trekId }: Props) {
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [trekStatus, setTrekStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  // The trek control centre links here with ?filter=<option> so a click
  // lands on just the people behind that step.
  const searchParams = useSearchParams();
  const [filterBy, setFilterBy] = useState<FilterOption>(() => {
    const wanted = searchParams.get("filter");
    return FILTER_OPTIONS.some((o) => o.value === wanted) ? (wanted as FilterOption) : "all";
  });
  const [sortBy, setSortBy] = useState<SortOption>("nameAsc");
  const [viewMode, setViewMode] = useState<"list" | "cards" | "table">("list");
  const [selected, setSelected] = useState<Registration | null>(null);
  const [unlockingAll, setUnlockingAll] = useState(false);
  const [unlockStatus, setUnlockStatus] = useState("");
  const [completingTrek, setCompletingTrek] = useState(false);
  const [completeStatus, setCompleteStatus] = useState("");
  const [sendingInviteId, setSendingInviteId] = useState<string | null>(null);
  const [togglingGroupId, setTogglingGroupId] = useState<string | null>(null);
  const [copiedList, setCopiedList] = useState<CopyList | null>(null);

  async function fetchPayments() {
    try {
      const res = await fetch(`/api/admin/payments/${trekId}`);
      const data = await res.json();
      setRegistrations(Array.isArray(data.registrations) ? data.registrations : []);
      setTrekStatus(data.trekStatus ?? null);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const res = await fetch(`/api/admin/payments/${trekId}`);
        const data = await res.json();
        if (active) {
          setRegistrations(Array.isArray(data.registrations) ? data.registrations : []);
          setTrekStatus(data.trekStatus ?? null);
        }
      } catch (error) {
        console.error(error);
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [trekId]);

  async function toggleBondForm(registrationId: string, current: boolean) {
    try {
      await fetch(`/api/admin/bond-form/${registrationId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bondFormSubmitted: !current }),
      });

      fetchPayments();
    } catch (err) {
      console.error(err);
    }
  }

  async function sendWhatsappInvite(registrationId: string) {
    setSendingInviteId(registrationId);

    try {
      const res = await fetch(`/api/admin/registrations/${registrationId}/resend-whatsapp-invite`, {
        method: "POST",
      });

      const data = await res.json();

      if (!res.ok) {
        alert(data.message || "Failed to send WhatsApp invite.");
        return;
      }

      fetchPayments();
    } catch (err) {
      console.error(err);
      alert("Something went wrong.");
    } finally {
      setSendingInviteId(null);
    }
  }

  async function toggleWhatsappGroup(registrationId: string, current: boolean) {
    setTogglingGroupId(registrationId);

    try {
      await fetch(`/api/admin/registrations/${registrationId}/whatsapp-group-joined`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ joined: !current }),
      });

      fetchPayments();
    } catch (err) {
      console.error(err);
      alert("Something went wrong.");
    } finally {
      setTogglingGroupId(null);
    }
  }

  async function handleUnlockAll(type?: "SECOND") {
    const confirmUnlock = confirm(
      type === "SECOND"
        ? "Unlock second payment for every approved participant on this trek — including anyone who hasn't finished paying Initial yet?"
        : "Unlock final payment for every participant who has completed their initial payment on this trek?"
    );

    if (!confirmUnlock) return;

    setUnlockingAll(true);
    setUnlockStatus("");

    try {
      const res = await fetch("/api/admin/payments/unlock-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trekId, type }),
      });

      const data = await res.json();

      setUnlockStatus(data.message || "Done.");
      fetchPayments();
    } finally {
      setUnlockingAll(false);
    }
  }

  const isSingleInstallment = registrations[0]?.trek?.installments === 1;
  const hasSecondInstallment = registrations[0]?.trek?.installments === 3;

  // What the legend shows, and which stages actually apply to this trek's
  // installment structure — a single-installment trek's one payment
  // completes everything at once, so "Paid Initial" as its own stage never
  // happens there and would be a confusing, unused legend entry.
  const stageLegend: { stage: PaymentStage; label: string }[] = [
    { stage: "none", label: "Not Paid" },
    ...(isSingleInstallment ? [] : [{ stage: "initial" as const, label: "Paid Initial" }]),
    ...(hasSecondInstallment ? [{ stage: "second" as const, label: "Paid Second" }] : []),
    { stage: "final", label: isSingleInstallment ? "Fully Paid" : "Fully Paid (Final)" },
  ];

  // Same population the legend's colors are drawn from — removed-from-
  // payments registrations don't show as any color anywhere else, so they're
  // left out of these counts too.
  const stageCounts = useMemo(() => {
    const counts: Record<PaymentStage, number> = { none: 0, initial: 0, second: 0, final: 0 };

    for (const registration of registrations) {
      if (registration.hiddenFromPayments) continue;
      counts[paymentStage(registration)]++;
    }

    return counts;
  }, [registrations]);

  // registrations.some(...) alone is always false on a trek with zero
  // registrations, no matter what the trek's own status actually is — so
  // that case falls back to trekStatus, which the API now sends directly.
  const trekCompleted =
    trekStatus === "Completed" ||
    registrations.some((r) => r.status === "COMPLETED" || r.status === "MISSED");

  async function handleCompleteTrek() {
    const confirmComplete = confirm(
      trekCompleted
        ? "Undo trek completion? Every completed/missed participant on this trek reverts to Approved."
        : "Mark this trek as completed? Participants marked present will show as Trip Completed, everyone else as Trip Missed. You can undo this anytime."
    );

    if (!confirmComplete) return;

    setCompletingTrek(true);
    setCompleteStatus("");

    try {
      const res = await fetch("/api/admin/payments/complete-trek", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trekId, undo: trekCompleted }),
      });

      const data = await res.json();

      setCompleteStatus(data.message || "Done.");
      fetchPayments();
    } finally {
      setCompletingTrek(false);
    }
  }

  // Signup order (registrations arrives ordered by createdAt from the API)
  // — only used to drive the "Registration # (Low-High/High-Low)" sort
  // options below. The number actually shown on each row is a plain 1..n
  // position in whatever's currently displayed (see the `i + 1` in each
  // view), not this — that's the Registrations page's own numbering, which
  // has nothing to do with this section.
  const registrationOrder = useMemo(() => {
    const order = new Map<string, number>();
    registrations.forEach((r, i) => order.set(r.id, i + 1));
    return order;
  }, [registrations]);

  const filtered = useMemo(() => {
    const bySearchAndFilter = registrations.filter((registration) => {
      const name = registration.user?.fullName ?? registration.guestName ?? "";
      const clubId = registration.user?.clubId ?? "";
      const phone = registration.user?.phoneNumber ?? "";

      const matchesSearch =
        name.toLowerCase().includes(search.toLowerCase()) ||
        clubId.toLowerCase().includes(search.toLowerCase()) ||
        phone.includes(search);

      if (!matchesSearch) return false;

      // Removed-from-payments registrations stay out of every other view —
      // "Removed from Payments" is the only filter that shows them.
      if (filterBy === "removed") return !!registration.hiddenFromPayments;
      if (registration.hiddenFromPayments) return false;

      switch (filterBy) {
        case "otherDept":
          return isOtherDepartment(participantInstitution(registration));
        case "initialPaid":
          return initialDone(registration);
        case "initialDidNotPay":
          return !initialDone(registration) && registration.initialPaymentDidNotPay;
        case "initialPending":
          return !initialDone(registration) && !registration.initialPaymentDidNotPay;
        case "secondPaid":
          return registration.secondPaymentPaid;
        case "secondDidNotPay":
          return !registration.secondPaymentPaid && registration.secondPaymentDidNotPay;
        case "secondPending":
          return !registration.secondPaymentPaid && !registration.secondPaymentDidNotPay;
        case "finalPaid":
          return registration.finalPaymentPaid;
        case "finalDidNotPay":
          return !registration.finalPaymentPaid && registration.finalPaymentDidNotPay;
        case "finalPending":
          return (
            !registration.finalPaymentPaid &&
            !registration.finalPaymentDidNotPay &&
            !registration.finalPaymentNoShow
          );
        case "finalNoShow":
          return !registration.finalPaymentPaid && !!registration.finalPaymentNoShow;
        // The "waiting on you" filters the trek control centre links to.
        case "initialProof":
          return !initialDone(registration) && (hasPendingProof(registration, "INITIAL") || (registration.offlinePaymentCreated && !registration.offlinePaymentVerified));
        case "secondProof":
          return hasPendingProof(registration, "SECOND");
        case "finalProof":
          return hasPendingProof(registration, "FINAL");
        case "whatsappPending":
          return initialDone(registration) && !registration.whatsappGroupJoined;
        default:
          return true;
      }
    });

    const nameOf = (r: Registration) => r.user?.fullName ?? r.guestName ?? "";

    return [...bySearchAndFilter].sort((a, b) => {
      switch (sortBy) {
        case "nameDesc":
          return nameOf(b).localeCompare(nameOf(a));
        case "orderAsc":
          return (registrationOrder.get(a.id) ?? 0) - (registrationOrder.get(b.id) ?? 0);
        case "orderDesc":
          return (registrationOrder.get(b.id) ?? 0) - (registrationOrder.get(a.id) ?? 0);
        default:
          return nameOf(a).localeCompare(nameOf(b));
      }
    });
  }, [registrations, search, filterBy, sortBy, registrationOrder]);

  // Exports exactly what's currently on screen — same search/filter/sort as
  // the cards or table above it, so "everyone shown" and "everyone in the
  // file" always match. A .csv (not a real .xlsx) since Excel opens it
  // natively either way, with no extra library needed.
  function exportToExcel() {
    const headers = [
      "Club ID",
      "#",
      "Name",
      "Roll Number",
      "Year",
      "Course",
      "Phone",
      isSingleInstallment ? "Full Payment" : "Initial Payment",
      ...(hasSecondInstallment ? ["Second Payment"] : []),
      ...(!isSingleInstallment ? ["Final Payment"] : []),
      "Amount",
      "Method",
      "Bond Form",
      "WhatsApp Invite",
      "WhatsApp Group",
      isSingleInstallment ? "Payment Notes" : "Initial Notes",
      ...(hasSecondInstallment ? ["Second Notes"] : []),
      ...(!isSingleInstallment ? ["Final Notes"] : []),
    ];

    const rows = filtered.map((registration, i) => {
      const name =
        (registration.user?.fullName ?? registration.guestName ?? "Unknown Participant") +
        (registration.hiddenFromPayments ? " (Removed)" : "");

      return [
        registration.user?.clubId ?? "-",
        String(i + 1),
        name,
        excelTextCell(registration.user?.collegeRollNumber ?? registration.guestRollNo ?? "-"),
        registration.user?.year ?? registration.guestYear ?? "-",
        registration.user?.course ?? registration.guestCourse ?? "-",
        excelTextCell(registration.user?.phoneNumber ?? registration.guestPhoneNumber ?? "-"),
        paymentStatusText(registration, "initial"),
        ...(hasSecondInstallment ? [paymentStatusText(registration, "second")] : []),
        ...(!isSingleInstallment ? [paymentStatusText(registration, "final")] : []),
        String(totalPaidAmount(registration)),
        registration.paymentMethod ?? "Not Recorded",
        registration.bondFormSubmitted ? "Submitted" : "Pending",
        registration.whatsappInviteSentAt ? "Sent" : "Not Sent",
        registration.whatsappGroupJoined ? "In Group" : "Not in Group",
        registration.initialPaymentNote ?? "",
        ...(hasSecondInstallment ? [registration.secondPaymentNote ?? ""] : []),
        ...(!isSingleInstallment ? [registration.finalPaymentNote ?? ""] : []),
      ];
    });

    // Leading ﻿ (UTF-8 BOM) so Excel doesn't mangle names with
    // accented/non-ASCII characters when it opens the file.
    const csv =
      "﻿" +
      [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `payments-${trekId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const copyCounts = useMemo(() => {
    const counts: Record<CopyList, number> = { initial: 0, final: 0, both: 0 };
    for (const r of registrations) {
      for (const list of ["initial", "final", "both"] as CopyList[]) {
        if (inCopyList(r, list)) counts[list]++;
      }
    }
    return counts;
  }, [registrations]);

  // Name, phone and year of everyone on the list, sorted by year then name,
  // as plain text ready to paste into WhatsApp.
  async function copyContacts(list: CopyList) {
    const people = registrations
      .filter((r) => inCopyList(r, list))
      .map((r) => ({
        name: (r.user?.fullName ?? r.guestName ?? "Unknown").trim(),
        phone: (r.user?.phoneNumber ?? r.guestPhoneNumber ?? "").trim() || "no phone",
        year: (r.user?.year ?? r.guestYear ?? "").trim(),
      }))
      .sort((a, b) => yearRank(a.year) - yearRank(b.year) || a.name.localeCompare(b.name));

    if (people.length === 0) {
      alert("Nobody on this list.");
      return;
    }

    const lines = people.map(
      (p, i) => `${i + 1}. ${p.name} - ${p.phone}${p.year ? ` - ${p.year}` : ""}`
    );
    const text = `${COPY_LIST_LABEL[list]} (${people.length})\n\n${lines.join("\n")}`;

    if (await copyText(text)) {
      setCopiedList(list);
      setTimeout(() => setCopiedList((c) => (c === list ? null : c)), 2000);
    } else {
      alert("Couldn't copy. Try again.");
    }
  }

  const stats = useMemo(() => {
    // Removed-from-payments registrations skip every stat here too — they're
    // meant to be out of payment tracking, not just hidden from the list.
    const visible = registrations.filter((r) => !r.hiddenFromPayments);

    const participants = visible.length;
    const initialPaid = visible.filter(initialDone).length;
    const finalPaid = visible.filter((r) => r.finalPaymentPaid).length;
    const pending = visible.filter((r) => !initialDone(r)).length;

    const collected = visible.reduce((sum, r) => sum + totalPaidAmount(r), 0);

    return { participants, initialPaid, finalPaid, pending, collected };
  }, [registrations]);

  if (loading) {
    return <div className={styles.loading}>Loading payments...</div>;
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <p>Manage all participant payments for this trek.</p>

        <div className={styles.searchWrap}>
          <Search size={15} />
          <input
            type="text"
            placeholder="Search by name / club ID / phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={styles.search}
          />
        </div>
      </div>

      <div className={styles.filterBar}>
        <select value={filterBy} onChange={(e) => setFilterBy(e.target.value as FilterOption)}>
          {FILTER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortOption)}>
          {SORT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <span className={styles.resultCount}>{filtered.length} shown</span>

        <div className={styles.viewToggle}>
          <button
            type="button"
            className={viewMode === "list" ? styles.viewActive : ""}
            onClick={() => setViewMode("list")}
          >
            <List size={14} /> List
          </button>
          <button
            type="button"
            className={viewMode === "cards" ? styles.viewActive : ""}
            onClick={() => setViewMode("cards")}
          >
            <LayoutGrid size={14} /> Cards
          </button>
          <button
            type="button"
            className={viewMode === "table" ? styles.viewActive : ""}
            onClick={() => setViewMode("table")}
          >
            <Table2 size={14} /> Table
          </button>
        </div>

        <button type="button" className={styles.exportButton} onClick={exportToExcel}>
          <Download size={14} /> <span className={styles.exportLong}>Export to </span>Excel
        </button>
      </div>

      <div className={styles.stats}>
        <div className={styles.statCard}>
          <h2>{stats.participants}</h2>
          <span>Participants</span>
        </div>

        <div className={styles.statCard}>
          <h2>{stats.initialPaid}</h2>
          <span>Initial Paid</span>
        </div>

        <div className={styles.statCard}>
          <h2>{stats.finalPaid}</h2>
          <span>Final Paid</span>
        </div>

        <div className={styles.statCard}>
          <h2>₹{stats.collected}</h2>
          <span>Collected</span>
        </div>

        <div className={styles.statCard}>
          <h2>{stats.pending}</h2>
          <span>Pending</span>
        </div>
      </div>

      <div className={styles.bulkActions}>
        {hasSecondInstallment && (
          <button
            className={styles.unlockAllButton}
            disabled={unlockingAll}
            onClick={() => handleUnlockAll("SECOND")}
          >
            <Unlock size={15} />
            {unlockingAll ? "Unlocking..." : "Unlock Second Payment for All"}
          </button>
        )}

        {!isSingleInstallment && (
          <button
            className={styles.unlockAllButton}
            disabled={unlockingAll}
            onClick={() => handleUnlockAll()}
          >
            <Unlock size={15} />
            {unlockingAll ? "Unlocking..." : "Unlock Final Payment for All"}
          </button>
        )}

        <button
          className={trekCompleted ? styles.undoCompleteButton : styles.completeTrekButton}
          disabled={completingTrek}
          onClick={handleCompleteTrek}
        >
          <FlagTriangleRight size={15} />
          {completingTrek
            ? "Working..."
            : trekCompleted
            ? "Undo Trek Completion"
            : "Mark Trek Completed"}
        </button>

        {unlockStatus && <p className={styles.unlockStatus}>{unlockStatus}</p>}
        {completeStatus && <p className={styles.unlockStatus}>{completeStatus}</p>}
      </div>

      <div className={styles.legend}>
        {stageLegend.map(({ stage, label }) => (
          <span key={stage} className={styles.legendItem}>
            <span className={`${styles.legendDot} ${styles[STAGE_CLASS[stage]]}`} />
            {label} ({stageCounts[stage]})
          </span>
        ))}
      </div>

      <div className={styles.copyBar}>
        <span className={styles.copyLabel}>
          <Copy size={14} /> Copy name, phone &amp; year:
        </span>
        {(isSingleInstallment ? (["initial"] as CopyList[]) : (["initial", "final", "both"] as CopyList[])).map(
          (list) => (
            <button
              key={list}
              type="button"
              className={`${styles.copyButton} ${copiedList === list ? styles.copyDone : ""}`}
              onClick={() => copyContacts(list)}
            >
              {copiedList === list
                ? "Copied!"
                : `${
                    list === "initial"
                      ? isSingleInstallment
                        ? "Not paid"
                        : "Initial not paid"
                      : list === "final"
                      ? "Final not paid"
                      : "Both not paid"
                  } (${copyCounts[list]})`}
            </button>
          )
        )}
      </div>

      {viewMode === "list" ? (
        filtered.length === 0 ? (
          <div className={styles.empty}>No participants found.</div>
        ) : (
          <ul className={styles.list}>
            {filtered.map((registration, i) => {
              const legs: { label: string; text: string }[] = [
                { label: isSingleInstallment ? "Full" : "Initial", text: paymentStatusText(registration, "initial") },
                ...(hasSecondInstallment ? [{ label: "Second", text: paymentStatusText(registration, "second") }] : []),
                ...(!isSingleInstallment ? [{ label: "Final", text: paymentStatusText(registration, "final") }] : []),
              ];

              return (
                <li
                  key={registration.id}
                  className={`${styles.listRow} ${styles[STAGE_CLASS[paymentStage(registration)]]}`}
                >
                  <button
                    type="button"
                    className={styles.listMain}
                    onClick={() => setSelected(registration)}
                  >
                    <span className={styles.listNum}>{i + 1}</span>
                    <span className={styles.listWho}>
                      <strong>
                        {registration.user?.fullName ?? registration.guestName ?? "Unknown Participant"}
                        {registration.hiddenFromPayments && (
                          <span className={styles.removedTag}>Removed</span>
                        )}
                        <OtherDeptTag registration={registration} />
                      </strong>
                      <small>
                        {registration.user?.clubId ?? "Guest"} · ₹{totalPaidAmount(registration)}
                      </small>
                    </span>
                    <ChevronRight size={18} className={styles.listChevron} />
                  </button>

                  <div className={styles.chips}>
                    {legs.map((leg) => (
                      <span
                        key={leg.label}
                        className={`${styles.chip} ${styles[`chip_${chipTone(leg.text)}`]}`}
                      >
                        {leg.label}: {CHIP_TEXT[leg.text] ?? leg.text}
                      </span>
                    ))}
                    <button
                      type="button"
                      className={`${styles.chip} ${styles.chipButton} ${
                        registration.bondFormSubmitted ? styles.chip_ok : styles.chip_wait
                      }`}
                      title={registration.bondFormSubmitted ? "Tap to undo" : "Tap to mark submitted"}
                      onClick={() => toggleBondForm(registration.id, registration.bondFormSubmitted)}
                    >
                      Bond: {registration.bondFormSubmitted ? "✓ Done" : "Mark done"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      ) : viewMode === "table" ? (
        filtered.length === 0 ? (
          <div className={styles.empty}>No participants found.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Name</th>
                  <th>Club ID</th>
                  <th>{isSingleInstallment ? "Full" : "Initial"}</th>
                  {hasSecondInstallment && <th>Second</th>}
                  {!isSingleInstallment && <th>Final</th>}
                  <th>Amount</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((registration, i) => (
                  <tr
                    key={registration.id}
                    className={styles[STAGE_CLASS[paymentStage(registration)]]}
                    onClick={() => setSelected(registration)}
                  >
                    <td>{i + 1}</td>
                    <td>
                      {registration.user?.fullName ?? registration.guestName ?? "Unknown Participant"}
                      {registration.hiddenFromPayments && (
                        <span className={styles.removedTag}>Removed</span>
                      )}
                      <OtherDeptTag registration={registration} />
                    </td>
                    <td>{registration.user?.clubId ?? "-"}</td>
                    <td>{paymentStatusText(registration, "initial")}</td>
                    {hasSecondInstallment && <td>{paymentStatusText(registration, "second")}</td>}
                    {!isSingleInstallment && <td>{paymentStatusText(registration, "final")}</td>}
                    <td>₹{totalPaidAmount(registration)}</td>
                    <td>
                      <button
                        type="button"
                        className={styles.manage}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(registration);
                        }}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
      <div className={styles.cards}>
        {filtered.length === 0 ? (
          <div className={styles.empty}>No participants found.</div>
        ) : (
          filtered.map((registration, i) => {
            const participant =
              registration.user?.fullName ?? registration.guestName ?? "Unknown Participant";
            const clubId = registration.user?.clubId ?? "-";
            const secondPayment = registration.payments?.find((p) => p.type === "SECOND");
            const finalPayment = registration.payments?.find((p) => p.type === "FINAL");

            return (
              <div
                key={registration.id}
                className={`${styles.card} ${styles[STAGE_CLASS[paymentStage(registration)]]}`}
              >
                <div className={styles.cardHeader}>
                  <div className={styles.nameRow}>
                    <span className={styles.orderNumber}>{i + 1}</span>

                    <div>
                      <h3>
                        {participant}
                        {registration.hiddenFromPayments && (
                          <span className={styles.removedTag}>Removed</span>
                        )}
                        <OtherDeptTag registration={registration} />
                      </h3>
                      <p>{clubId}</p>
                    </div>
                  </div>

                  <button className={styles.manage} onClick={() => setSelected(registration)}>
                    View Details
                  </button>
                </div>

                <div className={styles.grid}>
                  <div className={styles.infoCard}>
                    <span>{isSingleInstallment ? "Full Payment" : "Initial Payment"}</span>

                    {initialDone(registration) ? (
                      <strong className={styles.success}>
                        <CheckCircle2 size={15} /> {paidAtOnce(registration) ? "Paid At Once" : "Paid"}
                      </strong>
                    ) : registration.initialPaymentDidNotPay ? (
                      <strong className={styles.danger}>
                        <XCircle size={15} /> Didn&apos;t Pay
                      </strong>
                    ) : (
                      <strong className={styles.danger}>
                        <XCircle size={15} /> Pending
                      </strong>
                    )}
                  </div>

                  {hasSecondInstallment && (
                    <div className={styles.infoCard}>
                      <span>Second Payment</span>

                      {registration.secondPaymentPaid ? (
                        <strong className={styles.success}>
                          <CheckCircle2 size={15} /> Paid
                        </strong>
                      ) : registration.secondPaymentDidNotPay ? (
                        <strong className={styles.danger}>
                          <XCircle size={15} /> Didn&apos;t Pay
                        </strong>
                      ) : secondPayment?.status === "PENDING" ? (
                        <strong className={styles.warning}>
                          <Clock size={15} /> Waiting Verification
                        </strong>
                      ) : registration.secondPaymentUnlocked ? (
                        <strong className={styles.warning}>
                          <Clock size={15} /> Unlocked
                        </strong>
                      ) : (
                        <strong className={styles.locked}>
                          <Lock size={15} /> Locked
                        </strong>
                      )}
                    </div>
                  )}

                  {!isSingleInstallment && (
                    <div className={styles.infoCard}>
                      <span>Final Payment</span>

                      {registration.finalPaymentPaid ? (
                        <strong className={styles.success}>
                          <CheckCircle2 size={15} />{" "}
                          {registration.finalPaymentPaidAtOnce ? "Paid At Once" : "Paid"}
                        </strong>
                      ) : registration.finalPaymentDidNotPay ? (
                        <strong className={styles.danger}>
                          <XCircle size={15} /> Didn&apos;t Pay
                        </strong>
                      ) : finalPayment?.status === "PENDING" ? (
                        <strong className={styles.warning}>
                          <Clock size={15} /> Waiting Verification
                        </strong>
                      ) : registration.finalPaymentUnlocked ? (
                        <strong className={styles.warning}>
                          <Clock size={15} /> Unlocked
                        </strong>
                      ) : (
                        <strong className={styles.locked}>
                          <Lock size={15} /> Locked
                        </strong>
                      )}
                    </div>
                  )}

                  <div className={styles.infoCard}>
                    <span>Method</span>
                    <strong>{registration.paymentMethod ?? "Not Recorded"}</strong>
                  </div>

                  <div className={styles.infoCard}>
                    <span>Amount</span>
                    <strong>₹{totalPaidAmount(registration)}</strong>
                  </div>

                  <div className={styles.infoCard}>
                    <span>Bond Form</span>

                    {registration.bondFormSubmitted ? (
                      <strong className={styles.success}>
                        <CheckCircle2 size={15} /> Submitted
                      </strong>
                    ) : (
                      <strong className={styles.warning}>
                        <Clock size={15} /> Pending
                      </strong>
                    )}

                    <button
                      className={registration.bondFormSubmitted ? styles.undoBond : styles.bondButton}
                      onClick={() =>
                        toggleBondForm(registration.id, registration.bondFormSubmitted)
                      }
                    >
                      {registration.bondFormSubmitted ? "Undo" : "Mark Submitted"}
                    </button>
                  </div>

                  {initialDone(registration) && (
                    <div className={styles.infoCard}>
                      <span>WhatsApp Invite</span>

                      {registration.whatsappInviteSentAt ? (
                        <strong className={styles.success}>
                          <CheckCircle2 size={15} /> Sent
                        </strong>
                      ) : (
                        <strong className={styles.warning}>
                          <MessageCircle size={15} /> Not Sent
                        </strong>
                      )}

                      <button
                        className={styles.whatsappButton}
                        disabled={sendingInviteId === registration.id}
                        onClick={() => sendWhatsappInvite(registration.id)}
                      >
                        {sendingInviteId === registration.id
                          ? "Sending..."
                          : registration.whatsappInviteSentAt
                          ? "Resend Invite"
                          : "Send Invite"}
                      </button>
                    </div>
                  )}

                  {initialDone(registration) && (
                    <div className={styles.infoCard}>
                      <span>WhatsApp Group</span>

                      {registration.whatsappGroupJoined ? (
                        <strong className={styles.success}>
                          <CheckCircle2 size={15} /> In Group
                        </strong>
                      ) : (
                        <strong className={styles.warning}>
                          <XCircle size={15} /> Not in Group Yet
                        </strong>
                      )}

                      {registration.user?.phoneNumber && (
                        <p className={styles.phoneHint}>{registration.user.phoneNumber}</p>
                      )}

                      <button
                        className={registration.whatsappGroupJoined ? styles.undoBond : styles.whatsappButton}
                        disabled={togglingGroupId === registration.id}
                        onClick={() =>
                          toggleWhatsappGroup(registration.id, registration.whatsappGroupJoined)
                        }
                      >
                        {togglingGroupId === registration.id
                          ? "Updating..."
                          : registration.whatsappGroupJoined
                          ? "Undo"
                          : "Mark In Group"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      )}

      {selected && (
        <PaymentDrawer
          registration={selected}
          onClose={() => setSelected(null)}
          refresh={fetchPayments}
        />
      )}
    </div>
  );
}
