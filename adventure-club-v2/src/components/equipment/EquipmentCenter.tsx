"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Backpack,
  Bike,
  CalendarDays,
  Cable,
  Flashlight,
  ImagePlus,
  Link2,
  ShieldCheck,
  Tent,
  Waves,
  Wrench,
  Check,
  ClipboardList,
  History,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  TriangleAlert,
  Undo2,
  User,
  X,
} from "lucide-react";

import {
  awaitsMyApproval,
  canApproveCheckout,
  needsApproverApproval,
  EQUIPMENT_CATEGORIES,
  daysUntilReturn,
  formatEquipmentDate,
  isOverdue,
  toDateInputValue,
} from "@/lib/equipment-shared";
import { shrinkImage } from "@/lib/shrink-image";
import styles from "./EquipmentCenter.module.scss";

const CATEGORY_ICONS: Record<string, typeof Package> = {
  "Tents & Shelter": Tent,
  "Ropes & Climbing": Cable,
  "Water Sports": Waves,
  Cycling: Bike,
  "Tools & Knives": Wrench,
  Lighting: Flashlight,
  Safety: ShieldCheck,
  "Bags & Storage": Backpack,
};

// The item's photo, or its category's icon until someone adds one.
function ItemThumb({ item, size = "md" }: { item: Pick<Item, "name" | "category" | "imageUrl">; size?: "sm" | "md" | "lg" }) {
  const Icon = CATEGORY_ICONS[item.category] || Package;
  const cls = size === "lg" ? styles.thumbLg : size === "sm" ? styles.thumbSm : styles.thumb;
  return (
    <div className={cls}>
      {item.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- R2 URLs, already resized on upload
        <img src={item.imageUrl} alt={item.name} loading="lazy" />
      ) : (
        <Icon size={size === "sm" ? 16 : 26} strokeWidth={1.5} />
      )}
    </div>
  );
}

type Item = {
  id: string;
  name: string;
  category: string;
  totalQuantity: number;
  notes: string | null;
  imageUrl: string | null;
  out: number;
  pending: number;
  available: number;
};

type Checkout = {
  id: string;
  items: { equipmentId: string; name: string; quantity: number }[];
  purpose: string;
  takenByName: string;
  takenByPhone: string | null;
  takeOutDate: string;
  returnDate: string;
  notes: string | null;
  status: string;
  requestedById: string;
  requestedByName: string;
  decidedByName: string | null;
  approverId: string | null;
  approverName: string | null;
  approverRole: string | null;
  approverApprovedAt: string | null;
  presidentApprovedById: string | null;
  presidentApprovedByName: string | null;
  decidedAt: string | null;
  rejectReason: string | null;
  returnedAt: string | null;
  returnedMarkedByName: string | null;
  returnNote: string | null;
  createdAt: string;
};

type Me = {
  id: string;
  name: string;
  phone: string;
  clubRole: string;
  canRequest: boolean;
  isPresident: boolean;
  canDelete: boolean;
  canManageInventory: boolean;
  isFacultyHead: boolean;
};

type Data = {
  me: Me;
  items: Item[];
  checkouts: Checkout[];
  treks: { id: string; title: string; date: string; type: string }[];
  approvers: { id: string; name: string; clubRole: string }[];
};

type Tab = "cart" | "requests" | "out" | "inventory" | "history";

const OTHER_EVENT = "__other";

async function postJson(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Something went wrong.");
  return data;
}

function dueLabel(checkout: Checkout) {
  const days = daysUntilReturn(checkout.returnDate);
  if (days < 0) return { text: `Overdue by ${-days} day${days === -1 ? "" : "s"}`, tone: "danger" };
  if (days === 0) return { text: "Due back today", tone: "warn" };
  if (days === 1) return { text: "Due back tomorrow", tone: "warn" };
  return { text: `Due back in ${days} days`, tone: "ok" };
}

