"use client";

import { useEffect, useMemo, useState } from "react";
import type React from "react";
import type { CSSProperties } from "react";
import Image from "next/image";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  Copy,
  Download,
  IdCard,
  MessageCircle,
  Pencil,
  UserRound,
} from "lucide-react";

import styles from "./BookingManager.module.scss";
import { isOtherDepartment, shortInstitution } from "@/lib/academic-options";
import PermitMerger from "./PermitMerger";

type Person = {
  registrationId: string;
  registrationNumber: string;
  clubId: string | null;
  baseName: string;
  nameOverride: string | null;
  phoneNumber: string | null;
  isGuest: boolean;
  year: string | null;
  institution: string | null;
  status: string;
  govtIdType: string | null;
  govtIdNumber: string | null;
  govtIdImageUrl: string | null;
  passportPhotoUrl: string | null;
  govtIdStatus: string;
  bookingAssignedTo: string | null;
  // Not paid yet, but pulled up into the main list by an admin.
  movedUp?: boolean;
  permitBooked?: boolean;
};

// Gives each core member a stable, distinct color for their card header/
// avatar — so at a glance you can tell whose group is whose without reading
// every name, even scrolling past a long list of them.
const MEMBER_COLORS = [
  "#00a073",
  "#f59e0b",
  "#3b82f6",
  "#ec4899",
  "#a855f7",
  "#14b8a6",
  "#ef4444",
  "#84cc16",
];

function memberColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return MEMBER_COLORS[Math.abs(hash) % MEMBER_COLORS.length];
}

type SortKey = "nameAsc" | "nameDesc" | "year" | "missing";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "nameAsc", label: "Name A → Z" },
  { value: "nameDesc", label: "Name Z → A" },
  { value: "year", label: "Year (1st → 4th)" },
  { value: "missing", label: "Missing ID / photo first" },
];

const nameOf = (p: Person) => p.nameOverride || p.baseName;
const hasGovtId = (p: Person) => !!(p.govtIdNumber || p.govtIdImageUrl);
const hasPhoto = (p: Person) => !!p.passportPhotoUrl;

// "1st Year", "2", "Year 3" all rank by their first number; blanks go last.
function yearRank(year: string | null) {
  const n = parseInt((year ?? "").replace(/\D+/g, " ").trim(), 10);
  return Number.isFinite(n) ? n : 99;
}

function sortPeople(list: Person[], sort: SortKey) {
  const byName = (a: Person, b: Person) => nameOf(a).localeCompare(nameOf(b));
  return [...list].sort((a, b) => {
    switch (sort) {
      case "nameDesc":
        return byName(b, a);
      case "year":
        return yearRank(a.year) - yearRank(b.year) || byName(a, b);
      case "missing": {
        const missing = (p: Person) => (hasGovtId(p) ? 0 : 1) + (hasPhoto(p) ? 0 : 1);
        return missing(b) - missing(a) || byName(a, b);
      }
      default:
        return byName(a, b);
    }
  });
}

// SMI students first (with year breaks), then everyone from other
// departments in their own block under a separate heading — they're booked
// and charged differently, so they shouldn't blend into the year groups.
function withYearBreaks(
  list: Person[],
  sort: SortKey,
  render: (person: Person) => React.ReactNode,
  as: "div" | "li" = "div"
) {
  const others = list.filter((p) => isOtherDepartment(p.institution));
  if (others.length === 0) return yearBlocks(list, sort, render, as);
  const smi = list.filter((p) => !isOtherDepartment(p.institution));
  const Tag = as;
  return [
    ...yearBlocks(smi, sort, render, as),
    <Tag
      key="other-dept-break"
      className={`${styles.yearBreak} ${styles.otherDeptBreak} ${smi.length === 0 ? styles.yearBreakFirst : ""}`}
    >
      Other departments <span>({others.length})</span>
    </Tag>,
    ...others.map(render),
  ];
}

