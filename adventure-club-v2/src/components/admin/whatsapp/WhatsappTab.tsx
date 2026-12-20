"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Search,
  CheckCircle2,
  XCircle,
  MessageCircle,
  Copy,
  Check,
  Link2,
  Mail,
  ExternalLink,
  Users,
} from "lucide-react";
import styles from "./WhatsappTab.module.scss";

type WhatsappRegistration = {
  id: string;
  isGuest: boolean;
  guestName: string | null;
  guestPhoneNumber: string | null;
  whatsappInviteSentAt: string | null;
  whatsappGroupJoined: boolean;
  initialPaymentPaid?: boolean;
  offlinePaymentVerified?: boolean;
  user: {
    fullName: string;
    clubId: string;
    phoneNumber?: string;
  } | null;
};

type FilterOption = "all" | "notSent" | "sent" | "joined" | "notJoined";

const FILTER_OPTIONS: { value: FilterOption; label: string }[] = [
  { value: "all", label: "All Approved" },
  { value: "notSent", label: "Invite Not Sent" },
  { value: "sent", label: "Invite Sent" },
  { value: "joined", label: "In Group" },
  { value: "notJoined", label: "Not in Group Yet" },
];

export default function WhatsappTab({ trekId }: { trekId: string }) {
  const [registrations, setRegistrations] = useState<WhatsappRegistration[]>([]);
  const [groupLink, setGroupLink] = useState<string | null>(null);
  const [linkDraft, setLinkDraft] = useState("");
  const [savingLink, setSavingLink] = useState(false);
  const [linkMessage, setLinkMessage] = useState("");
  const [isWorkshop, setIsWorkshop] = useState(false);
  const [isFree, setIsFree] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterBy, setFilterBy] = useState<FilterOption>("all");
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<string>("");
  const [bulkSending, setBulkSending] = useState(false);

  const noun = isWorkshop ? "workshop" : "trek";

  async function fetchRegistrations() {
    try {
      const res = await fetch(`/api/admin/treks/${trekId}/whatsapp`);
      const data = await res.json();
      setRegistrations(Array.isArray(data.registrations) ? data.registrations : []);
      setGroupLink(data.whatsappGroupLink ?? null);
      setLinkDraft((draft) => draft || data.whatsappGroupLink || "");
      setIsWorkshop(!!data.isWorkshop);
      setIsFree(!!data.isFree);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchRegistrations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trekId]);

  // Same rule as the server's invite email: needs a student account to email,
  // and on a paid trek a verified initial payment.
  function inviteBlocker(registration: WhatsappRegistration): string | null {
    if (!registration.user) return "Guest — no email. Copy the number instead.";
    if (!isFree && !registration.initialPaymentPaid && !registration.offlinePaymentVerified) {
      return "Not paid yet";
    }
    return null;
  }

  async function saveLink() {
    setSavingLink(true);
    setLinkMessage("");
    try {
      const res = await fetch(`/api/admin/treks/${trekId}/whatsapp`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsappGroupLink: linkDraft }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLinkMessage(data.message || "Couldn't save the link.");
        return;
      }
      setGroupLink(data.whatsappGroupLink);
      setLinkDraft(data.whatsappGroupLink || "");
      setLinkMessage(data.whatsappGroupLink ? "Link saved." : "Link removed.");
    } catch (err) {
      console.error(err);
      setLinkMessage("Something went wrong.");
    } finally {
      setSavingLink(false);
    }
  }

  async function sendInvite(registrationId: string, quiet = false) {
    if (!quiet) setSendingId(registrationId);

    try {
      const res = await fetch(
        `/api/admin/registrations/${registrationId}/resend-whatsapp-invite`,
        { method: "POST" }
      );

      const data = await res.json();

      if (!res.ok) {
        if (!quiet) alert(data.message || "Failed to send WhatsApp invite.");
        return false;
      }

      if (!quiet) await fetchRegistrations();
      return true;
    } catch (err) {
      console.error(err);
      if (!quiet) alert("Something went wrong.");
      return false;
    } finally {
      if (!quiet) setSendingId(null);
    }
  }

  const readyToInvite = useMemo(
    () => registrations.filter((r) => !r.whatsappInviteSentAt && !inviteBlocker(r)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registrations, isFree]
  );

  async function sendToEveryone() {
    if (!groupLink || readyToInvite.length === 0) return;
    if (!confirm(`Email the WhatsApp group link to ${readyToInvite.length} ${readyToInvite.length === 1 ? "person" : "people"}?`)) {
      return;
    }

    setBulkSending(true);
    let sent = 0;
    let failed = 0;
    for (let i = 0; i < readyToInvite.length; i++) {
      setBulkProgress(`Sending ${i + 1} of ${readyToInvite.length}...`);
      if (await sendInvite(readyToInvite[i].id, true)) sent++;
      else failed++;
    }
    await fetchRegistrations();
    setBulkProgress(`Sent to ${sent}${failed ? `, ${failed} failed` : ""}.`);
    setBulkSending(false);
  }

  const notJoinedPhones = useMemo(
    () =>
      registrations
        .filter((r) => !r.whatsappGroupJoined)
        .map((r) => r.user?.phoneNumber ?? r.guestPhoneNumber)
        .filter((p): p is string => !!p),
    [registrations]
  );

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((current) => (current === key ? null : current)), 1500);
    } catch (err) {
      console.error(err);
    }
  }

  async function toggleJoined(registrationId: string, current: boolean) {
    setTogglingId(registrationId);

    try {
      await fetch(`/api/admin/registrations/${registrationId}/whatsapp-group-joined`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ joined: !current }),
      });

      await fetchRegistrations();
    } catch (err) {
      console.error(err);
    } finally {
      setTogglingId(null);
    }
  }

  const stats = useMemo(() => {
    const total = registrations.length;
    const sent = registrations.filter((r) => r.whatsappInviteSentAt).length;
    const joined = registrations.filter((r) => r.whatsappGroupJoined).length;
    return { total, sent, joined };
  }, [registrations]);

  const filtered = useMemo(() => {
    return registrations.filter((registration) => {
      const name = registration.user?.fullName ?? registration.guestName ?? "";
      const clubId = registration.user?.clubId ?? "";
      const phone = registration.user?.phoneNumber ?? registration.guestPhoneNumber ?? "";

      const matchesSearch =
        name.toLowerCase().includes(search.toLowerCase()) ||
        clubId.toLowerCase().includes(search.toLowerCase()) ||
        phone.includes(search);

      if (!matchesSearch) return false;

      switch (filterBy) {
        case "notSent":
          return !registration.whatsappInviteSentAt;
        case "sent":
          return !!registration.whatsappInviteSentAt;
        case "joined":
          return registration.whatsappGroupJoined;
        case "notJoined":
          return !registration.whatsappGroupJoined;
        default:
          return true;
      }
    });
  }, [registrations, search, filterBy]);

  if (loading) {
    return <div className={styles.loading}>Loading WhatsApp list...</div>;
  }

  const linkChanged = linkDraft.trim() !== (groupLink ?? "");

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <p>
          Everyone approved for this {noun}: share the WhatsApp group link and
          keep track of who&apos;s joined.
          {!isFree && " On a paid trek, the link can only be emailed once someone's initial payment is verified."}
        </p>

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

      {/* 1. The group link */}
      <div className={styles.linkCard}>
        <label className={styles.linkLabel} htmlFor="wa-link">
          <Link2 size={16} /> WhatsApp group link
        </label>
        <div className={styles.linkRow}>
          <input
            id="wa-link"
            type="url"
            inputMode="url"
            placeholder="Paste the group invite link (https://chat.whatsapp.com/...)"
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
          />
          <button
            type="button"
            className={styles.sendButton}
            onClick={saveLink}
            disabled={savingLink || !linkChanged}
          >
            {savingLink ? "Saving..." : "Save link"}
          </button>
        </div>
        {groupLink && (
          <div className={styles.linkActions}>
            <button type="button" className={styles.copyButton} onClick={() => copyText("link", groupLink)}>
              {copiedId === "link" ? <Check size={12} /> : <Copy size={12} />}
              {copiedId === "link" ? "Copied" : "Copy link"}
            </button>
            <a className={styles.copyButton} href={groupLink} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={12} /> Open group
            </a>
          </div>
        )}
        {linkMessage && <p className={styles.linkMessage}>{linkMessage}</p>}
        {!groupLink && !linkMessage && (
          <p className={styles.linkMessage}>
            No link yet. In WhatsApp, open the group → Invite via link → Copy link, then paste it here.
          </p>
        )}
      </div>

      {/* 2. Get everyone in */}
      <div className={styles.bulkRow}>
        <button
          type="button"
          className={styles.bulkPrimary}
          onClick={sendToEveryone}
          disabled={!groupLink || bulkSending || readyToInvite.length === 0}
        >
          <Mail size={16} />
          {bulkSending
            ? bulkProgress
            : readyToInvite.length === 0
            ? "Everyone who can be emailed has the link"
            : `Email the link to ${readyToInvite.length} not invited yet`}
        </button>

        <button
          type="button"
          className={styles.bulkSecondary}
          onClick={() => copyText("phones", notJoinedPhones.join("\n"))}
          disabled={notJoinedPhones.length === 0}
          title="Paste these into WhatsApp's Add participants"
        >
          <Users size={16} />
          {copiedId === "phones"
            ? `Copied ${notJoinedPhones.length} numbers`
            : `Copy numbers of ${notJoinedPhones.length} not in the group`}
        </button>
      </div>
      {!bulkSending && bulkProgress && <p className={styles.linkMessage}>{bulkProgress}</p>}

      <div className={styles.filterBar}>
        <select value={filterBy} onChange={(e) => setFilterBy(e.target.value as FilterOption)}>
          {FILTER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <span className={styles.resultCount}>{filtered.length} shown</span>
      </div>

      <div className={styles.stats}>
        <div className={styles.statCard}>
          <h2>{stats.total}</h2>
          <span>Approved</span>
        </div>

        <div className={styles.statCard}>
          <h2>{stats.sent}</h2>
          <span>Invite Sent</span>
        </div>

        <div className={styles.statCard}>
          <h2>{stats.joined}</h2>
          <span>In Group</span>
        </div>
      </div>

      <div className={styles.cards}>
        {filtered.length === 0 ? (
          <div className={styles.empty}>No approved participants found.</div>
        ) : (
          filtered.map((registration) => {
            const participant =
              registration.user?.fullName ?? registration.guestName ?? "Unknown Participant";
            const clubId = registration.user?.clubId ?? "Guest";
            const phone = registration.user?.phoneNumber ?? registration.guestPhoneNumber;
            const blocker = inviteBlocker(registration);

            return (
              <div
                key={registration.id}
                className={registration.isGuest ? `${styles.card} ${styles.guestCard}` : styles.card}
              >
                <div>
                  <div className={styles.nameRow}>
                    <h3>{participant}</h3>
                    {registration.isGuest && <span className={styles.guestBadge}>Guest</span>}
                    {blocker === "Not paid yet" && <span className={styles.unpaidBadge}>Not paid yet</span>}
                  </div>
                  <p>{clubId}</p>
                  {phone && (
                    <div className={styles.phoneRow}>
                      <p className={styles.phoneHint}>{phone}</p>
                      <button
                        type="button"
                        className={styles.copyButton}
                        onClick={() => copyText(registration.id, phone)}
                        aria-label="Copy phone number"
                      >
                        {copiedId === registration.id ? (
                          <>
                            <Check size={12} /> Copied
                          </>
                        ) : (
                          <>
                            <Copy size={12} /> Copy
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <div className={styles.status}>
                  <div className={styles.statusRow}>
                    {registration.whatsappInviteSentAt ? (
                      <strong className={styles.success}>
                        <CheckCircle2 size={15} /> Invite Sent
                      </strong>
                    ) : (
                      <strong className={styles.warning}>
                        <MessageCircle size={15} /> Not Sent
                      </strong>
                    )}

                    <button
                      className={styles.sendButton}
                      disabled={sendingId === registration.id || !groupLink || !!blocker || bulkSending}
                      title={blocker ?? (!groupLink ? "Save the group link first" : undefined)}
                      onClick={() => sendInvite(registration.id)}
                    >
                      {sendingId === registration.id
                        ? "Sending..."
                        : registration.whatsappInviteSentAt
                        ? "Resend"
                        : "Email Link"}
                    </button>
                  </div>

                  <div className={styles.statusRow}>
                    {registration.whatsappGroupJoined ? (
                      <strong className={styles.success}>
                        <CheckCircle2 size={15} /> In Group
                      </strong>
                    ) : (
                      <strong className={styles.warning}>
                        <XCircle size={15} /> Not Joined Yet
                      </strong>
                    )}

                    <button
                      className={registration.whatsappGroupJoined ? styles.undoButton : styles.sendButton}
                      disabled={togglingId === registration.id}
                      onClick={() => toggleJoined(registration.id, registration.whatsappGroupJoined)}
                    >
                      {togglingId === registration.id
                        ? "Updating..."
                        : registration.whatsappGroupJoined
                        ? "Undo"
                        : "Mark Joined"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
