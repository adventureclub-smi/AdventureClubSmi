"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Clock, FlagTriangleRight, LayoutGrid, ListChecks, Minus, Table2, TriangleAlert, X } from "lucide-react";
import styles from "./RegistrationsTable.module.scss";
import AddParticipantModal from "./AddParticipantModal";
import RegistrationDrawer from "./RegistrationDrawer";
import StatusBadge from "@/components/dashboard/shared/StatusBadge";
import { getPaymentBadge } from "@/lib/registration-journey";
import { isSmiInstitution } from "@/lib/institution";
import { useCountdown } from "@/hooks/useCountdown";
import {
  registrationFlow,
  flowStepsFor,
  nextStep,
  type FlowRegistration,
  type FlowStepState,
  type FlowTrek,
} from "@/lib/admin-registration-flow";

// Admins asked to see exactly when someone signed up (down to the second),
// not just the date — useful for sorting out disputes about who registered
// first when seats are limited.
function formatRegisteredAt(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

// Each approved-but-unpaid registration has its own initialPaymentDeadline
// (set when it was approved), so this ticks down that specific person's own
// remaining time rather than one shared countdown for the whole list.
function PaymentDeadlineCountdown({ deadline }: { deadline: string }) {
  const { days, hours, minutes, passed } = useCountdown(deadline);

  if (passed) {
    return <span className={styles.deadlinePassed}>Payment deadline passed</span>;
  }

  return (
    <span className={styles.deadlineCountdown}>
      {days > 0 && `${days}d `}
      {hours}h {minutes}m left to pay
    </span>
  );
}

type StatusFilter = "all" | "waiting" | "approved" | "out";

type SortKey = "registered" | "name" | "year" | "department" | "status" | "yourMove";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "registered", label: "Registered first" },
  { value: "name", label: "Name A–Z" },
  { value: "year", label: "Year" },
  { value: "department", label: "Department / college" },
  { value: "status", label: "Status" },
  { value: "yourMove", label: "Your move first" },
];

const STATUS_ORDER = ["WAITING", "APPROVED", "WAITLIST", "COMPLETED", "MISSED", "TIMED_OUT", "REJECTED"];

// "1st Year" → 1, "4th Year" → 4; anything without a number (Faculty,
// Alumni, blank) goes after the numbered years.
function yearRank(year: string | null | undefined) {
  const n = parseInt((year ?? "").replace(/\D+/g, " ").trim(), 10);
  return Number.isFinite(n) ? n : 99;
}

// Plain words instead of the database's ALL-CAPS status codes.
const STATUS_WORDS: Record<string, string> = {
  WAITING: "Waiting",
  APPROVED: "Approved",
  WAITLIST: "Waitlist",
  REJECTED: "Rejected",
  TIMED_OUT: "Timed out",
  COMPLETED: "Completed",
  MISSED: "Missed",
};

const STATUS_FILTERS: { value: StatusFilter; label: string; match: (status: string) => boolean }[] = [
  { value: "all", label: "Everyone", match: () => true },
  { value: "waiting", label: "Waiting for approval", match: (s) => s === "WAITING" },
  { value: "approved", label: "Approved", match: (s) => ["APPROVED", "COMPLETED", "MISSED"].includes(s) },
  { value: "out", label: "Not going", match: (s) => ["REJECTED", "WAITLIST", "TIMED_OUT"].includes(s) },
];

type Registration = {
  id: string;
  registrationNumber: string;
  status: string;
  initialPaymentDeadline: string | null;
  remarks: string | null;
  createdAt: string;

  paymentPortal: boolean;
  whatsappGroupJoined: boolean;

  // Payment/journey fields — only needed so getPaymentBadge() can compute
  // the payment badge below; not otherwise rendered directly.
  initialPaymentPaid: boolean;
  initialPaymentDidNotPay?: boolean;
  offlinePaymentCreated: boolean;
  offlinePaymentVerified: boolean;
  bondFormSubmitted: boolean;
  attendanceMarked: boolean;
  finalPaymentUnlocked: boolean;
  finalPaymentPaid: boolean;
  finalPaymentDidNotPay?: boolean;
  finalPaymentPaidAtOnce?: boolean;
  certificateIssued: boolean;

  user: {
    id: string;
    clubId: string;
    fullName: string;
    email?: string;
    institution: string;
    department: string;
    year: string;
    phoneNumber: string;

    upiId?: string | null;
    upiPhone?: string | null;
  } | null;

  isGuest: boolean;
  guestName: string | null;
  guestRollNo: string | null;
  guestEmail?: string | null;
  guestInstitution: string | null;
  guestDepartment: string | null;
  guestYear: string | null;
  guestPhoneNumber: string | null;
};

