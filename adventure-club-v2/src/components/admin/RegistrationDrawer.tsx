"use client";

import { useEffect, useState } from "react";
import styles from "./RegistrationDrawer.module.scss";
import FlowProgress from "@/components/admin/registrations/FlowProgress";
import type { FlowRegistration, FlowTrek } from "@/lib/admin-registration-flow";

type Registration = {
  id: string;
  registrationNumber: string;
  status: string;
  initialPaymentDeadline: string | null;
  remarks: string | null;

  paymentPortal: boolean;
  hiddenFromPayments?: boolean;

  initialPaymentPaid: boolean;
  offlinePaymentVerified: boolean;
  whatsappGroupJoined: boolean;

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

type Props = {
  open: boolean;
  registration: Registration | null;
  onClose: () => void;
  onRefresh: () => void;
  // A free entry (most workshops) has nothing to pay and no deadline to
  // chase, and its WhatsApp invite is already handled by the dedicated
  // WhatsApp tab — the Payment Deadline/Payment Portal/WhatsApp cards below
  // would just be confusing dead weight here, so they're hidden entirely.
  isFreeEntry?: boolean;
  isWorkshop?: boolean;
  trekTitle?: string | null;
  trekDestination?: string | null;
  trekDate?: string | null;
  // Enough of the trek to draw this person's progress line (steps differ
  // for free / single-installment / 3-installment / workshop entries).
  flowTrek?: FlowTrek | null;
};

export default function RegistrationDrawer({
  open,
  registration,
  onClose,
  onRefresh,
  isFreeEntry = false,
  isWorkshop = false,
  trekTitle = null,
  trekDestination = null,
  trekDate = null,
  flowTrek = null,
}: Props) {
  const eventWord = isWorkshop ? "workshop" : "trek";
  const [status, setStatus] = useState("Waiting");
  // status mixes "Approved" (picked here) and "APPROVED" (from the server);
  // one key so the chosen button can be highlighted either way.
  const statusKey = status.toUpperCase().replace(/\s+/g, "_");
  const [remarks, setRemarks] = useState("");
  const [deadline, setDeadline] = useState("3");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [togglingGroup, setTogglingGroup] = useState(false);
  const [groupJoined, setGroupJoined] = useState(false);

  useEffect(() => {
    if (!registration) return;

    setStatus(registration.status);
    setRemarks(registration.remarks || "");
    setGroupJoined(registration.whatsappGroupJoined);
    // No deadline set at all only ever means one of two things: never
    // approved yet (about to pick a real one), or explicitly kept Always
    // Open — either way, reflecting that here means re-saving without
    // touching this picker doesn't silently reintroduce a deadline. A real
    // deadline can't be reverse-engineered back to a day count, so that
    // case just keeps the default.
    setDeadline(registration.initialPaymentDeadline ? "3" : "0");
  }, [registration]);

 async function saveChanges() {
  if (!registration) return;

  setSaving(true);

  try {
    const res = await fetch(
      `/api/registrations/${registration.id}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status,
          remarks,
          paymentDays: Number(deadline),
        }),
      }
    );

    const data = await res.json();

    if (!res.ok) {
      alert(data.message);
      setSaving(false);
      return;
    }

    alert("Registration updated!");

    onRefresh();
    onClose();
  } catch (error) {
    console.error(error);
    alert("Something went wrong.");
  }

  setSaving(false);
}

  async function addToPaymentPortal() {
  if (!registration) return;

  try {
    const res = await fetch(
      "/api/admin/payments/add",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          registrationId: registration.id,
        }),
      }
    );

    const data = await res.json();

    if (!res.ok) {
      alert(data.message);
      return;
    }

    alert("Participant added to Payment Portal.");

    onRefresh();
    onClose();

  } catch (err) {
    console.error(err);
    alert("Something went wrong.");
  }
}

  // Undo "Remove from Payments" (set from the Payments drawer) without
  // leaving this page — otherwise this card says "Added" while the person
  // is nowhere to be seen in Payments.
  async function restoreToPayments() {
    if (!registration) return;
    try {
      const res = await fetch("/api/admin/payments/hide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId: registration.id, hidden: false }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.message || "Couldn't restore them.");
        return;
      }
      onRefresh();
      onClose();
    } catch (err) {
      console.error(err);
      alert("Something went wrong.");
    }
  }

  async function resendWhatsappInvite() {
    if (!registration) return;

    setSendingInvite(true);

    try {
      const res = await fetch(
        `/api/admin/registrations/${registration.id}/resend-whatsapp-invite`,
        { method: "POST" }
      );

      const data = await res.json();

      alert(data.message || "Something went wrong.");
    } catch (error) {
      console.error(error);
      alert("Something went wrong.");
    }

    setSendingInvite(false);
  }

  async function toggleWhatsappGroup() {
    if (!registration) return;

    const next = !groupJoined;

    setTogglingGroup(true);
    setGroupJoined(next); // optimistic — this drawer holds its own snapshot,
    // so it won't otherwise pick up onRefresh()'s updated list data

    try {
      await fetch(
        `/api/admin/registrations/${registration.id}/whatsapp-group-joined`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ joined: next }),
        }
      );

      onRefresh();
    } catch (error) {
      console.error(error);
      alert("Something went wrong.");
      setGroupJoined(!next);
    }

    setTogglingGroup(false);
  }

  async function deleteRegistration() {
    if (!registration) return;

    const confirmed = window.confirm(
      "Delete this registration permanently?"
    );

    if (!confirmed) return;

    setDeleting(true);

    try {
      const res = await fetch(
        `/api/registrations/${registration.id}/delete`,
        {
          method: "DELETE",
        }
      );

      const data = await res.json();

      if (!res.ok) {
        alert(data.message);
        setDeleting(false);
        return;
      }

      alert("Registration deleted.");

      onRefresh();
      onClose();
    } catch (error) {
      console.error(error);
      alert("Something went wrong.");
    }

    setDeleting(false);
  }

  if (!open || !registration) return null;

  function formatOrdinalDate(iso: string | null) {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;

    const day = d.getDate();
    const suffix =
      day % 10 === 1 && day !== 11
        ? "st"
        : day % 10 === 2 && day !== 12
        ? "nd"
        : day % 10 === 3 && day !== 13
        ? "rd"
        : "th";

    const month = d.toLocaleString("en-US", { month: "long" });
    return `${day}${suffix} ${month}`;
  }

  const phoneNumber = registration.user?.phoneNumber ?? registration.guestPhoneNumber;

  const formattedDate = formatOrdinalDate(trekDate);
  const tripName = trekTitle
    ? `${trekTitle} ${eventWord}`
    : eventWord;
  const includesPlace =
    trekDestination &&
    trekTitle &&
    !trekTitle.toLowerCase().includes(trekDestination.toLowerCase());
  const placePhrase = includesPlace ? ` to ${trekDestination}` : "";
  const whenPhrase = formattedDate ? ` on ${formattedDate}` : "";

  const whatsappMessage = `I'm from Navira 🏔️!!\nJust wanted to  confirm if you'll be coming for the ${tripName}${placePhrase}${whenPhrase}. \nThankyou !`;

  const whatsappLink = phoneNumber
    ? `https://wa.me/${
        phoneNumber.replace(/\D/g, "").length === 10
          ? `91${phoneNumber.replace(/\D/g, "")}`
          : phoneNumber.replace(/\D/g, "")
      }?text=${encodeURIComponent(whatsappMessage)}`
    : null;

  return (
    <>
      <div
        className={styles.overlay}
        onClick={onClose}
      />

      <aside className={styles.drawer}>
        <div className={styles.header}>
          <div>
            <p className={styles.label}>
              Registration
            </p>

            <h2>
              {registration.user?.fullName ?? registration.guestName}
              {registration.isGuest && (
                <span className={styles.guestTag}>Guest</span>
              )}
            </h2>

            <span className={styles.clubId}>
              {registration.user?.clubId ?? registration.guestRollNo}
            </span>
          </div>

          <button
            className={styles.close}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {flowTrek && (
          <FlowProgress
            registration={registration as unknown as FlowRegistration}
            trek={flowTrek}
          />
        )}

        <div className={styles.statusCard}>
          <span className={styles.statusLabel}>
            Current Status
          </span>

          <div
            className={`${styles.badge} ${
              styles[
                status
                  .toLowerCase()
                  .replace(/\s/g, "")
              ]
            }`}
          >
            {status}
          </div>
        </div>

        <div className={styles.quickActions} data-has-choice={["APPROVED", "WAITING", "REJECTED", "TIMED_OUT"].includes(statusKey)}>
          <button
            className={styles.approve}
            aria-pressed={statusKey === "APPROVED"}
            onClick={() =>
              setStatus("Approved")
            }
          >
            🟢
            <div>
              <strong>Approve</strong>
              <small>
                {isFreeEntry ? "Confirm their spot" : "Unlock initial payment"}
              </small>
            </div>
          </button>

          <button
            className={styles.wait}
            aria-pressed={statusKey === "WAITING"}
            onClick={() =>
              setStatus("Waiting")
            }
          >
            🟡
            <div>
              <strong>Waiting</strong>
              <small>
                Keep registration pending
              </small>
            </div>
          </button>

          <button
            className={styles.reject}
            aria-pressed={statusKey === "REJECTED"}
            onClick={() =>
              setStatus("Rejected")
            }
          >
            🔴
            <div>
              <strong>Reject</strong>
              <small>
                Decline registration
              </small>
            </div>
          </button>

          <button
            className={styles.timedOut}
            aria-pressed={statusKey === "TIMED_OUT"}
            onClick={() =>
              setStatus("TIMED_OUT")
            }
          >
            ⏱️
            <div>
              <strong>Timed Out</strong>
              <small>
                {isFreeEntry ? "Registration expired" : "Didn't pay initial payment in time"}
              </small>
            </div>
          </button>
        </div>

                {/* STUDENT INFORMATION */}

        {/* ================= STUDENT INFORMATION ================= */}

<div className={styles.card}>
  <h3>Student Information</h3>

  <div className={styles.item}>
  <span>Institution</span>
  <strong>{registration.user?.institution ?? registration.guestInstitution}</strong>
</div>

<div className={styles.item}>
  <span>Department</span>
  <strong>{registration.user?.department ?? registration.guestDepartment}</strong>
</div>

<div className={styles.item}>
  <span>Year</span>
  <strong>{registration.user?.year ?? registration.guestYear}</strong>
</div>

<div className={styles.item}>
  <span>Phone Number</span>
  <strong className={styles.phoneValue}>
    {phoneNumber}
    {whatsappLink && (
      <a
        href={whatsappLink}
        target="_blank"
        rel="noopener noreferrer"
        className={styles.whatsappButton}
        title="Confirm on WhatsApp"
      >
        WhatsApp
      </a>
    )}
  </strong>
</div>

<div className={styles.item}>
  <span>Email</span>
  <strong>{registration.user?.email ?? registration.guestEmail ?? "-"}</strong>
</div>

<div className={styles.divider}></div>

<h4 className={styles.subHeading}>
  💸 Reimbursement Details
</h4>

<div className={styles.item}>
  <span>UPI ID</span>
  <strong>{registration.user?.upiId || "Not Added"}</strong>
</div>

<div className={styles.item}>
  <span>UPI Phone</span>
  <strong>{registration.user?.upiPhone || "Not Added"}</strong>
</div>
</div>

        {/* PAYMENT DEADLINE */}

        {!isFreeEntry && (
        <div className={styles.card}>
          <h3>Payment Deadline</h3>

          <p className={styles.cardDescription}>
            Select how many days the participant has
            to complete the initial payment after
            approval, or keep it always open so they
            never get auto-timed-out for missing it.
          </p>

          <div className={styles.deadlineGrid}>
            <button
              type="button"
              className={
                deadline === "1"
                  ? styles.activeDeadline
                  : ""
              }
              onClick={() => setDeadline("1")}
            >
              1 Day
            </button>

            <button
              type="button"
              className={
                deadline === "2"
                  ? styles.activeDeadline
                  : ""
              }
              onClick={() => setDeadline("2")}
            >
              2 Days
            </button>

            <button
              type="button"
              className={
                deadline === "3"
                  ? styles.activeDeadline
                  : ""
              }
              onClick={() => setDeadline("3")}
            >
              3 Days
            </button>

            <button
              type="button"
              className={
                deadline === "7"
                  ? styles.activeDeadline
                  : ""
              }
              onClick={() => setDeadline("7")}
            >
              7 Days
            </button>

            <button
              type="button"
              className={`${styles.alwaysOpenDeadline} ${
                deadline === "0" ? styles.activeDeadline : ""
              }`}
              onClick={() => setDeadline("0")}
            >
              Always Open
            </button>
          </div>
        </div>
        )}

        {/* ADMIN NOTES */}

        <div className={styles.card}>
          <h3>Admin Notes</h3>

          <textarea
            rows={6}
            placeholder="Private notes visible only to admins..."
            value={remarks}
            onChange={(e) =>
              setRemarks(e.target.value)
            }
          />
        </div>

                {/* TIMELINE */}

        <div className={styles.card}>
          <h3>Registration Timeline</h3>

          <div className={styles.timeline}>
            <div className={styles.timelineItem}>
              <div className={styles.timelineDot} />
              <div>
                <strong>Registration Submitted</strong>
                <p>
                  Student successfully registered for
                  this {eventWord}.
                </p>
              </div>
            </div>

            {status !== "Waiting" && (
              <div className={styles.timelineItem}>
                <div className={styles.timelineDot} />
                <div>
                  <strong>Status Updated</strong>
                  <p>
                    Registration status changed to{" "}
                    <b>{status}</b>.
                  </p>
                </div>
              </div>
            )}

            {status === "Approved" && !isFreeEntry && (
              <div className={styles.timelineItem}>
                <div className={styles.timelineDot} />
                <div>
                  <strong>Initial Payment</strong>
                  <p>
                    Student can now pay the initial
                    amount.
                  </p>
                </div>
              </div>
            )}

            {status ===
              "Registration Complete" && (
              <div className={styles.timelineItem}>
                <div className={styles.timelineDot} />
                <div>
                  <strong>Registration Complete</strong>
                  <p>
                    Participant is officially
                    confirmed.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {!isFreeEntry && (
        <div className={styles.card}>
  <h3>Payment Portal</h3>

  {registration.paymentPortal && registration.hiddenFromPayments ? (
    <>
      <p>
        ⚠️ Removed from the Payments list (someone pressed &quot;Remove from
        Payments&quot;), so they won&apos;t show up there.
      </p>

      <button
        className={styles.primaryButton}
        onClick={restoreToPayments}
      >
        Restore to Payments
      </button>
    </>
  ) : registration.paymentPortal ? (
    <>
      <p>
        ✅ Participant has been added to the
        Payment Portal.
      </p>

      <button
        className={styles.secondaryButton}
        disabled
      >
        Added
      </button>
    </>
  ) : (
    <>
      <p>
        Allow this participant to appear
        inside the Payments page.
      </p>

      <button
        className={styles.primaryButton}
        onClick={addToPaymentPortal}
      >
        Add to Payments
      </button>
    </>
  )}
</div>
        )}

        {/* Free entries manage WhatsApp invites/group status from the
            dedicated WhatsApp tab instead — these two cards would just
            duplicate that. */}
        {!isFreeEntry && (registration.initialPaymentPaid || registration.offlinePaymentVerified) && (
          <div className={styles.card}>
            <h3>WhatsApp Group Invite</h3>

            <p>
              Sends this student the {eventWord}&apos;s WhatsApp group link by email
              (there&apos;s no way to add them to the group directly — they
              have to join via the link themselves). Safe to click again if
              they missed the first one, e.g. because the link wasn&apos;t
              set on the {eventWord} yet when they were verified.
            </p>

            <button
              className={styles.primaryButton}
              onClick={resendWhatsappInvite}
              disabled={sendingInvite}
            >
              {sendingInvite ? "Sending..." : "Resend WhatsApp Invite"}
            </button>
          </div>
        )}

        {!isFreeEntry && (registration.initialPaymentPaid || registration.offlinePaymentVerified) && (
          <div className={styles.card}>
            <h3>WhatsApp Group Status</h3>

            <p>
              There&apos;s no way to check group membership automatically —
              open the group on your phone, cross-check the member list, and
              mark it here.
            </p>

            <p className={groupJoined ? styles.groupJoined : styles.groupNotJoined}>
              {groupJoined ? "✅ In Group" : "⏳ Not in Group Yet"}
            </p>

            <p className={styles.phoneHint}>
              Phone: {registration.user?.phoneNumber ?? registration.guestPhoneNumber}
            </p>

            <button
              className={groupJoined ? styles.secondaryButton : styles.primaryButton}
              onClick={toggleWhatsappGroup}
              disabled={togglingGroup}
            >
              {togglingGroup
                ? "Updating..."
                : groupJoined
                ? "Mark Not in Group"
                : "Mark In Group"}
            </button>
          </div>
        )}

        {/* DANGER ZONE */}

        <div className={styles.dangerCard}>
          <h3>Danger Zone</h3>

          <p>
            Deleting this registration will remove the
            participant from the {eventWord}. This action
            cannot be undone.
          </p>

          <button
            className={styles.deleteButton}
            onClick={deleteRegistration}
            disabled={deleting}
          >
            {deleting
              ? "Deleting..."
              : "Delete Registration"}
          </button>
        </div>

        {/* FOOTER */}

        <div className={styles.footer}>
          <button
            className={styles.cancel}
            onClick={onClose}
          >
            Cancel
          </button>

          <button
            className={styles.save}
            disabled={saving}
            onClick={saveChanges}
          >
            {saving
              ? "Saving..."
              : "Save Changes"}
          </button>
        </div>
      </aside>
    </>
  );
}