// When sorted by year, a small heading (with a gap above it) starts each
// year's block, so 1st / 2nd / 3rd years read as separate groups.
function yearBlocks(
  list: Person[],
  sort: SortKey,
  render: (person: Person) => React.ReactNode,
  as: "div" | "li" = "div"
) {
  if (sort !== "year") return list.map(render);

  const counts = new Map<string, number>();
  for (const p of list) {
    const key = p.year || "Year not set";
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const out: React.ReactNode[] = [];
  let last: string | null = null;
  list.forEach((person, i) => {
    const key = person.year || "Year not set";
    if (key !== last) {
      const Tag = as;
      out.push(
        <Tag key={`year-${key}-${i}`} className={`${styles.yearBreak} ${i === 0 ? styles.yearBreakFirst : ""}`}>
          {key} <span>({counts.get(key)})</span>
        </Tag>
      );
      last = key;
    }
    out.push(render(person));
  });
  return out;
}

const STATUS_WORDS: Record<string, string> = {
  WAITING: "Waiting",
  APPROVED: "Approved",
  WAITLIST: "Waitlist",
  TIMED_OUT: "Timed out",
  COMPLETED: "Completed",
  MISSED: "Missed",
};

function SortPicker({ value, onChange }: { value: SortKey; onChange: (v: SortKey) => void }) {
  return (
    <label className={styles.sortButton}>
      <ArrowUpDown size={15} />
      <span className={styles.srOnly}>Sort by</span>
      <select value={value} onChange={(e) => onChange(e.target.value as SortKey)}>
        {SORT_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function DocChips({ person }: { person: Person }) {
  return (
    <div className={styles.docChips}>
      <span className={hasGovtId(person) ? styles.docOk : styles.docMissing}>
        {hasGovtId(person) ? <Check size={12} /> : null}
        Govt ID{hasGovtId(person) ? "" : ": Not submitted"}
      </span>
      <span className={hasPhoto(person) ? styles.docOk : styles.docMissing}>
        {hasPhoto(person) ? <Check size={12} /> : null}
        Passport photo{hasPhoto(person) ? "" : ": Not submitted"}
      </span>
    </div>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase();
}

function whatsappHref(phoneNumber: string | null) {
  if (!phoneNumber) return null;

  const digits = phoneNumber.replace(/\D/g, "");
  const withCountryCode = digits.length === 10 ? `91${digits}` : digits;

  return `https://wa.me/${withCountryCode}`;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      type="button"
      className={styles.copyButton}
      onClick={copy}
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

function PersonRow({
  person,
  coreMembers,
  onAssign,
  onEditName,
  onEditGovtId,
  onMoveBack,
  onTogglePermit,
}: {
  person: Person;
  coreMembers: string[];
  onAssign: (registrationId: string, value: string) => void;
  onEditName: (registrationId: string, value: string) => void;
  onEditGovtId: (registrationId: string, value: string) => void;
  onMoveBack: (registrationId: string) => void;
  onTogglePermit: (registrationId: string, booked: boolean) => void;
}) {
  const waHref = whatsappHref(person.phoneNumber);
  const [editingName, setEditingName] = useState(false);
  const [editingId, setEditingId] = useState(false);
  const displayName = person.nameOverride || person.baseName;

  return (
    <div
      className={`${styles.row} ${person.movedUp ? styles.rowMovedUp : ""} ${person.permitBooked ? styles.rowPermitBooked : ""}`}
    >
      <div className={styles.identity}>
        <div className={styles.nameLine}>
          {editingName ? (
            <input
              autoFocus
              className={styles.inlineInput}
              defaultValue={displayName}
              placeholder={person.baseName}
              onClick={(e) => e.stopPropagation()}
              onBlur={(e) => {
                onEditName(person.registrationId, e.target.value);
                setEditingName(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") setEditingName(false);
              }}
            />
          ) : (
            <>
              <strong>{displayName}</strong>
              <CopyButton value={displayName} label="name" />
              <button
                type="button"
                className={styles.editButton}
                onClick={() => setEditingName(true)}
                aria-label="Edit name for booking"
                title={
                  person.nameOverride
                    ? `Booking-only correction (account name: ${person.baseName})`
                    : "Edit name for booking (doesn't change their account)"
                }
              >
                <Pencil size={12} />
              </button>
            </>
          )}
          {person.isGuest && <span className={styles.guestTag}>Guest</span>}
          {person.movedUp && (
            <>
              <span className={styles.movedUpTag} title="Hasn't paid the initial amount yet — moved up by an admin">
                Not paid · moved up
              </span>
              <button
                type="button"
                className={styles.moveButton}
                onClick={() => onMoveBack(person.registrationId)}
                title="Send back to Registered, initial not paid"
              >
                <ArrowDown size={12} /> Move back
              </button>
            </>
          )}
          {isOtherDepartment(person.institution) && (
            <span className={styles.otherDeptTag} title={person.institution ?? undefined}>
              {shortInstitution(person.institution)}
            </span>
          )}
        </div>

        <span className={styles.regNumber}>
          {person.clubId ? <strong className={styles.clubId}>{person.clubId}</strong> : null}
          {person.clubId ? " · " : ""}
          {person.registrationNumber}
          {person.year ? ` · ${person.year}` : ""}
        </span>
      </div>

      <div className={styles.phoneCell}>
        {person.phoneNumber ? (
          waHref ? (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.whatsappLink}
            >
              <MessageCircle size={14} /> {person.phoneNumber}
            </a>
          ) : (
            <span>{person.phoneNumber}</span>
          )
        ) : (
          <span className={styles.muted}>No phone on file</span>
        )}
      </div>

      <div className={styles.idCell}>
        {editingId ? (
          <input
            autoFocus
            className={styles.inlineInput}
            defaultValue={person.govtIdNumber ?? ""}
            placeholder="PAN / Govt ID number"
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              onEditGovtId(person.registrationId, e.target.value);
              setEditingId(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setEditingId(false);
            }}
          />
        ) : (
          <div className={styles.idNumberLine}>
            {person.govtIdNumber ? (
              <>
                <span>
                  {person.govtIdType ? `${person.govtIdType}: ` : ""}
                  {person.govtIdNumber}
                </span>
                <CopyButton value={person.govtIdNumber} label="Govt ID number" />
              </>
            ) : (
              <span className={styles.muted}>Govt ID: Not submitted</span>
            )}
            {!person.isGuest && (
              <button
                type="button"
                className={styles.editButton}
                onClick={() => setEditingId(true)}
                aria-label={person.govtIdNumber ? "Edit govt ID number" : "Add govt ID number"}
                title={person.govtIdNumber ? "Edit govt ID number" : "Add govt ID number"}
              >
                <Pencil size={12} />
              </button>
            )}
          </div>
        )}
        <span className={hasPhoto(person) ? styles.photoOk : styles.photoMissing}>
          {hasPhoto(person) ? "✓ Passport photo" : "Passport photo: Not submitted"}
          {hasPhoto(person) && (
            <a
              href={`/api/admin/booking/photo/${person.registrationId}`}
              download
              className={styles.photoDownload}
              title="Download as JPG under 1 MB"
            >
              <Download size={11} /> JPG &lt;1MB
            </a>
          )}
        </span>
      </div>

      <div className={styles.idImageCell}>
        {person.govtIdImageUrl ? (
          <a
            href={person.govtIdImageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.idImageWrap}
          >
            <Image
              src={person.govtIdImageUrl}
              alt={`${displayName} Govt ID`}
              fill
              sizes="60px"
              className={styles.idImage}
            />
          </a>
        ) : (
          <div className={styles.idImagePlaceholder} title="No ID photo">
            <IdCard size={18} />
          </div>
        )}

        {/* Passport-size photo: the forest department now needs one too. */}
        {person.passportPhotoUrl ? (
          <a
            href={person.passportPhotoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`${styles.idImageWrap} ${styles.passportShape}`}
            title="Passport-size photo"
          >
            <Image
              src={person.passportPhotoUrl}
              alt={`${displayName} passport photo`}
              fill
              sizes="40px"
              className={styles.idImage}
            />
          </a>
        ) : (
          <div
            className={`${styles.idImagePlaceholder} ${styles.passportShape}`}
            title="No passport photo yet"
          >
            <UserRound size={16} />
          </div>
        )}
      </div>

      <div className={styles.assignCell}>
        <input
          list="core-members"
          placeholder="Assign core member..."
          defaultValue={person.bookingAssignedTo || ""}
          onBlur={(e) => onAssign(person.registrationId, e.target.value)}
        />
        <label className={`${styles.permitCheck} ${person.permitBooked ? styles.permitCheckOn : ""}`}>
          <input
            type="checkbox"
            checked={!!person.permitBooked}
            onChange={(e) => onTogglePermit(person.registrationId, e.target.checked)}
          />
          {person.permitBooked ? "Permit booked" : "Permit not booked"}
        </label>
      </div>

      <datalist id="core-members">
        {coreMembers.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
    </div>
  );
}

export default function BookingManager({ trekId, trekTitle }: { trekId: string; trekTitle?: string }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [unpaid, setUnpaid] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<SortKey>("year");
  const [unpaidSort, setUnpaidSort] = useState<SortKey>("year");
  const [unpaidOpen, setUnpaidOpen] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const res = await fetch(`/api/admin/booking/${trekId}`);
        const data = await res.json();
        if (active && res.ok) {
          setPeople(Array.isArray(data.paid) ? data.paid : []);
          setUnpaid(Array.isArray(data.unpaid) ? data.unpaid : []);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [trekId]);

  async function handleAssign(registrationId: string, value: string) {
    const trimmed = value.trim() || null;

    setPeople((prev) =>
      prev.map((p) =>
        p.registrationId === registrationId
          ? { ...p, bookingAssignedTo: trimmed }
          : p
      )
    );

    await fetch(`/api/admin/booking/${trekId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ registrationId, bookingAssignedTo: trimmed }),
    });
  }

  async function handleEditName(registrationId: string, value: string) {
    const trimmed = value.trim() || null;

    setPeople((prev) =>
      prev.map((p) =>
        p.registrationId === registrationId ? { ...p, nameOverride: trimmed } : p
      )
    );

    await fetch(`/api/admin/booking/${trekId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ registrationId, name: trimmed }),
    });
  }

  async function handleEditGovtId(registrationId: string, value: string) {
    const trimmed = value.trim() || null;

    setPeople((prev) =>
      prev.map((p) =>
        p.registrationId === registrationId ? { ...p, govtIdNumber: trimmed } : p
      )
    );

    await fetch(`/api/admin/booking/${trekId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ registrationId, govtIdNumber: trimmed }),
    });
  }

  async function handleTogglePermit(registrationId: string, booked: boolean) {
    setPeople((prev) =>
      prev.map((p) => (p.registrationId === registrationId ? { ...p, permitBooked: booked } : p))
    );

    const res = await fetch(`/api/admin/booking/${trekId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ registrationId, permitBooked: booked }),
    });
    if (!res.ok) {
      setPeople((prev) =>
        prev.map((p) => (p.registrationId === registrationId ? { ...p, permitBooked: !booked } : p))
      );
    }
  }

  // Moves someone between "Registered, initial not paid" and the main list
  // (temporary, marked "Not paid · moved up") without them having paid.
  async function handleMove(registrationId: string, up: boolean) {
    if (up) {
      const person = unpaid.find((p) => p.registrationId === registrationId);
      if (!person) return;
      setUnpaid((prev) => prev.filter((p) => p.registrationId !== registrationId));
      setPeople((prev) => [...prev, { ...person, movedUp: true }]);
    } else {
      const person = people.find((p) => p.registrationId === registrationId);
      if (!person) return;
      setPeople((prev) => prev.filter((p) => p.registrationId !== registrationId));
      setUnpaid((prev) => [...prev, { ...person, movedUp: false }]);
    }

    await fetch(`/api/admin/booking/${trekId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ registrationId, movedUp: up }),
    });
  }

  const coreMembers = useMemo(
    () =>
      Array.from(
        new Set(
          people
            .map((p) => p.bookingAssignedTo)
            .filter((v): v is string => !!v)
        )
      ).sort(),
    [people]
  );

  const groups = useMemo(() => {
    const sorted = sortPeople(people, sort);

    const byMember = new Map<string, Person[]>();
    const unassigned: Person[] = [];

    for (const person of sorted) {
      if (!person.bookingAssignedTo) {
        unassigned.push(person);
        continue;
      }

      const list = byMember.get(person.bookingAssignedTo) || [];
      list.push(person);
      byMember.set(person.bookingAssignedTo, list);
    }

    return {
      assigned: Array.from(byMember.entries()).sort(([a], [b]) =>
        a.localeCompare(b)
      ),
      unassigned,
    };
  }, [people, sort]);

  const unpaidSorted = useMemo(() => sortPeople(unpaid, unpaidSort), [unpaid, unpaidSort]);

  return (
    <div className={styles.container}>
      <p className={styles.hint}>
        Everyone who has paid the initial amount for this trek — for booking
        government permits. Assign each person to the core member who will
        book their permit.
      </p>

      <PermitMerger trekTitle={trekTitle} />

      <div className={styles.toolbar}>
        <SortPicker value={sort} onChange={setSort} />

        <span className={styles.count}>
          <UserRound size={14} /> {people.filter((p) => !p.movedUp).length} paid
          {people.some((p) => p.movedUp) && ` · ${people.filter((p) => p.movedUp).length} moved up`}
          {" · "}
          {people.filter((p) => !hasGovtId(p)).length} no ID
          {" · "}
          {people.filter((p) => !hasPhoto(p)).length} no photo
          {" · "}
          {people.filter((p) => p.permitBooked).length}/{people.length} permits booked
        </span>
      </div>

      {loading ? (
        <p className={styles.hint}>Loading...</p>
      ) : people.length === 0 ? (
        <div className={styles.empty}>
          No one has completed the initial payment for this trek yet.
        </div>
      ) : (
        <div className={styles.groups}>
          {groups.assigned.map(([member, list]) => {
            const color = memberColor(member);

            return (
              <section
                key={member}
                className={styles.group}
                style={{ "--member-color": color } as CSSProperties}
              >
                <h3>
                  <span className={styles.avatar}>{initials(member)}</span>
                  {member} <span className={styles.groupCount}>({list.length})</span>
                </h3>

                <div className={styles.list}>
                  {withYearBreaks(list, sort, (person) => (
                    <PersonRow
                      key={person.registrationId}
                      person={person}
                      coreMembers={coreMembers}
                      onAssign={handleAssign}
                      onEditName={handleEditName}
                      onEditGovtId={handleEditGovtId}
                      onMoveBack={(id) => handleMove(id, false)}
                      onTogglePermit={handleTogglePermit}
                    />
                  ))}
                </div>
              </section>
            );
          })}

          <section className={`${styles.group} ${styles.unassignedGroup}`}>
            <h3>
              Unassigned <span className={styles.groupCount}>({groups.unassigned.length})</span>
            </h3>

            <div className={styles.list}>
              {withYearBreaks(groups.unassigned, sort, (person) => (
                <PersonRow
                  key={person.registrationId}
                  person={person}
                  coreMembers={coreMembers}
                  onAssign={handleAssign}
                  onEditName={handleEditName}
                  onEditGovtId={handleEditGovtId}
                  onMoveBack={(id) => handleMove(id, false)}
                  onTogglePermit={handleTogglePermit}
                />
              ))}
            </div>
          </section>
        </div>
      )}

      {!loading && (
        <section className={styles.unpaidSection}>
          <button
            type="button"
            className={styles.unpaidToggle}
            aria-expanded={unpaidOpen}
            onClick={() => setUnpaidOpen((v) => !v)}
          >
            <span>
              Registered, initial not paid
              <span className={styles.groupCount}> ({unpaid.length})</span>
            </span>
            <ChevronDown size={18} className={unpaidOpen ? styles.chevronOpen : ""} />
          </button>

          {unpaidOpen && (
            <div className={styles.unpaidBody}>
              {unpaid.length === 0 ? (
                <p className={styles.hint}>Everyone who registered has paid the initial amount.</p>
              ) : (
                <>
                  <div className={styles.toolbar}>
                    <SortPicker value={unpaidSort} onChange={setUnpaidSort} />
                    <span className={styles.count}>
                      {unpaid.filter((p) => !hasGovtId(p)).length} no ID ·{" "}
                      {unpaid.filter((p) => !hasPhoto(p)).length} no photo
                    </span>
                  </div>

                  <ul className={styles.unpaidList}>
                    {withYearBreaks(unpaidSorted, unpaidSort, (person) => {
                      const waHref = whatsappHref(person.phoneNumber);
                      return (
                        <li key={person.registrationId} className={styles.unpaidRow}>
                          <div className={styles.unpaidWho}>
                            <strong>
                              {nameOf(person)}
                              {person.isGuest && <span className={styles.guestTag}>Guest</span>}
                              {isOtherDepartment(person.institution) && (
                                <span className={styles.otherDeptTag} title={person.institution ?? undefined}>
                                  {shortInstitution(person.institution)}
                                </span>
                              )}
                            </strong>
                            <span className={styles.regNumber}>
                              {person.clubId ? `${person.clubId} · ` : ""}
                              {person.registrationNumber}
                              {person.year ? ` · ${person.year}` : ""}
                              {" · "}
                              {STATUS_WORDS[person.status] ?? person.status}
                            </span>
                          </div>

                          <div className={styles.unpaidPhone}>
                            {person.phoneNumber ? (
                              waHref ? (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={styles.whatsappLink}
                                >
                                  <MessageCircle size={14} /> {person.phoneNumber}
                                </a>
                              ) : (
                                <span>{person.phoneNumber}</span>
                              )
                            ) : (
                              <span className={styles.muted}>No phone on file</span>
                            )}
                          </div>

                          <DocChips person={person} />

                          <button
                            type="button"
                            className={styles.moveButton}
                            onClick={() => handleMove(person.registrationId, true)}
                            title="Move to the main list for now (marked Not paid)"
                          >
                            <ArrowUp size={12} /> Move up
                          </button>
                        </li>
                      );
                    }, "li")}
                  </ul>
                </>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