export default function RegistrationsTable({
  trekId,
}: {
  trekId: string;
}) {
  const [registrations, setRegistrations] = useState<
    Registration[]
  >([]);

  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  // Status filter — the trek control centre links here with
  // ?filter=waiting so "Approve or reject" opens on just those people.
  const searchParams = useSearchParams();
  const [sortBy, setSortBy] = useState<SortKey>("registered");
  const [viewMode, setViewMode] = useState<"checklist" | "cards" | "table">("checklist");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const wanted = searchParams.get("filter");
    return STATUS_FILTERS.some((f) => f.value === wanted) ? (wanted as StatusFilter) : "all";
  });

  const [showAddParticipant, setShowAddParticipant] =
    useState(false);

  const [selectedRegistration, setSelectedRegistration] =
    useState<Registration | null>(null);

  const [drawerOpen, setDrawerOpen] =
    useState(false);

  type RegistrationMode = "auto" | "open" | "closed" | "core";

  const [registrationMode, setRegistrationModeState] =
    useState<RegistrationMode>("auto");

  const [togglingStatus, setTogglingStatus] = useState(false);

  const [sendingReminder, setSendingReminder] = useState(false);

  // Free entries (price 0 — most workshops) have nothing to pay, so they
  // never get a Payments tab (see the trek layout's isFreeEntry gating) —
  // "Mark Trek Completed" would otherwise have no home for them at all,
  // since that's normally where this action lives.
  const [trekPrice, setTrekPrice] = useState<number | null>(null);
  const [trekType, setTrekType] = useState<string | null>(null);
  const [trekActivityType, setTrekActivityType] = useState<string | null>(null);
  const [trekStatus, setTrekStatus] = useState<string | null>(null);
  const [trekTitle, setTrekTitle] = useState<string | null>(null);
  const [trekDestination, setTrekDestination] = useState<string | null>(null);
  const [trekDate, setTrekDate] = useState<string | null>(null);
  const [trekInstallments, setTrekInstallments] = useState<number>(2);
  const [completingTrek, setCompletingTrek] = useState(false);
  const [completeStatus, setCompleteStatus] = useState("");

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeadline, setBulkDeadline] = useState("3");
  const [bulkApproving, setBulkApproving] = useState(false);

  useEffect(() => {
    fetchRegistrations();
    fetchTrekStatus();
  }, []);

  async function fetchTrekStatus() {
    try {
      const res = await fetch(`/api/treks/${trekId}`);
      const data = await res.json();

      setRegistrationModeState(
        data.registrationClosedManually
          ? "closed"
          : data.registrationOpenedManually
          ? "open"
          : data.registrationOpenForCoreOnly
          ? "core"
          : "auto"
      );

      setTrekPrice(data.price ?? null);
      setTrekType(data.type ?? null);
      setTrekActivityType(data.activityType ?? null);
      setTrekStatus(data.status ?? null);
      setTrekTitle(data.title ?? null);
      setTrekDestination(data.destination ?? null);
      setTrekDate(data.date ?? null);
      setTrekInstallments(data.installments ?? 2);
    } catch (error) {
      console.error(error);
    }
  }

  const isFreeEntry = trekPrice === 0;
  const isWorkshop = trekType === "WORKSHOP";
  const activityNoun = isWorkshop ? (trekActivityType === "SESSION" ? "session" : "workshop") : "trek";
  const activityNounCap = isWorkshop ? (trekActivityType === "SESSION" ? "Session" : "Workshop") : "Trek";

  const trekCompleted =
    trekStatus === "Completed" ||
    registrations.some((r) => r.status === "COMPLETED" || r.status === "MISSED");

  async function handleCompleteTrek() {
    const confirmComplete = confirm(
      trekCompleted
        ? `Undo ${activityNoun} completion? Every completed/missed participant on this ${activityNoun} reverts to Approved.`
        : "Mark this as completed? Participants marked present will show as Trip Completed, everyone else as Trip Missed. You can undo this anytime."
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
      fetchRegistrations();
      fetchTrekStatus();
    } finally {
      setCompletingTrek(false);
    }
  }

  // Emails everyone approved for this trek who still hasn't paid their
  // initial payment (and hasn't already submitted offline proof that's
  // just awaiting verification) — see the route for the exact definition.
  async function sendPaymentReminder() {
    setSendingReminder(true);

    try {
      const res = await fetch(`/api/admin/treks/${trekId}/remind-payment`, {
        method: "POST",
      });

      const data = await res.json();

      alert(data.message || "Something went wrong.");
    } catch (error) {
      console.error(error);
      alert("Something went wrong.");
    } finally {
      setSendingReminder(false);
    }
  }

  async function setRegistrationMode(mode: RegistrationMode) {
    if (mode === registrationMode) return;

    setTogglingStatus(true);

    try {
      const action =
        mode === "open" ? "open" : mode === "closed" ? "close" : mode === "core" ? "core" : "auto";

      const res = await fetch("/api/admin/treks/registration-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trekId, action }),
      });

      if (res.ok) {
        setRegistrationModeState(mode);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setTogglingStatus(false);
    }
  }

  async function fetchRegistrations() {
    setLoading(true);

    try {
      const res = await fetch(
        `/api/registrations?trekId=${trekId}`
      );

      const data = await res.json();

      setRegistrations(data);
    } catch (error) {
      console.error(error);
    }

    setLoading(false);
  }

  function openDrawer(
    registration: Registration
  ) {
    setSelectedRegistration(registration);

    setDrawerOpen(true);
  }

  function toggleSelected(id: string, e: React.MouseEvent) {
    e.stopPropagation();

    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function selectAllWaiting() {
    const waitingIds = registrations
      .filter((r) => r.status === "WAITING")
      .map((r) => r.id);

    setSelectedIds(new Set(waitingIds));
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  async function bulkApprove() {
    if (selectedIds.size === 0) return;

    const confirmApprove = confirm(
      `Approve ${selectedIds.size} selected registration${
        selectedIds.size === 1 ? "" : "s"
      }?`
    );

    if (!confirmApprove) return;

    setBulkApproving(true);

    try {
      const res = await fetch("/api/registrations/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: Array.from(selectedIds),
          status: "Approved",
          paymentDays: Number(bulkDeadline),
        }),
      });

      const data = await res.json();

      alert(data.message || "Done.");

      clearSelection();
      fetchRegistrations();
    } catch (error) {
      console.error(error);
      alert("Something went wrong.");
    } finally {
      setBulkApproving(false);
    }
  }

  const filtered = useMemo(() => {
    return registrations.filter((registration) => {
      const value = search.toLowerCase();

      if (!STATUS_FILTERS.find((f) => f.value === statusFilter)!.match(registration.status)) {
        return false;
      }

      const name = registration.user?.fullName ?? registration.guestName ?? "";
      const clubId = registration.user?.clubId ?? registration.guestRollNo ?? "";
      const phone = registration.user?.phoneNumber ?? registration.guestPhoneNumber ?? "";

      return (
        name.toLowerCase().includes(value) ||
        clubId.toLowerCase().includes(value) ||
        phone.includes(value)
      );
    });
  }, [registrations, search, statusFilter]);

  const smiStudents = filtered.filter((r) =>
    isSmiInstitution(r.user?.institution ?? r.guestInstitution ?? "")
  );

  const otherStudents = filtered.filter(
    (r) => !isSmiInstitution(r.user?.institution ?? r.guestInstitution ?? "")
  );

  if (loading) {
    return (
      <div className={styles.container}>
        <h2>Loading registrations...</h2>
      </div>
    );
  }

  const flowTrek: FlowTrek | null =
    trekPrice !== null && trekDate
      ? {
          id: trekId,
          price: trekPrice,
          installments: trekInstallments,
          type: trekType ?? "TREK",
          activityType: trekActivityType,
          date: trekDate,
        }
      : null;

  const waitingCount = registrations.filter((r) => r.status === "WAITING").length;

  // One plain line per person: what happens next, and whose move it is —
  // the same wording as the drawer and the trek Overview.
  function nextLine(registration: Registration): { text: string; who: "admin" | "student" | "none" } {
    if (!flowTrek) return { text: "", who: "none" };
    const steps = registrationFlow(registration as unknown as FlowRegistration, flowTrek);
    const failed = steps.find((st) => st.key === "request" && st.state === "failed");
    if (failed) return { text: failed.detail, who: "none" };
    const next = nextStep(steps);
    if (!next) return { text: "All done", who: "none" };
    return {
      text: next.key === "request" ? next.detail : `${next.title}: ${next.detail.toLowerCase()}`,
      who: next.state === "admin" ? "admin" : "student",
    };
  }

  function detailLine(registration: Registration, smi: boolean) {
    const parts = smi
      ? [registration.user?.department ?? registration.guestDepartment, registration.user?.year ?? registration.guestYear]
      : [registration.user?.institution ?? registration.guestInstitution, registration.user?.department ?? registration.guestDepartment];
    return parts.filter(Boolean).join(" · ");
  }

  function renderCard(registration: Registration, index: number, smi: boolean) {
    const next = nextLine(registration);
    const paymentBadge =
      registration.status === "APPROVED" && !isFreeEntry ? getPaymentBadge({ ...registration, payments: [] }) : null;

    return (
      <div
        key={registration.id}
        className={`${styles.card} ${selectedRegistration?.id === registration.id ? styles.selected : ""}`}
        onClick={() => openDrawer(registration)}
      >
        <div className={styles.left}>
          {registration.status === "WAITING" && (
            <input
              type="checkbox"
              className={styles.checkbox}
              aria-label="Select for bulk approve"
              checked={selectedIds.has(registration.id)}
              onClick={(e) => toggleSelected(registration.id, e)}
              onChange={() => {}}
            />
          )}

          <div className={styles.number}>{index + 1}</div>

          <div>
            <h3>
              {registration.user?.fullName ?? registration.guestName}
              {registration.isGuest && <span className={styles.guestTag}>Guest</span>}
            </h3>

            <p>
              {registration.user?.clubId ?? registration.guestRollNo}
              {detailLine(registration, smi) ? ` · ${detailLine(registration, smi)}` : ""}
            </p>

            <p>{registration.user?.phoneNumber ?? registration.guestPhoneNumber}</p>

            <p className={styles.registeredAt}>Registered: {formatRegisteredAt(registration.createdAt)}</p>
          </div>
        </div>

        <div className={styles.right}>
          <span className={`${styles.badge} ${styles[registration.status.toLowerCase().replace(/\s/g, "")] || ""}`}>
            {STATUS_WORDS[registration.status] ?? registration.status}
          </span>

          {paymentBadge && <StatusBadge text={paymentBadge.text} tone={paymentBadge.tone} />}

          {paymentBadge?.text === "Payment Pending" && registration.initialPaymentDeadline && (
            <PaymentDeadlineCountdown deadline={registration.initialPaymentDeadline} />
          )}

          {next.text && (
            <span className={next.who === "admin" ? styles.nextAdmin : styles.nextOther}>
              {next.who === "admin" ? "Your move: " : next.who === "student" ? "Next: " : ""}
              {next.text}
            </span>
          )}
        </div>
      </div>
    );
  }

  function renderTable(list: Registration[], smi: boolean) {
    return (
      <div className={styles.tableWrap}>
        <table>
          <thead>
            <tr>
              <th aria-label="Select" />
              <th>#</th>
              <th>Name</th>
              <th>Status</th>
              <th>Next step</th>
              <th>Club ID</th>
              <th>{smi ? "Department · Year" : "College · Department"}</th>
              <th>Phone</th>
              <th>Registered</th>
            </tr>
          </thead>
          <tbody>
            {list.map((registration, i) => {
              const next = nextLine(registration);
              return (
                <tr
                  key={registration.id}
                  className={selectedRegistration?.id === registration.id ? styles.rowSelected : ""}
                  onClick={() => openDrawer(registration)}
                >
                  <td>
                    {registration.status === "WAITING" && (
                      <input
                        type="checkbox"
                        className={styles.checkbox}
                        aria-label="Select for bulk approve"
                        checked={selectedIds.has(registration.id)}
                        onClick={(e) => toggleSelected(registration.id, e)}
                        onChange={() => {}}
                      />
                    )}
                  </td>
                  <td>{i + 1}</td>
                  <td className={styles.nameCell}>
                    {registration.user?.fullName ?? registration.guestName}
                    {registration.isGuest && <span className={styles.guestTag}>Guest</span>}
                  </td>
                  <td>
                    <span className={`${styles.badge} ${styles[registration.status.toLowerCase().replace(/\s/g, "")] || ""}`}>
                      {STATUS_WORDS[registration.status] ?? registration.status}
                    </span>
                  </td>
                  <td className={next.who === "admin" ? styles.nextAdmin : styles.nextOther}>{next.text || "-"}</td>
                  <td>{registration.user?.clubId ?? registration.guestRollNo ?? "-"}</td>
                  <td>{detailLine(registration, smi) || "-"}</td>
                  <td>{registration.user?.phoneNumber ?? registration.guestPhoneNumber ?? "-"}</td>
                  <td className={styles.registeredCell}>{formatRegisteredAt(registration.createdAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  // Everyone's progress at once: one row per person, one column per step.
  function renderChecklist(list: Registration[]) {
    if (!flowTrek) return renderTable(list, true);
    const columns = flowStepsFor(flowTrek);
    const icon: Record<FlowStepState, ReactNode> = {
      done: <Check size={16} strokeWidth={3} />,
      admin: <TriangleAlert size={15} />,
      student: <Clock size={15} />,
      failed: <X size={16} strokeWidth={3} />,
      locked: <Minus size={14} />,
      upcoming: <Minus size={14} />,
    };

    return (
      <div className={styles.tableWrap}>
        <table className={styles.checklist}>
          <thead>
            <tr>
              <th className={styles.nameCell}>Name</th>
              {columns.map((col) => (
                <th key={col.key}>{col.title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((registration) => {
              const steps = registrationFlow(registration as unknown as FlowRegistration, flowTrek);
              return (
                <tr
                  key={registration.id}
                  className={selectedRegistration?.id === registration.id ? styles.rowSelected : ""}
                  onClick={() => openDrawer(registration)}
                >
                  <td className={styles.nameCell}>
                    {registration.user?.fullName ?? registration.guestName}
                    {registration.isGuest && <span className={styles.guestTag}>Guest</span>}
                  </td>
                  {columns.map((col) => {
                    const step = steps.find((st) => st.key === col.key);
                    const state: FlowStepState = step?.state ?? "upcoming";
                    return (
                      <td key={col.key} title={`${col.title}: ${step?.detail ?? ""}`}>
                        <span className={`${styles.tick} ${styles[`tick_${state}`]}`} aria-label={`${col.title}: ${step?.detail ?? state}`}>
                          {icon[state]}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  function sortList(list: Registration[]): Registration[] {
    if (sortBy === "registered") return list;
    const name = (r: Registration) => (r.user?.fullName ?? r.guestName ?? "").toLowerCase();
    const dept = (r: Registration) =>
      (r.user?.department ?? r.guestDepartment ?? r.user?.institution ?? r.guestInstitution ?? "").toLowerCase();
    const moveRank = (r: Registration) => {
      const who = nextLine(r).who;
      return who === "admin" ? 0 : who === "student" ? 1 : 2;
    };
    const byName = (a: Registration, b: Registration) => name(a).localeCompare(name(b));

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "name":
          return byName(a, b);
        case "year":
          return yearRank(a.user?.year ?? a.guestYear) - yearRank(b.user?.year ?? b.guestYear) || byName(a, b);
        case "department":
          return dept(a).localeCompare(dept(b)) || byName(a, b);
        case "status":
          return STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || byName(a, b);
        case "yourMove":
          return moveRank(a) - moveRank(b) || byName(a, b);
        default:
          return 0;
      }
    });
  }

  function renderSection(title: string, unsorted: Registration[], smi: boolean, emptyText: string) {
    const list = sortList(unsorted);
    return (
      <div className={styles.section}>
        <h2>
          {title} <span className={styles.sectionCount}>{list.length}</span>
        </h2>

        {list.length === 0 ? (
          <p className={styles.empty}>{emptyText}</p>
        ) : viewMode === "checklist" ? (
          renderChecklist(list)
        ) : viewMode === "table" ? (
          renderTable(list, smi)
        ) : (
          list.map((registration, index) => renderCard(registration, index, smi))
        )}
      </div>
    );
  }

  const modeLabel: Record<RegistrationMode, string> = {
    auto: "following the countdown",
    open: "open",
    closed: "closed",
    core: "open for core members only",
  };

  return (
    <>
      <div className={styles.container}>
        <div className={styles.topBar}>
          <div>
            <h1>Registrations</h1>
            <p>
              {registrations.length} registered
              {waitingCount > 0 ? ` · ${waitingCount} waiting for you` : ""}
            </p>
          </div>

          <button className={styles.addButton} onClick={() => setShowAddParticipant(true)}>
            + Add participant
          </button>
        </div>

        {/* Things you set once per trek, folded away so the list comes first. */}
        <details className={styles.settings}>
          <summary>
            <span>Registration settings</span>
            <small>Registrations: {modeLabel[registrationMode]}</small>
          </summary>

          <div className={styles.settingsBody}>
            <p className={styles.settingsHint}>Who can register right now</p>
            <div className={styles.registrationModeGroup}>
              <button
                className={registrationMode === "auto" ? styles.modeButtonActiveAuto : styles.modeButton}
                onClick={() => setRegistrationMode("auto")}
                disabled={togglingStatus || registrationMode === "auto"}
              >
                Follow countdown
              </button>

              <button
                className={registrationMode === "open" ? styles.modeButtonActiveOpen : styles.modeButton}
                onClick={() => setRegistrationMode("open")}
                disabled={togglingStatus || registrationMode === "open"}
              >
                Open
              </button>

              <button
                className={registrationMode === "closed" ? styles.modeButtonActiveClosed : styles.modeButton}
                onClick={() => setRegistrationMode("closed")}
                disabled={togglingStatus || registrationMode === "closed"}
              >
                Closed
              </button>

              <button
                className={registrationMode === "core" ? styles.modeButtonActiveCore : styles.modeButton}
                onClick={() => setRegistrationMode("core")}
                disabled={togglingStatus || registrationMode === "core"}
                title="Only club roles other than Member, Registered Member, Participant, and Pending can register while this is active"
              >
                Core members only
              </button>
            </div>

            {!isFreeEntry && (
              <button
                className={styles.reminderButton}
                onClick={sendPaymentReminder}
                disabled={sendingReminder}
                title="Emails everyone approved for this trek who hasn't paid their initial payment yet"
              >
                {sendingReminder ? "Sending..." : "Email a payment reminder to everyone who hasn't paid"}
              </button>
            )}

            {isFreeEntry && (
              <button
                type="button"
                className={trekCompleted ? styles.undoCompleteButton : styles.completeTrekButton}
                onClick={handleCompleteTrek}
                disabled={completingTrek}
              >
                <FlagTriangleRight size={15} />
                {completingTrek
                  ? "Working..."
                  : trekCompleted
                  ? `Undo ${activityNounCap} Completion`
                  : `Mark ${activityNounCap} Completed`}
              </button>
            )}
          </div>
        </details>

        {completeStatus && <p className={styles.completeStatus}>{completeStatus}</p>}

        <div className={styles.toolbar}>
          <input
            className={styles.search}
            placeholder="Search name, club ID or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div className={styles.viewToggle} role="group" aria-label="View">
            <button
              type="button"
              aria-pressed={viewMode === "checklist"}
              className={viewMode === "checklist" ? styles.viewActive : ""}
              onClick={() => setViewMode("checklist")}
            >
              <ListChecks size={14} /> Checklist
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "cards"}
              className={viewMode === "cards" ? styles.viewActive : ""}
              onClick={() => setViewMode("cards")}
            >
              <LayoutGrid size={14} /> Cards
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "table"}
              className={viewMode === "table" ? styles.viewActive : ""}
              onClick={() => setViewMode("table")}
            >
              <Table2 size={14} /> Table
            </button>
          </div>
        </div>

        <div className={styles.filterRow}>
        <div className={styles.statusFilters} role="group" aria-label="Show">
          {STATUS_FILTERS.map((f) => {
            const count = registrations.filter((r) => f.match(r.status)).length;
            return (
              <button
                key={f.value}
                type="button"
                aria-pressed={statusFilter === f.value}
                className={statusFilter === f.value ? styles.statusFilterActive : styles.statusFilter}
                onClick={() => setStatusFilter(f.value)}
              >
                {f.label} <span>{count}</span>
              </button>
            );
          })}
        </div>

          <label className={styles.sortPicker}>
            <span>Sort by</span>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)}>
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {viewMode === "checklist" && flowTrek && (
          <p className={styles.legend}>
            <span><span className={`${styles.tick} ${styles.tick_done}`}><Check size={12} strokeWidth={3} /></span> Done</span>
            <span><span className={`${styles.tick} ${styles.tick_admin}`}><TriangleAlert size={11} /></span> Your move</span>
            <span><span className={`${styles.tick} ${styles.tick_student}`}><Clock size={11} /></span> Waiting on student</span>
            <span><span className={`${styles.tick} ${styles.tick_failed}`}><X size={12} strokeWidth={3} /></span> Didn&apos;t happen</span>
            <span><span className={`${styles.tick} ${styles.tick_upcoming}`}><Minus size={11} /></span> Not yet</span>
            <em>Tap a name to open it.</em>
          </p>
        )}

        {(waitingCount > 0 || selectedIds.size > 0) && (
          <div className={styles.bulkBar}>
            {selectedIds.size === 0 ? (
              <button type="button" className={styles.bulkSelectAllButton} onClick={selectAllWaiting}>
                Select all {waitingCount} waiting to approve together
              </button>
            ) : (
              <>
                <span className={styles.bulkCount}>{selectedIds.size} selected · days they get to pay:</span>

                <div className={styles.bulkDeadlineGroup}>
                  {[
                    { value: "1", label: "1 Day" },
                    { value: "2", label: "2 Days" },
                    { value: "3", label: "3 Days" },
                    { value: "7", label: "7 Days" },
                    { value: "0", label: "Always Open" },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={bulkDeadline === opt.value ? styles.bulkDeadlineActive : ""}
                      onClick={() => setBulkDeadline(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button type="button" className={styles.bulkApproveButton} onClick={bulkApprove} disabled={bulkApproving}>
                  {bulkApproving ? "Approving..." : `Approve ${selectedIds.size}`}
                </button>

                <button type="button" className={styles.bulkClearButton} onClick={clearSelection}>
                  Clear
                </button>
              </>
            )}
          </div>
        )}

        <AddParticipantModal
          trekId={trekId}
          open={showAddParticipant}
          onClose={() => setShowAddParticipant(false)}
          onAdded={fetchRegistrations}
        />

        <RegistrationDrawer
          open={drawerOpen}
          registration={selectedRegistration}
          onClose={() => setDrawerOpen(false)}
          onRefresh={fetchRegistrations}
          isFreeEntry={isFreeEntry}
          isWorkshop={isWorkshop}
          trekTitle={trekTitle}
          trekDestination={trekDestination}
          trekDate={trekDate}
          flowTrek={flowTrek}
        />

        {renderSection("SMI students", smiStudents, true, "No SMI students here.")}
        {renderSection("Other colleges", otherStudents, false, "No students from other colleges here.")}
      </div>
    </>
  );
}