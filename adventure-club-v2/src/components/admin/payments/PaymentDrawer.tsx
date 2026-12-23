"use client";

import { useState } from "react";
import { Pencil, Check, X, Unlock } from "lucide-react";
import styles from "./PaymentDrawer.module.scss";
import { participantInstitution, type PaymentRegistration } from "./types";
import { isOtherDepartment } from "@/lib/academic-options";
import PaymentNote from "./PaymentNote";

interface Props {
  registration: PaymentRegistration;
  onClose: () => void;
  refresh: () => void;
}

export default function PaymentDrawer({ registration, onClose, refresh }: Props) {
  const [loading, setLoading] = useState(false);
  const [resubmitting, setResubmitting] = useState<"INITIAL" | "SECOND" | "FINAL" | null>(null);
  const [markingNotPaid, setMarkingNotPaid] = useState<"INITIAL" | "SECOND" | "FINAL" | null>(null);
  const [markingPaidAtOnce, setMarkingPaidAtOnce] = useState(false);
  const [markingNoShow, setMarkingNoShow] = useState(false);
  const [unlockingFinal, setUnlockingFinal] = useState(false);
  const [togglingHidden, setTogglingHidden] = useState(false);
  const [editingAmount, setEditingAmount] = useState<"INITIAL" | "SECOND" | "FINAL" | null>(null);
  const [amountDraft, setAmountDraft] = useState("");
  const [savingAmount, setSavingAmount] = useState(false);

  const initialPayment = registration.payments?.find((p) => p.type === "INITIAL");
  const secondPayment = registration.payments?.find((p) => p.type === "SECOND");
  const finalPayment = registration.payments?.find((p) => p.type === "FINAL");
  const isSingleInstallment = registration.trek?.installments === 1;
  const institution = participantInstitution(registration);
  const otherDept = isOtherDepartment(institution);
  const hasSecondInstallment = registration.trek?.installments === 3;

  const [method, setMethod] = useState("Cash");
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState(registration.paymentAmount || 0);
  const [recordedBy, setRecordedBy] = useState("Admin");

  async function recordOfflinePayment() {
    setLoading(true);

    try {
      const res = await fetch("/api/admin/payments/offline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registrationId: registration.id,
          method,
          reference,
          amount,
          recordedBy,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        alert(data.message);
        return;
      }

      alert("Offline payment recorded.");

      refresh();
      onClose();
    } catch (err) {
      console.error(err);
      alert("Something went wrong.");
    }

    setLoading(false);
  }

  async function verifyInitial() {
    await fetch("/api/admin/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        registrationId: registration.id,
        verified: !registration.initialPaymentPaid,
      }),
    });

    refresh();
    onClose();
  }

  async function verifySecond() {
    await fetch("/api/admin/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        registrationId: registration.id,
        verified: !registration.secondPaymentPaid,
        type: "SECOND",
      }),
    });

    refresh();
    onClose();
  }

  async function verifyFinal() {
    await fetch("/api/admin/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        registrationId: registration.id,
        verified: !registration.finalPaymentPaid,
        type: "FINAL",
      }),
    });

    refresh();
    onClose();
  }

  async function toggleDidNotPay(type: "INITIAL" | "SECOND" | "FINAL", notPaid: boolean) {
    setMarkingNotPaid(type);

    try {
      await fetch("/api/admin/payments/mark-not-paid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId: registration.id, type, notPaid }),
      });

      refresh();
      onClose();
    } finally {
      setMarkingNotPaid(null);
    }
  }

  async function togglePaidAtOnce(paidAtOnce: boolean) {
    setMarkingPaidAtOnce(true);

    try {
      await fetch("/api/admin/payments/paid-at-once", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId: registration.id, paidAtOnce }),
      });

      refresh();
      onClose();
    } finally {
      setMarkingPaidAtOnce(false);
    }
  }

  // Unlocks the final payment for just this person (and emails them that
  // it's open, same as "Unlock Final Payment for All").
  async function unlockFinal() {
    if (!confirm("Unlock the final payment for this person? They'll get an email saying it's open.")) {
      return;
    }

    setUnlockingFinal(true);

    try {
      const res = await fetch("/api/admin/payments/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId: registration.id, unlock: true }),
      });

      if (!res.ok) {
        alert("Couldn't unlock. Try again.");
        return;
      }

      refresh();
      onClose();
    } finally {
      setUnlockingFinal(false);
    }
  }

  async function toggleNoShow(noShow: boolean) {
    if (
      noShow &&
      !confirm(
        "Mark as didn't show up? They didn't come on the trek, so no final payment is needed. Their final payment gets locked and attendance is set to absent."
      )
    ) {
      return;
    }

    setMarkingNoShow(true);

    try {
      const res = await fetch("/api/admin/payments/no-show", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId: registration.id, noShow }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.message || "Something went wrong.");
        return;
      }

      refresh();
      onClose();
    } finally {
      setMarkingNoShow(false);
    }
  }

  async function toggleHidden(hidden: boolean) {
    setTogglingHidden(true);

    try {
      await fetch("/api/admin/payments/hide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId: registration.id, hidden }),
      });

      refresh();
      onClose();
    } finally {
      setTogglingHidden(false);
    }
  }

  function startEditAmount(type: "INITIAL" | "SECOND" | "FINAL", currentAmount: number) {
    setEditingAmount(type);
    setAmountDraft(String(currentAmount));
  }

  async function saveAmount(type: "INITIAL" | "SECOND" | "FINAL") {
    setSavingAmount(true);

    try {
      await fetch("/api/admin/payments/edit-amount", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId: registration.id, type, amount: Number(amountDraft) || 0 }),
      });

      refresh();
      onClose();
    } finally {
      setSavingAmount(false);
      setEditingAmount(null);
    }
  }

  async function requireResubmission(type: "INITIAL" | "SECOND" | "FINAL") {
    const label = type === "FINAL" ? "final" : type === "SECOND" ? "second" : "initial";
    const confirmReset = confirm(
      `This will reopen ${label} payment for this student and they'll need to resubmit. Continue?`
    );

    if (!confirmReset) return;

    setResubmitting(type);

    try {
      await fetch("/api/admin/payments/require-resubmission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId: registration.id, type }),
      });

      refresh();
      onClose();
    } finally {
      setResubmitting(null);
    }
  }

  return (
    <div className={styles.overlay}>
      <div className={styles.drawer}>
        <button className={styles.close} onClick={onClose}>
          ✕
        </button>

        <h2>{registration.user?.fullName ?? registration.guestName}</h2>

        <p>{registration.user?.clubId}</p>

        {/* Participant */}

        <div className={styles.card}>
          <h3>Participant Details</h3>

          <div className={styles.item}>
            <span>Name</span>
            <strong>{registration.user?.fullName ?? registration.guestName}</strong>
          </div>

          <div className={styles.item}>
            <span>Club ID</span>
            <strong>{registration.user?.clubId || "-"}</strong>
          </div>

          <div className={styles.item}>
            <span>Email</span>
            <strong>{registration.user?.email || "-"}</strong>
          </div>

          <div className={styles.item}>
            <span>Year</span>
            <strong>{registration.user?.year || registration.guestYear || "-"}</strong>
          </div>

          <div className={styles.item}>
            <span>Institution</span>
            <strong>{institution || "-"}</strong>
          </div>

          {(registration.user?.course || registration.user?.department || registration.guestCourse || registration.guestDepartment) && (
            <div className={styles.item}>
              <span>Course</span>
              <strong>
                {registration.user?.course ||
                  registration.user?.department ||
                  registration.guestCourse ||
                  registration.guestDepartment}
              </strong>
            </div>
          )}

          {otherDept && (
            <div className={styles.item}>
              <span>Other department</span>
              <strong style={{ color: "#60a5fa" }}>
                {registration.trek?.otherDeptPrice != null
                  ? `Pays ₹${registration.trek.otherDeptPrice} (no club cover)`
                  : "No club cover"}
              </strong>
            </div>
          )}

          <div className={styles.item}>
            <span>Status</span>
            <strong>{registration.status}</strong>
          </div>

          {registration.hiddenFromPayments ? (
            <button
              className={styles.paidAtOnceAction}
              disabled={togglingHidden}
              onClick={() => toggleHidden(false)}
            >
              {togglingHidden ? "Restoring..." : "Restore to Payments"}
            </button>
          ) : (
            <button
              className={styles.didNotPayAction}
              disabled={togglingHidden}
              onClick={() => toggleHidden(true)}
            >
              {togglingHidden ? "Removing..." : "Remove from Payments"}
            </button>
          )}

          <small className={styles.note}>
            {registration.hiddenFromPayments
              ? "Hidden from this Payments section — their registration is untouched and still shows normally in Registrations."
              : "Removes them from this Payments section (list, stats, bulk unlocks) only — their registration stays exactly as-is in Registrations."}
          </small>
        </div>

        {/* Reimbursement Details */}

        <div className={styles.card}>
          <h3>Reimbursement Details</h3>

          <div className={styles.item}>
            <span>UPI ID</span>
            <strong>{registration.user?.upiId || "-"}</strong>
          </div>

          <div className={styles.item}>
            <span>UPI Phone</span>
            <strong>{registration.user?.upiPhone || "-"}</strong>
          </div>

          <small className={styles.note}>
            Latest profile details entered by the student. These will be used for
            reimbursement.
          </small>
        </div>

        {/* Initial Payment */}

        <div className={styles.card}>
          <h3>{isSingleInstallment ? "Full Payment" : "Initial Payment"}</h3>

          <div className={styles.item}>
            <span>Status</span>

            <strong>
              {registration.initialPaymentPaid
                ? "🟢 Verified"
                : registration.initialPaymentDidNotPay
                ? "⚫ Didn't Pay"
                : registration.offlinePaymentCreated
                ? "🟡 Waiting Verification"
                : "🔴 Pending"}
            </strong>
          </div>

          <div className={styles.item}>
            <span>Recorded Amount</span>

            {editingAmount === "INITIAL" ? (
              <div className={styles.amountEdit}>
                <input
                  type="number"
                  className={styles.amountInput}
                  value={amountDraft}
                  onChange={(e) => setAmountDraft(e.target.value)}
                  autoFocus
                />
                <button
                  className={styles.amountSave}
                  disabled={savingAmount}
                  onClick={() => saveAmount("INITIAL")}
                  aria-label="Save amount"
                >
                  <Check size={14} />
                </button>
                <button
                  className={styles.amountCancel}
                  onClick={() => setEditingAmount(null)}
                  aria-label="Cancel"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <span className={styles.amountValue}>
                <strong>₹{initialPayment?.amount ?? registration.paymentAmount ?? 0}</strong>
                <button
                  className={styles.editAmountButton}
                  onClick={() =>
                    startEditAmount("INITIAL", initialPayment?.amount ?? registration.paymentAmount ?? 0)
                  }
                  aria-label="Edit recorded amount"
                >
                  <Pencil size={12} />
                </button>
              </span>
            )}
          </div>

          <div className={styles.item}>
            <span>UTR / Reference</span>
            <strong>{initialPayment?.reference || "-"}</strong>
          </div>

          <div className={styles.screenshotSection}>
            <span>Payment Screenshot</span>

            {initialPayment?.notes ? (
              <a
                href={initialPayment.notes}
                target="_blank"
                rel="noreferrer"
                className={styles.imageLink}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={initialPayment.notes}
                  alt="Initial payment screenshot"
                  className={styles.paymentImage}
                />
                <p>Click to enlarge</p>
              </a>
            ) : (
              <div className={styles.noImage}>No Screenshot Uploaded</div>
            )}
          </div>

          <button className={styles.action} onClick={verifyInitial}>
            {registration.initialPaymentPaid
              ? "Undo Verification"
              : isSingleInstallment
              ? "Verify Payment"
              : "Verify Initial Payment"}
          </button>

          <button
            className={styles.didNotPayAction}
            disabled={markingNotPaid === "INITIAL"}
            onClick={() => toggleDidNotPay("INITIAL", !registration.initialPaymentDidNotPay)}
          >
            {markingNotPaid === "INITIAL"
              ? "Working..."
              : registration.initialPaymentDidNotPay
              ? "Undo Didn't Pay"
              : "Didn't Pay"}
          </button>

          <button
            className={styles.secondaryAction}
            disabled={resubmitting === "INITIAL"}
            onClick={() => requireResubmission("INITIAL")}
          >
            {resubmitting === "INITIAL" ? "Requesting..." : "Require Resubmission"}
          </button>

          <PaymentNote
            registrationId={registration.id}
            type="INITIAL"
            initial={registration.initialPaymentNote}
            onSaved={refresh}
          />
        </div>

        {/* Second Payment — only on a 3-installment trek. */}

        {hasSecondInstallment && (
          <div className={styles.card}>
            <h3>Second Payment</h3>

            <div className={styles.item}>
              <span>Status</span>

              <strong>
                {registration.secondPaymentPaid
                  ? "🟢 Paid"
                  : registration.secondPaymentDidNotPay
                  ? "⚫ Didn't Pay"
                  : secondPayment?.status === "PENDING"
                  ? "🟡 Waiting Verification"
                  : registration.secondPaymentUnlocked
                  ? "🟡 Unlocked"
                  : "🔒 Locked"}
              </strong>
            </div>

            <div className={styles.item}>
              <span>Recorded Amount</span>

              {editingAmount === "SECOND" ? (
                <div className={styles.amountEdit}>
                  <input
                    type="number"
                    className={styles.amountInput}
                    value={amountDraft}
                    onChange={(e) => setAmountDraft(e.target.value)}
                    autoFocus
                  />
                  <button
                    className={styles.amountSave}
                    disabled={savingAmount}
                    onClick={() => saveAmount("SECOND")}
                    aria-label="Save amount"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    className={styles.amountCancel}
                    onClick={() => setEditingAmount(null)}
                    aria-label="Cancel"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <span className={styles.amountValue}>
                  <strong>₹{secondPayment?.amount ?? 0}</strong>
                  <button
                    className={styles.editAmountButton}
                    onClick={() => startEditAmount("SECOND", secondPayment?.amount ?? 0)}
                    aria-label="Edit recorded amount"
                  >
                    <Pencil size={12} />
                  </button>
                </span>
              )}
            </div>

            <div className={styles.item}>
              <span>UTR / Reference</span>
              <strong>{secondPayment?.reference || "-"}</strong>
            </div>

            <div className={styles.screenshotSection}>
              <span>Payment Screenshot</span>

              {secondPayment?.notes ? (
                <a
                  href={secondPayment.notes}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.imageLink}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={secondPayment.notes}
                    alt="Second payment screenshot"
                    className={styles.paymentImage}
                  />
                  <p>Click to enlarge</p>
                </a>
              ) : (
                <div className={styles.noImage}>No Screenshot Uploaded</div>
              )}
            </div>

            <button className={styles.action} onClick={verifySecond}>
              {registration.secondPaymentPaid ? "Undo Verification" : "Verify Second Payment"}
            </button>

            <button
              className={styles.didNotPayAction}
              disabled={markingNotPaid === "SECOND"}
              onClick={() => toggleDidNotPay("SECOND", !registration.secondPaymentDidNotPay)}
            >
              {markingNotPaid === "SECOND"
                ? "Working..."
                : registration.secondPaymentDidNotPay
                ? "Undo Didn't Pay"
                : "Didn't Pay"}
            </button>

            <button
              className={styles.secondaryAction}
              disabled={resubmitting === "SECOND"}
              onClick={() => requireResubmission("SECOND")}
            >
              {resubmitting === "SECOND" ? "Requesting..." : "Require Resubmission"}
            </button>

            <PaymentNote
              registrationId={registration.id}
              type="SECOND"
              initial={registration.secondPaymentNote}
              onSaved={refresh}
            />
          </div>
        )}

        {/* Final Payment — not applicable to single-installment treks, whose
            one payment (above) already covers the whole trek cost. */}

        {!isSingleInstallment && (
          <div className={styles.card}>
            <div className={styles.cardHead}>
              <h3>Final Payment</h3>

              {!registration.finalPaymentPaid &&
                !registration.finalPaymentNoShow &&
                (registration.finalPaymentUnlocked ? (
                  <span className={styles.unlockedTag}>
                    <Unlock size={12} /> Unlocked
                  </span>
                ) : (
                  <button
                    type="button"
                    className={styles.unlockSmall}
                    disabled={unlockingFinal}
                    onClick={unlockFinal}
                  >
                    <Unlock size={12} />
                    {unlockingFinal ? "Unlocking..." : "Unlock final payment"}
                  </button>
                ))}
            </div>

            <div className={styles.item}>
              <span>Status</span>

              <strong>
                {registration.finalPaymentPaid
                  ? registration.finalPaymentPaidAtOnce
                    ? "🟢 Paid At Once"
                    : "🟢 Paid"
                  : registration.finalPaymentNoShow
                  ? "⚪ Didn't Show Up (not needed)"
                  : registration.finalPaymentDidNotPay
                  ? "⚫ Didn't Pay"
                  : finalPayment?.status === "PENDING"
                  ? "🟡 Waiting Verification"
                  : registration.finalPaymentUnlocked
                  ? "🟡 Unlocked"
                  : "🔒 Locked"}
              </strong>
            </div>

            <div className={styles.item}>
              <span>Recorded Amount</span>

              {editingAmount === "FINAL" ? (
                <div className={styles.amountEdit}>
                  <input
                    type="number"
                    className={styles.amountInput}
                    value={amountDraft}
                    onChange={(e) => setAmountDraft(e.target.value)}
                    autoFocus
                  />
                  <button
                    className={styles.amountSave}
                    disabled={savingAmount}
                    onClick={() => saveAmount("FINAL")}
                    aria-label="Save amount"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    className={styles.amountCancel}
                    onClick={() => setEditingAmount(null)}
                    aria-label="Cancel"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <span className={styles.amountValue}>
                  <strong>₹{finalPayment?.amount ?? 0}</strong>
                  <button
                    className={styles.editAmountButton}
                    onClick={() => startEditAmount("FINAL", finalPayment?.amount ?? 0)}
                    aria-label="Edit recorded amount"
                  >
                    <Pencil size={12} />
                  </button>
                </span>
              )}
            </div>

            <div className={styles.item}>
              <span>UTR / Reference</span>
              <strong>{finalPayment?.reference || "-"}</strong>
            </div>

            <div className={styles.screenshotSection}>
              <span>Payment Screenshot</span>

              {finalPayment?.notes ? (
                <a
                  href={finalPayment.notes}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.imageLink}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={finalPayment.notes}
                    alt="Final payment screenshot"
                    className={styles.paymentImage}
                  />
                  <p>Click to enlarge</p>
                </a>
              ) : (
                <div className={styles.noImage}>No Screenshot Uploaded</div>
              )}
            </div>

            <button className={styles.action} onClick={verifyFinal}>
              {registration.finalPaymentPaid ? "Undo Verification" : "Verify Final Payment"}
            </button>

            <button
              className={styles.didNotPayAction}
              disabled={markingNotPaid === "FINAL"}
              onClick={() => toggleDidNotPay("FINAL", !registration.finalPaymentDidNotPay)}
            >
              {markingNotPaid === "FINAL"
                ? "Working..."
                : registration.finalPaymentDidNotPay
                ? "Undo Didn't Pay"
                : "Didn't Pay"}
            </button>

            <button
              className={styles.paidAtOnceAction}
              disabled={markingPaidAtOnce}
              onClick={() => togglePaidAtOnce(!registration.finalPaymentPaidAtOnce)}
            >
              {markingPaidAtOnce
                ? "Working..."
                : registration.finalPaymentPaidAtOnce
                ? "Undo Paid At Once"
                : "Paid At Once"}
            </button>

            {(!registration.finalPaymentPaid || registration.finalPaymentNoShow) && (
              <button
                className={styles.noShowAction}
                disabled={markingNoShow}
                onClick={() => toggleNoShow(!registration.finalPaymentNoShow)}
              >
                {markingNoShow
                  ? "Working..."
                  : registration.finalPaymentNoShow
                  ? "Undo Didn't Show Up"
                  : "Didn't Show Up"}
              </button>
            )}

            <button
              className={styles.secondaryAction}
              disabled={resubmitting === "FINAL"}
              onClick={() => requireResubmission("FINAL")}
            >
              {resubmitting === "FINAL" ? "Requesting..." : "Require Resubmission"}
            </button>

            <PaymentNote
              registrationId={registration.id}
              type="FINAL"
              initial={registration.finalPaymentNote}
              onSaved={refresh}
            />
          </div>
        )}

        {/* Record Offline Payment */}

        <div className={styles.card}>
          <h3>Record Offline Payment</h3>

          <select value={method} onChange={(e) => setMethod(e.target.value)} className={styles.input}>
            <option>Cash</option>
            <option>UPI</option>
            <option>Bank Transfer</option>
          </select>

          <input
            className={styles.input}
            placeholder="Reference Number"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />

          <input
            className={styles.input}
            type="number"
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
          />

          <input
            className={styles.input}
            placeholder="Recorded By"
            value={recordedBy}
            onChange={(e) => setRecordedBy(e.target.value)}
          />

          <button className={styles.action} disabled={loading} onClick={recordOfflinePayment}>
            Record Offline Payment
          </button>
        </div>

        {/* Timeline */}

        <div className={styles.card}>
          <h3>Timeline</h3>

          <p>✅ Registration Approved</p>

          {registration.paymentPortal && <p>✅ Added to Payment Portal</p>}
          {registration.offlinePaymentCreated && <p>✅ Payment Submitted</p>}
          {registration.initialPaymentPaid && <p>✅ Payment Verified</p>}
          {hasSecondInstallment && registration.secondPaymentUnlocked && (
            <p>✅ Second Payment Unlocked</p>
          )}
          {hasSecondInstallment && registration.secondPaymentPaid && (
            <p>✅ Second Payment Paid</p>
          )}
          {!isSingleInstallment && registration.finalPaymentUnlocked && (
            <p>✅ Final Payment Unlocked</p>
          )}
          {!isSingleInstallment && registration.finalPaymentPaid && (
            <p>✅ Final Payment Paid</p>
          )}
        </div>
      </div>
    </div>
  );
}
