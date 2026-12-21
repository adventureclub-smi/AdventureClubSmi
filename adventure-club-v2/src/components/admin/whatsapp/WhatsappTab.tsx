"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import {
  Search,
  CheckCircle2,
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
  guestYear?: string | null;
  whatsappInviteSentAt: string | null;
  whatsappGroupJoined: boolean;
  whatsappLinkClickedAt?: string | null;
  initialPaymentPaid?: boolean;
  finalPaymentPaid?: boolean;
  finalPaymentPaidAtOnce?: boolean;
  offlinePaymentVerified?: boolean;
  user: {
    fullName: string;
    clubId: string;
    phoneNumber?: string;
    year?: string | null;
  } | null;
};

type FilterOption = "all" | "notSent" | "sent" | "joined" | "notJoined";

const FILTER_OPTIONS: { value: FilterOption; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "notSent", label: "Invite Not Sent" },
  { value: "sent", label: "Invite Sent" },
  { value: "joined", label: "In Group" },
  { value: "notJoined", label: "Not in Group Yet" },
];

type SortOption = "registered" | "nameAsc" | "nameDesc" | "year" | "notJoinedFirst";

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "registered", label: "Sort: Registered first" },
  { value: "nameAsc", label: "Sort: Name A → Z" },
  { value: "nameDesc", label: "Sort: Name Z → A" },
  { value: "year", label: "Sort: Year (1st → 4th)" },
  { value: "notJoinedFirst", label: "Sort: Not in group first" },
];

const nameOf = (r: WhatsappRegistration) => r.user?.fullName ?? r.guestName ?? "";
const yearOf = (r: WhatsappRegistration) => (r.isGuest ? r.guestYear : r.user?.year) || null;

