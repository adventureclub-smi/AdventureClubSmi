"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import styles from "@/app/admin/treks/[id]/layout.module.scss";

type Tab = {
  title: string;
  href: string;
};

// Desktop: a row of tabs. Phone: a row of 13 tabs only ever shows 3 and
// hides the rest off-screen, so it becomes one big "Section" picker that
// opens the phone's own list — every section one thumb-tap away.
export default function TrekTabs({
  tabs,
}: {
  tabs: Tab[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const current = tabs.find((tab) => tab.href === pathname) ?? tabs[0];

  return (
    <>
      <nav className={styles.tabs} data-no-print>
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={pathname === tab.href ? styles.active : ""}
          >
            {tab.title}
          </Link>
        ))}
      </nav>

      <label className={styles.sectionPicker} data-no-print>
        <span>Section</span>
        <select
          value={current?.href}
          onChange={(e) => router.push(e.target.value)}
          aria-label="Go to section"
        >
          {tabs.map((tab) => (
            <option key={tab.href} value={tab.href}>
              {tab.title === "Overview" ? "Overview · what needs doing" : tab.title}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
