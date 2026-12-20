import { ReactNode } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import styles from "./layout.module.scss";
import TrekTabs from "@/components/admin/TrekTabs";
import PageHeader from "@/components/admin/shared/PageHeader";
import { CalendarDays, Mountain, Wallet, Users } from "lucide-react";
import { getCurrentUser } from "@/lib/current-user";
import { getAdminAccessLevel, type AdminAccessLevel } from "@/lib/admin-access";

// Mirrors the sidebar's per-tier filtering, but keyed by tab title since a
// trek's tabs all share one URL prefix (/admin/treks/[id]/...) rather than
// each having its own top-level sidebar href.
const TABS_BY_ACCESS: Record<AdminAccessLevel, string[] | null> = {
  FULL: null,
  FINANCE: ["Finance", "Reports", "Refunds", "Booking", "Payments"],
  VISUAL: ["Booking", "Gallery"],
  BOOKING: ["Booking"],
  CORE: [],
  NONE: [],
};

export default async function TrekLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const trek = await prisma.trek.findUnique({
    where: { id },
  });

  if (!trek) {
    return <h1>Trek not found.</h1>;
  }

  // A Campus Event is a Trek row under the hood, but it has its own
  // purpose-built admin page (registrations, team allocation, fixtures,
  // points table, bracket, check-in) — none of this trek-shaped layout
  // (payments, bond forms, trip centre, booking, refunds...) applies to
  // it, so any link that lands here gets sent to the right place instead.
  if (trek.type === "EVENT") {
    redirect(`/admin/events/${id}`);
  }

  const user = await getCurrentUser();
  const accessLevel = user ? getAdminAccessLevel(user) : "NONE";
  const allowedTabs = TABS_BY_ACCESS[accessLevel];

  // Free treks/workshops auto-verify "payment" on approval (nothing to
  // actually collect) and skip the liability waiver entirely — Payments and
  // Bond Forms would just be permanently empty tabs. WhatsApp group
  // logistics takes their place instead, since that's the one thing admins
  // still need to do by hand for a free entry.
  const isFreeEntry = trek.price === 0;

  const tabs = [
    { title: "Overview", href: `/admin/treks/${id}` },
    { title: "Registrations", href: `/admin/treks/${id}/registrations` },
    ...(isFreeEntry
      ? [{ title: "WhatsApp", href: `/admin/treks/${id}/whatsapp` }]
      : [
          { title: "Payments", href: `/admin/treks/${id}/payments` },
          { title: "WhatsApp", href: `/admin/treks/${id}/whatsapp` },
          { title: "Bond Forms", href: `/admin/treks/${id}/bond-forms` },
        ]),
    { title: "Attendance", href: `/admin/treks/${id}/attendance` },
    { title: "Trip Centre", href: `/admin/treks/${id}/trip-centre` },
    { title: "Certificates", href: `/admin/treks/${id}/certificates` },
    { title: "Booking", href: `/admin/treks/${id}/booking` },
    { title: "Refunds", href: `/admin/treks/${id}/refunds` },
    { title: "Finance", href: `/admin/treks/${id}/finance` },
    { title: "Gallery", href: `/admin/treks/${id}/gallery` },
    { title: "Reports", href: `/admin/treks/${id}/reports` },
    { title: "Notify List", href: `/admin/treks/${id}/notify-list` },
  ].filter((tab) => !allowedTabs || allowedTabs.includes(tab.title));

  return (
    <div className={styles.container}>
      <PageHeader
        title={trek.title}
        breadcrumb={[
          { label: "Admin", href: "/admin" },
          trek.type === "WORKSHOP"
            ? { label: "Workshops", href: "/admin/workshops" }
            : { label: "Treks", href: "/admin/treks" },
          { label: trek.title },
        ]}
      />

      <div className={styles.stats}>
        <span>
          <CalendarDays size={14} /> {new Date(trek.date).toLocaleDateString()}
        </span>
        {trek.type !== "WORKSHOP" && (
          <span>
            <Mountain size={14} /> {trek.difficulty}
          </span>
        )}
        <span>
          <Wallet size={14} /> ₹{trek.price}
        </span>
        <span>
          <Users size={14} /> {trek.seats} Seats
        </span>
      </div>

      <TrekTabs tabs={tabs} />

      <div className={styles.content}>{children}</div>
    </div>
  );
}