// "1st Year", "2", "Year 3" all rank by their first number; blanks go last.
function yearRank(year: string | null) {
  const n = parseInt((year ?? "").replace(/\D+/g, " ").trim(), 10);
  return Number.isFinite(n) ? n : 99;
}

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
  const [sortBy, setSortBy] = useState<SortOption>("registered");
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
    const paidAtOnce = registration.finalPaymentPaid && registration.finalPaymentPaidAtOnce;
    if (!isFree && !registration.initialPaymentPaid && !registration.offlinePaymentVerified && !paidAtOnce) {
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

  // Already emailed but still not ticked as in the group — re-sending gives
  // them the tracked button, so a tap ticks them in automatically.
  const invitedNotJoined = useMemo(
    () =>
      registrations.filter(
        (r) => r.whatsappInviteSentAt && !r.whatsappGroupJoined && !inviteBlocker(r)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registrations, isFree]
  );

  async function sendToEveryone() {
    const resend = readyToInvite.length === 0;
    const targets = resend ? invitedNotJoined : readyToInvite;
    if (!groupLink || targets.length === 0) return;
    const who = `${targets.length} ${targets.length === 1 ? "person" : "people"}`;
    if (
      !confirm(
        resend
          ? `Re-email the WhatsApp group link to ${who} not in the group yet? Tapping it in the email will tick them as in the group.`
          : `Email the WhatsApp group link to ${who}?`
      )
    ) {
      return;
    }

    setBulkSending(true);
    let sent = 0;
    let failed = 0;
    for (let i = 0; i < targets.length; i++) {
      setBulkProgress(`Sending ${i + 1} of ${targets.length}...`);
      if (await sendInvite(targets[i].id, true)) sent++;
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
    const matching = registrations.filter((registration) => {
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

    // registrations arrive in sign-up order, which "registered" keeps.
    const byName = (a: WhatsappRegistration, b: WhatsappRegistration) =>
      nameOf(a).localeCompare(nameOf(b));
    switch (sortBy) {
      case "nameAsc":
        return [...matching].sort(byName);
      case "nameDesc":
        return [...matching].sort((a, b) => byName(b, a));
      case "year":
        return [...matching].sort(
          (a, b) => yearRank(yearOf(a)) - yearRank(yearOf(b)) || byName(a, b)
        );
      case "notJoinedFirst":
        return [...matching].sort(
          (a, b) => Number(a.whatsappGroupJoined) - Number(b.whatsappGroupJoined) || byName(a, b)
        );
      default:
        return matching;
    }
  }, [registrations, search, filterBy, sortBy]);

  // When sorted by year, a heading starts each year's block.
  const yearCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filtered) {
      const key = yearOf(r) || "Year not set";
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [filtered]);

  if (loading) {
    return <div className={styles.loading}>Loading WhatsApp list...</div>;
  }

  const linkChanged = linkDraft.trim() !== (groupLink ?? "");

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <p>
          {isFree
            ? `Everyone approved for this ${noun}`
            : "Everyone whose initial payment is verified"}
          : share the WhatsApp group link and keep track of who&apos;s joined.
          {!isFree && " People appear here once their initial payment is verified."}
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
          disabled={
            !groupLink || bulkSending || (readyToInvite.length === 0 && invitedNotJoined.length === 0)
          }
        >
          <Mail size={16} />
          {bulkSending
            ? bulkProgress
            : readyToInvite.length > 0
            ? `Email the link to ${readyToInvite.length} not invited yet`
            : invitedNotJoined.length > 0
            ? `Re-email the link to ${invitedNotJoined.length} not in the group`
            : "Everyone who can be emailed has the link"}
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

        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortOption)}>
          {SORT_OPTIONS.map((opt) => (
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
          <span>{isFree ? "Approved" : "Paid initial"}</span>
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

      {/* One compact row per person: who, link emailed, in the group. */}
      <div className={styles.rows}>
        <div className={styles.rowHead} aria-hidden="true">
          <span>Name</span>
          <span>Link emailed</span>
          <span>In group</span>
        </div>

        {filtered.length === 0 ? (
          <div className={styles.empty}>
            {isFree ? "No approved participants found." : "Nobody's initial payment is verified yet."}
          </div>
        ) : (
          filtered.map((registration, index) => {
            const yearKey = yearOf(registration) || "Year not set";
            const yearHeading =
              sortBy === "year" &&
              (index === 0 || (yearOf(filtered[index - 1]) || "Year not set") !== yearKey) ? (
                <div className={styles.yearBreak}>
                  {yearKey} <span>({yearCounts.get(yearKey)})</span>
                </div>
              ) : null;
            const participant =
              registration.user?.fullName ?? registration.guestName ?? "Unknown Participant";
            const phone = registration.user?.phoneNumber ?? registration.guestPhoneNumber;
            const blocker = inviteBlocker(registration);
            const sent = !!registration.whatsappInviteSentAt;
            const joined = registration.whatsappGroupJoined;

            return (
              <Fragment key={registration.id}>
              {yearHeading}
              <div className={joined ? `${styles.row} ${styles.rowJoined}` : styles.row}>
                <div className={styles.who}>
                  <strong>
                    {participant}
                    {registration.isGuest && <span className={styles.guestBadge}>Guest</span>}
                  </strong>
                  {phone ? (
                    <button
                      type="button"
                      className={styles.phoneCopy}
                      onClick={() => copyText(registration.id, phone)}
                      aria-label={`Copy ${participant}'s number`}
                    >
                      {phone}
                      {copiedId === registration.id ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  ) : (
                    <span className={styles.noPhone}>No phone</span>
                  )}
                  {joined && registration.whatsappLinkClickedAt && (
                    <span className={styles.viaLink}>
                      Ticked by tapping the email link ·{" "}
                      {new Date(registration.whatsappLinkClickedAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                  )}
                </div>

                <div className={styles.inviteCell}>
                  {sent && <CheckCircle2 size={16} className={styles.sentIcon} aria-label="Link emailed" />}
                  <button
                    type="button"
                    className={sent ? styles.resendButton : styles.emailButton}
                    disabled={sendingId === registration.id || !groupLink || !!blocker || bulkSending}
                    title={blocker ?? (!groupLink ? "Save the group link first" : undefined)}
                    onClick={() => sendInvite(registration.id)}
                  >
                    {sendingId === registration.id ? "..." : sent ? "Resend" : "Email"}
                  </button>
                </div>

                <div className={styles.joinedCell}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={joined}
                    aria-label={`${participant} is in the group`}
                    className={joined ? styles.tickOn : styles.tickOff}
                    disabled={togglingId === registration.id}
                    onClick={() => toggleJoined(registration.id, joined)}
                  >
                    {joined ? <Check size={20} strokeWidth={3} /> : null}
                  </button>
                </div>
              </div>
              </Fragment>
            );
          })
        )}
      </div>
    </div>
  );
}