export default function EquipmentCenter() {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<Tab | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/equipment", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Couldn't load equipment.");
      setData(json);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Couldn't load equipment.");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
  }, [load]);

  const pending = useMemo(
    () => (data?.checkouts || []).filter((c) => c.status === "PENDING"),
    [data]
  );
  const outNow = useMemo(
    () =>
      (data?.checkouts || [])
        .filter((c) => c.status === "APPROVED")
        .sort((a, b) => new Date(a.returnDate).getTime() - new Date(b.returnDate).getTime()),
    [data]
  );
  const history = useMemo(
    () => (data?.checkouts || []).filter((c) => !["PENDING", "APPROVED"].includes(c.status)),
    [data]
  );
  const overdueCount = outNow.filter((c) => isOverdue(c)).length;

  if (loadError) return <div className={styles.page}><p className={styles.error}>{loadError}</p></div>;
  if (!data) return <div className={styles.page}><p className={styles.muted}>Loading equipment...</p></div>;

  const { me } = data;
  const activeTab: Tab =
    tab ||
    (me.isFacultyHead
      ? "out"
      : pending.some((c) => awaitsMyApproval(me, c))
        ? "requests"
        : me.canRequest
          ? "cart"
          : "out");

  const tabs: { id: Tab; label: string; icon: typeof Package; count?: number; show: boolean }[] = [
    { id: "cart", label: "Take Out", icon: ShoppingCart, show: me.canRequest },
    { id: "requests", label: "Requests", icon: ClipboardList, count: pending.length, show: true },
    { id: "out", label: "Out Now", icon: Backpack, count: outNow.length, show: true },
    { id: "inventory", label: "Inventory", icon: Package, show: true },
    { id: "history", label: "History", icon: History, show: true },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Equipment</h1>
          <p className={styles.muted}>
            Club gear kept in the college store. Pick what you need, say when it comes back, and
            choose who approves it along with the President. The faculty head and club heads are
            emailed when gear goes out and when it comes back.
          </p>
        </div>

        <div className={styles.summary}>
          <div className={styles.summaryCard}>
            <strong>{outNow.length}</strong>
            <span>Out now</span>
          </div>
          <div className={overdueCount ? styles.summaryCardDanger : styles.summaryCard}>
            <strong>{overdueCount}</strong>
            <span>Overdue</span>
          </div>
          <div className={pending.length ? styles.summaryCardWarn : styles.summaryCard}>
            <strong>{pending.length}</strong>
            <span>Waiting approval</span>
          </div>
        </div>
      </header>

      <nav className={styles.tabs}>
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              className={activeTab === t.id ? styles.tabActive : styles.tab}
              onClick={() => setTab(t.id)}
            >
              <t.icon size={16} />
              {t.label}
              {t.count ? <span className={styles.tabCount}>{t.count}</span> : null}
            </button>
          ))}
      </nav>

      {activeTab === "cart" && (
        <CartTab data={data} onDone={async () => { await load(); setTab("requests"); }} goInventory={() => setTab("inventory")} />
      )}
      {activeTab === "requests" && (
        <CheckoutList
          me={me}
          checkouts={pending}
          empty="No requests waiting for approval."
          onChanged={load}
        />
      )}
      {activeTab === "out" && (
        <CheckoutList
          me={me}
          checkouts={outNow}
          empty="Nothing is out of the store right now."
          onChanged={load}
        />
      )}
      {activeTab === "inventory" && <InventoryTab data={data} onChanged={load} />}
      {activeTab === "history" && (
        <>
          {me.canDelete && history.length > 0 && <ClearHistory count={history.length} onChanged={load} />}
          <CheckoutList me={me} checkouts={history} empty="No past requests yet." onChanged={load} />
        </>
      )}
    </div>
  );
}

// ---------------- Take Out (cart) ----------------

