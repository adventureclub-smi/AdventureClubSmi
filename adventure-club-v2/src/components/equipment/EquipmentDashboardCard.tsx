"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Backpack, CalendarDays, TriangleAlert, User } from "lucide-react";

import { daysUntilReturn, formatEquipmentDate, isOverdue } from "@/lib/equipment-shared";
import styles from "./EquipmentDashboardCard.module.scss";

type Checkout = {
  id: string;
  status: string;
  purpose: string;
  presidentApprovedByName?: string | null;
  equipmentHeadApprovedByName?: string | null;
  takenByName: string;
  takenByPhone: string | null;
  takeOutDate: string;
  returnDate: string;
  items: { equipmentId: string; name: string; quantity: number }[];
};

type Data = {
  me: { isFacultyHead: boolean; canApprove: boolean; approvalSlot: "president" | "equipmentHead" | null };
  checkouts: Checkout[];
};

function dueText(checkout: Checkout) {
  const days = daysUntilReturn(checkout.returnDate);
  if (days < 0) return `Overdue by ${-days} day${days === -1 ? "" : "s"}`;
  if (days === 0) return "Due back today";
  if (days === 1) return "Due back tomorrow";
  return `Due back in ${days} days`;
}

// On the dashboard: the faculty head gets a full "what's out" tracker; core
// team members get a one-line summary with a link. Shows nothing for
// anyone who can't use the equipment system.
export default function EquipmentDashboardCard() {
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/equipment")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json) setData(json);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!data) return null;

  const out = data.checkouts
    .filter((c) => c.status === "APPROVED")
    .sort((a, b) => new Date(a.returnDate).getTime() - new Date(b.returnDate).getTime());
  const pendingList = data.checkouts.filter((c) => c.status === "PENDING");
  const pending = pendingList.length;
  // Requests still missing THIS viewer's approval (President or Equipment Head).
  const needsMe = data.me.approvalSlot
    ? pendingList.filter((c) =>
        data.me.approvalSlot === "president" ? !c.presidentApprovedByName : !c.equipmentHeadApprovedByName
      ).length
    : 0;
  const overdue = out.filter((c) => isOverdue(c)).length;
  const itemsOut = out.reduce((sum, c) => sum + c.items.reduce((s, i) => s + i.quantity, 0), 0);

  if (!data.me.isFacultyHead) {
    return (
      <Link href="/dashboard/equipment" className={styles.strip}>
        <Backpack size={20} />
        <div>
          <strong>Club Equipment</strong>
          <p>
            {itemsOut} item{itemsOut === 1 ? "" : "s"} out
            {overdue > 0 && <span className={styles.danger}> · {overdue} overdue</span>}
            {needsMe > 0 ? (
              <span className={styles.warn}> · {needsMe} waiting for your approval</span>
            ) : (
              pending > 0 && <span className={styles.warn}> · {pending} waiting for approval</span>
            )}
          </p>
        </div>
        <span className={styles.stripAction}>
          Take out / track <ArrowRight size={15} />
        </span>
      </Link>
    );
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div>
          <h2>
            <Backpack size={20} /> Club Equipment Out
          </h2>
          <p className={styles.muted}>Everything taken out of the college store and when it&apos;s due back.</p>
        </div>
        <div className={styles.counts}>
          <div>
            <strong>{itemsOut}</strong>
            <span>Items out</span>
          </div>
          <div className={overdue ? styles.countDanger : undefined}>
            <strong>{overdue}</strong>
            <span>Overdue</span>
          </div>
          <div>
            <strong>{pending}</strong>
            <span>Awaiting approval</span>
          </div>
        </div>
      </div>

      {out.length === 0 ? (
        <p className={styles.empty}>All club equipment is in the store.</p>
      ) : (
        <div className={styles.list}>
          {out.map((checkout) => {
            const late = isOverdue(checkout);
            return (
              <div key={checkout.id} className={late ? styles.rowLate : styles.row}>
                <div className={styles.rowMain}>
                  <strong>{checkout.purpose}</strong>
                  <p>
                    {checkout.items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}
                  </p>
                </div>
                <div className={styles.rowMeta}>
                  <span>
                    <User size={13} /> {checkout.takenByName}
                    {checkout.takenByPhone && (
                      <>
                        {" · "}
                        <a href={`tel:${checkout.takenByPhone}`}>{checkout.takenByPhone}</a>
                      </>
                    )}
                  </span>
                  <span>
                    <CalendarDays size={13} /> {formatEquipmentDate(checkout.takeOutDate)} →{" "}
                    {formatEquipmentDate(checkout.returnDate)}
                  </span>
                </div>
                <span className={late ? styles.badgeLate : styles.badge}>
                  {late && <TriangleAlert size={13} />}
                  {dueText(checkout)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <Link href="/dashboard/equipment" className={styles.openLink}>
        Open full equipment tracker <ArrowRight size={15} />
      </Link>
    </section>
  );
}