function CartTab({
  data,
  onDone,
  goInventory,
}: {
  data: Data;
  onDone: () => Promise<void>;
  goInventory: () => void;
}) {
  const { items, me, treks, approvers } = data;
  const today = toDateInputValue(new Date());

  const [cart, setCart] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [eventChoice, setEventChoice] = useState("");
  const [otherEvent, setOtherEvent] = useState("");
  const [takenByName, setTakenByName] = useState(me.name);
  const [takenByPhone, setTakenByPhone] = useState(me.phone || "");
  const [takeOutDate, setTakeOutDate] = useState(today);
  const [returnDate, setReturnDate] = useState("");
  const [notes, setNotes] = useState("");
  const [approverId, setApproverId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);

  const filtered = items.filter((item) =>
    `${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase())
  );
  const grouped = EQUIPMENT_CATEGORIES.map((category) => ({
    category,
    items: filtered.filter((item) => item.category === category),
  })).filter((group) => group.items.length > 0);

  const cartLines = items.filter((item) => (cart[item.id] || 0) > 0);
  const cartCount = cartLines.reduce((sum, item) => sum + cart[item.id], 0);

  function setQty(item: Item, qty: number) {
    const next = Math.max(0, Math.min(item.available, qty));
    setCart((prev) => ({ ...prev, [item.id]: next }));
  }

  async function submit() {
    setMessage(null);
    const selectedTrek = treks.find((t) => t.id === eventChoice);
    const purpose = selectedTrek ? selectedTrek.title : otherEvent.trim();

    if (cartLines.length === 0) return setMessage({ tone: "error", text: "Add at least one item." });
    if (!purpose) return setMessage({ tone: "error", text: "Pick or type the event it's for." });
    if (!takenByName.trim()) return setMessage({ tone: "error", text: "Say who is taking it out." });
    if (!takeOutDate || !returnDate) return setMessage({ tone: "error", text: "Pick both dates." });
    if (returnDate < takeOutDate) {
      return setMessage({ tone: "error", text: "The return date can't be before the take-out date." });
    }
    if (!approverId) return setMessage({ tone: "error", text: "Pick who should approve it." });

    setSubmitting(true);
    try {
      await postJson("/api/equipment/checkouts", {
        items: cartLines.map((item) => ({ equipmentId: item.id, quantity: cart[item.id] })),
        purpose,
        trekId: selectedTrek?.id || null,
        takenByName,
        takenByPhone,
        takeOutDate,
        returnDate,
        notes,
        approverId,
      });
      setCart({});
      setNotes("");
      setReturnDate("");
      await onDone();
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Couldn't send." });
    } finally {
      setSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className={styles.emptyState}>
        <Package size={28} />
        <p>No equipment has been added yet.</p>
        {me.canManageInventory && (
          <button type="button" className={styles.primary} onClick={goInventory}>
            <Plus size={16} /> Add equipment
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={styles.cartLayout}>
      <section>
        <div className={styles.searchWrap}>
          <Search size={15} />
          <input
            placeholder="Search tents, ropes, kayaks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {grouped.map((group) => (
          <div key={group.category} className={styles.group}>
            <h3>{group.category}</h3>
            <div className={styles.itemGrid}>
              {group.items.map((item) => {
                const qty = cart[item.id] || 0;
                const none = item.available === 0;
                return (
                  <div key={item.id} className={qty > 0 ? styles.itemCardSelected : styles.itemCard}>
                    <ItemThumb item={item} size="lg" />
                    <div className={styles.itemInfo}>
                      <strong>{item.name}</strong>
                      <p className={none ? styles.unavailable : styles.availability}>
                        {none ? "All out right now" : `${item.available} of ${item.totalQuantity} in store`}
                      </p>
                      {item.notes && <p className={styles.itemNote}>{item.notes}</p>}
                    </div>

                    {qty === 0 ? (
                      <button
                        type="button"
                        className={styles.addButton}
                        disabled={none}
                        onClick={() => setQty(item, 1)}
                      >
                        <Plus size={15} /> Add
                      </button>
                    ) : (
                      <div className={styles.stepper}>
                        <button type="button" aria-label="One less" onClick={() => setQty(item, qty - 1)}>
                          <Minus size={15} />
                        </button>
                        <span>{qty}</span>
                        <button
                          type="button"
                          aria-label="One more"
                          disabled={qty >= item.available}
                          onClick={() => setQty(item, qty + 1)}
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {grouped.length === 0 && <p className={styles.muted}>Nothing matches &quot;{search}&quot;.</p>}
      </section>

      {cartCount > 0 && (
        <button
          type="button"
          className={styles.cartJump}
          onClick={() => document.getElementById("equipment-cart")?.scrollIntoView({ behavior: "smooth" })}
        >
          <ShoppingCart size={17} /> View cart ({cartCount}) &amp; send
        </button>
      )}

      <aside id="equipment-cart" className={styles.cartPanel}>
        <h2>
          <ShoppingCart size={18} /> Your cart {cartCount > 0 && <span className={styles.tabCount}>{cartCount}</span>}
        </h2>

        {cartLines.length === 0 ? (
          <p className={styles.muted}>Tap &quot;Add&quot; on the items you need.</p>
        ) : (
          <ul className={styles.cartLines}>
            {cartLines.map((item) => (
              <li key={item.id}>
                <ItemThumb item={item} size="sm" />
                <span>
                  {item.name} <b>× {cart[item.id]}</b>
                </span>
                <button type="button" aria-label={`Remove ${item.name}`} onClick={() => setQty(item, 0)}>
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <label className={styles.field}>
          <span>What event is it for?</span>
          <select value={eventChoice} onChange={(e) => setEventChoice(e.target.value)}>
            <option value="">Choose...</option>
            {treks.map((trek) => (
              <option key={trek.id} value={trek.id}>
                {trek.title} ({formatEquipmentDate(trek.date)})
              </option>
            ))}
            <option value={OTHER_EVENT}>Something else...</option>
          </select>
        </label>

        {eventChoice === OTHER_EVENT && (
          <label className={styles.field}>
            <span>Event name</span>
            <input
              value={otherEvent}
              placeholder="e.g. Kayaking practice at Manipal Lake"
              onChange={(e) => setOtherEvent(e.target.value)}
            />
          </label>
        )}

        <div className={styles.fieldRow}>
          <label className={styles.field}>
            <span>Who is taking it out?</span>
            <input value={takenByName} onChange={(e) => setTakenByName(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Their phone</span>
            <input value={takenByPhone} inputMode="tel" onChange={(e) => setTakenByPhone(e.target.value)} />
          </label>
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.field}>
            <span>Taking out on</span>
            <input type="date" value={takeOutDate} onChange={(e) => setTakeOutDate(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Returning by</span>
            <input
              type="date"
              value={returnDate}
              min={takeOutDate || today}
              onChange={(e) => setReturnDate(e.target.value)}
            />
          </label>
        </div>

        <label className={styles.field}>
          <span>Notes (optional)</span>
          <textarea
            rows={2}
            value={notes}
            placeholder="e.g. Need the big tent for the camp night"
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>

        <label className={styles.field}>
          <span>Approval by</span>
          <select value={approverId} onChange={(e) => setApproverId(e.target.value)}>
            <option value="">Choose who approves...</option>
            {approvers.map((a) => (
              <option key={a.id} value={a.id}>
                {a.clubRole} – {a.name}
              </option>
            ))}
          </select>
        </label>

        {message && <p className={message.tone === "error" ? styles.error : styles.ok}>{message.text}</p>}

        <button type="button" className={styles.primaryWide} disabled={submitting} onClick={submit}>
          {submitting ? "Sending..." : "Send for approval"}
        </button>
        <p className={styles.hint}>
          They and the President both get an email and both must approve. Then the faculty head and
          club heads are emailed.
        </p>
      </aside>
    </div>
  );
}

// ---------------- Requests / Out now / History ----------------

function CheckoutList({
  me,
  checkouts,
  empty,
  onChanged,
}: {
  me: Me;
  checkouts: Checkout[];
  empty: string;
  onChanged: () => Promise<void>;
}) {
  if (checkouts.length === 0) {
    return (
      <div className={styles.emptyState}>
        <Check size={28} />
        <p>{empty}</p>
      </div>
    );
  }

  return (
    <div className={styles.checkoutList}>
      {checkouts.map((checkout) => (
        <CheckoutCard key={checkout.id} me={me} checkout={checkout} onChanged={onChanged} />
      ))}
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  PENDING: "Waiting for approval",
  APPROVED: "Out of store",
  RETURNED: "Returned",
  REJECTED: "Not approved",
  CANCELLED: "Cancelled",
};

function CheckoutCard({ me, checkout, onChanged }: { me: Me; checkout: Checkout; onChanged: () => Promise<void> }) {
  const [mode, setMode] = useState<"" | "reject" | "return">("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isMine = checkout.requestedById === me.id;
  const due = checkout.status === "APPROVED" ? dueLabel(checkout) : null;

  async function act(action: string, extra: Record<string, string> = {}) {
    setBusy(true);
    setError("");
    try {
      await postJson(`/api/equipment/checkouts/${checkout.id}`, { action, ...extra });
      setMode("");
      setText("");
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const statusClass =
    checkout.status === "APPROVED"
      ? due?.tone === "danger"
        ? styles.statusDanger
        : styles.statusOut
      : checkout.status === "PENDING"
        ? styles.statusWarn
        : checkout.status === "RETURNED"
          ? styles.statusOk
          : styles.statusMuted;

  return (
    <article className={due?.tone === "danger" ? styles.checkoutCardOverdue : styles.checkoutCard}>
      <div className={styles.checkoutHead}>
        <div>
          <h3>{checkout.purpose}</h3>
          <p className={styles.metaLine}>
            <User size={13} /> {checkout.takenByName}
            {checkout.takenByPhone && (
              <>
                {" · "}
                <a href={`tel:${checkout.takenByPhone}`}>{checkout.takenByPhone}</a>
              </>
            )}
          </p>
        </div>
        <span className={statusClass}>
          {due?.tone === "danger" && <TriangleAlert size={13} />}
          {due ? due.text : STATUS_TEXT[checkout.status] || checkout.status}
        </span>
      </div>

      <p className={styles.metaLine}>
        <CalendarDays size={13} /> {formatEquipmentDate(checkout.takeOutDate)} → {formatEquipmentDate(checkout.returnDate)}
      </p>

      <ul className={styles.itemChips}>
        {checkout.items.map((item) => (
          <li key={item.equipmentId}>
            {item.name} <b>× {item.quantity}</b>
          </li>
        ))}
      </ul>

      {checkout.notes && <p className={styles.noteText}>&ldquo;{checkout.notes}&rdquo;</p>}

      {checkout.status === "PENDING" && (
        <div className={styles.approvals}>
          <span className={checkout.presidentApprovedByName ? styles.approvalDone : styles.approvalWaiting}>
            {checkout.presidentApprovedByName ? <Check size={13} /> : <CalendarDays size={13} />}
            President:{" "}
            {checkout.presidentApprovedByName
              ? `approved (${checkout.presidentApprovedByName})`
              : checkout.approverRole === "President" && checkout.approverName
                ? `waiting (${checkout.approverName})`
                : "waiting"}
          </span>
          {needsApproverApproval(checkout) && (
            <span className={checkout.approverApprovedAt ? styles.approvalDone : styles.approvalWaiting}>
              {checkout.approverApprovedAt ? <Check size={13} /> : <CalendarDays size={13} />}
              {checkout.approverName} ({checkout.approverRole}): {checkout.approverApprovedAt ? "approved" : "waiting"}
            </span>
          )}
        </div>
      )}

      <p className={styles.trail}>
        Requested by {checkout.requestedByName} on {formatEquipmentDate(checkout.createdAt)}
        {checkout.status === "REJECTED" && checkout.decidedByName && ` · Rejected by ${checkout.decidedByName}`}
        {checkout.status !== "PENDING" &&
          checkout.status !== "REJECTED" &&
          checkout.status !== "CANCELLED" &&
          checkout.decidedByName &&
          ` · Approved by ${
            checkout.presidentApprovedByName && checkout.approverApprovedAt && checkout.approverName
              ? `${checkout.presidentApprovedByName} (President) and ${checkout.approverName} (${checkout.approverRole})`
              : checkout.decidedByName
          }`}
        {checkout.returnedAt &&
          ` · Returned ${formatEquipmentDate(checkout.returnedAt)}${checkout.returnedMarkedByName ? ` (marked by ${checkout.returnedMarkedByName})` : ""}`}
      </p>
      {checkout.rejectReason && <p className={styles.noteText}>Reason: {checkout.rejectReason}</p>}
      {checkout.returnNote && <p className={styles.noteText}>Return note: {checkout.returnNote}</p>}

      {mode && (
        <div className={styles.inlineForm}>
          <input
            autoFocus
            value={text}
            placeholder={mode === "reject" ? "Reason (optional)" : "Anything missing or damaged? (optional)"}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="button"
            className={mode === "reject" ? styles.danger : styles.primary}
            disabled={busy}
            onClick={() => act(mode, mode === "reject" ? { reason: text } : { note: text })}
          >
            {mode === "reject" ? "Reject" : "Confirm returned"}
          </button>
          <button type="button" className={styles.ghost} onClick={() => setMode("")}>
            Back
          </button>
        </div>
      )}

      {!mode && (
        <div className={styles.actions}>
          {checkout.status === "PENDING" && canApproveCheckout(me, checkout) && (
            <>
              {awaitsMyApproval(me, checkout) && (
                <button type="button" className={styles.primary} disabled={busy} onClick={() => act("approve")}>
                  <Check size={15} /> Approve
                </button>
              )}
              <button type="button" className={styles.dangerOutline} onClick={() => setMode("reject")}>
                <X size={15} /> Reject
              </button>
            </>
          )}
          {checkout.status === "PENDING" && isMine && (
            <button type="button" className={styles.ghost} disabled={busy} onClick={() => act("cancel")}>
              Cancel request
            </button>
          )}
          {checkout.status === "APPROVED" && (me.canManageInventory || isMine) && (
            <button type="button" className={styles.primary} onClick={() => setMode("return")}>
              <Undo2 size={15} /> Mark returned
            </button>
          )}
          {me.canDelete && (
            <button
              type="button"
              className={styles.deleteButton}
              disabled={busy}
              onClick={() => {
                const warning =
                  checkout.status === "APPROVED"
                    ? `Delete "${checkout.purpose}"? This gear is still out — deleting it counts it as back in the store. This can't be undone.`
                    : `Delete "${checkout.purpose}"? This can't be undone.`;
                if (window.confirm(warning)) act("delete");
              }}
            >
              <Trash2 size={14} /> Delete
            </button>
          )}
        </div>
      )}

      {error && <p className={styles.error}>{error}</p>}
    </article>
  );
}

function ClearHistory({ count, onChanged }: { count: number; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function clear() {
    if (!window.confirm(`Delete all ${count} past request${count === 1 ? "" : "s"} (returned, rejected, cancelled)? This can't be undone.`)) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/equipment/checkouts", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Couldn't clear history.");
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't clear history.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.historyBar}>
      <span className={styles.muted}>Past requests: returned, rejected and cancelled.</span>
      <button type="button" className={styles.dangerOutline} disabled={busy} onClick={clear}>
        <Trash2 size={14} /> Clear history
      </button>
      {error && <span className={styles.error}>{error}</span>}
    </div>
  );
}

// ---------------- Inventory ----------------

function InventoryTab({ data, onChanged }: { data: Data; onChanged: () => Promise<void> }) {
  const { items, me } = data;
  const [name, setName] = useState("");
  const [category, setCategory] = useState(EQUIPMENT_CATEGORIES[0]);
  const [quantity, setQuantity] = useState("1");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  async function addItem() {
    setBusy(true);
    setMessage(null);
    try {
      await postJson("/api/equipment/items", { name, category, totalQuantity: Number(quantity), notes });
      setMessage({ tone: "ok", text: `Added ${name.trim()}.` });
      setName("");
      setQuantity("1");
      setNotes("");
      await onChanged();
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Couldn't add." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {me.canManageInventory && (
        <section className={styles.addPanel}>
          <h2>
            <Plus size={18} /> Add equipment
          </h2>
          <div className={styles.addGrid}>
            <label className={styles.field}>
              <span>Item name</span>
              <input value={name} placeholder="e.g. 4-person dome tent" onChange={(e) => setName(e.target.value)} />
            </label>
            <label className={styles.field}>
              <span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {EQUIPMENT_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span>How many does the club own?</span>
              <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </label>
            <label className={styles.field}>
              <span>Notes (optional)</span>
              <input value={notes} placeholder="e.g. Blue bag, pole repaired" onChange={(e) => setNotes(e.target.value)} />
            </label>
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} disabled={busy || !name.trim()} onClick={addItem}>
              <Plus size={15} /> Add to inventory
            </button>
            {message && <span className={message.tone === "error" ? styles.error : styles.ok}>{message.text}</span>}
          </div>
        </section>
      )}

      {items.length === 0 ? (
        <div className={styles.emptyState}>
          <Package size={28} />
          <p>No equipment has been added yet.</p>
        </div>
      ) : (
        <div className={styles.inventoryList}>
          <div className={styles.inventoryHeadRow}>
            <span>Item</span>
            <span>Owned</span>
            <span>Out</span>
            <span>In store</span>
            <span />
          </div>
          {items.map((item) =>
            editingId === item.id ? (
              <EditRow key={item.id} item={item} onDone={async (changed) => { setEditingId(null); if (changed) await onChanged(); }} />
            ) : (
              <div key={item.id} className={styles.inventoryRow}>
                <div className={styles.inventoryName}>
                  <ItemThumb item={item} />
                  <div>
                  <strong>{item.name}</strong>
                  <p className={styles.muted}>
                    {item.category}
                    {item.notes ? ` · ${item.notes}` : ""}
                  </p>
                  </div>
                </div>
                <span data-label="Owned">{item.totalQuantity}</span>
                <span data-label="Out" className={item.out ? styles.outCount : undefined}>{item.out}</span>
                <span data-label="In store" className={item.available ? styles.okCount : styles.zeroCount}>
                  {item.available}
                </span>
                <span className={styles.rowButtons}>
                  {me.canManageInventory && (
                    <button type="button" className={styles.ghost} onClick={() => setEditingId(item.id)}>
                      <Pencil size={14} /> {item.imageUrl ? "Edit" : "Edit · add photo"}
                    </button>
                  )}
                </span>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

function EditRow({ item, onDone }: { item: Item; onDone: (changed: boolean) => Promise<void> }) {
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState(item.category);
  const [quantity, setQuantity] = useState(String(item.totalQuantity));
  const [notes, setNotes] = useState(item.notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      await postJson(`/api/equipment/items/${item.id}`, body, "PATCH");
      await onDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
      setBusy(false);
    }
  }

  const [photoUrl, setPhotoUrl] = useState(item.imageUrl);
  const [link, setLink] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoChanged, setPhotoChanged] = useState(false);

  async function setPhoto(body: FormData | Record<string, unknown>) {
    setPhotoBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/equipment/items/${item.id}/image`, {
        method: "POST",
        ...(body instanceof FormData
          ? { body }
          : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Couldn't save the photo.");
      setPhotoUrl(json.imageUrl || null);
      setLink("");
      setPhotoChanged(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const blob = await shrinkImage(file);
    const form = new FormData();
    form.append("file", blob, file.name.replace(/\.[^.]+$/, "") + ".jpg");
    await setPhoto(form);
  }

  return (
    <div className={styles.editRow}>
      <div className={styles.photoEditor}>
        <ItemThumb item={{ ...item, imageUrl: photoUrl }} size="lg" />
        <div className={styles.photoControls}>
          <label className={styles.uploadButton}>
            <ImagePlus size={15} /> {photoUrl ? "Change photo" : "Upload photo"}
            <input
              type="file"
              accept="image/*"
              hidden
              disabled={photoBusy}
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </label>
          <div className={styles.linkRow}>
            <input
              value={link}
              placeholder="...or paste an image link (right-click a picture → Copy image address)"
              onChange={(e) => setLink(e.target.value)}
            />
            <button
              type="button"
              className={styles.ghost}
              disabled={photoBusy || !link.trim()}
              onClick={() => setPhoto({ url: link })}
            >
              <Link2 size={14} /> Use link
            </button>
          </div>
          {photoUrl && (
            <button type="button" className={styles.textButton} disabled={photoBusy} onClick={() => setPhoto({ remove: true })}>
              Remove photo
            </button>
          )}
          {photoBusy && <span className={styles.muted}>Saving photo...</span>}
        </div>
      </div>

      <div className={styles.addGrid}>
        <label className={styles.field}>
          <span>Item name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {EQUIPMENT_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Owned</span>
          <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Notes</span>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primary}
          disabled={busy}
          onClick={() => save({ name, category, totalQuantity: Number(quantity), notes })}
        >
          <Check size={15} /> Save
        </button>
        <button type="button" className={styles.ghost} onClick={() => onDone(photoChanged)}>
          {photoChanged ? "Done" : "Cancel"}
        </button>
        <button
          type="button"
          className={styles.dangerOutline}
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Remove "${item.name}" from the inventory? Past requests will still show it.`)) {
              save({ archived: true });
            }
          }}
        >
          <Trash2 size={14} /> Remove item
        </button>
      </div>
      {error && <p className={styles.error}>{error}</p>}
    </div>
  );
}
