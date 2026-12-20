"use client";

import Link from "next/link";
import {
  registrationFlow,
  nextStep,
  stepHref,
  paymentsFilterFor,
  type FlowRegistration,
  type FlowTrek,
} from "@/lib/admin-registration-flow";
import styles from "./FlowProgress.module.scss";

// One person's progress through the trek's process, shown at the top of the
// admin registration drawer: a dot per step and one clear "next step" card
// that says whether it's waiting on the admin or on the student.
export default function FlowProgress({
  registration,
  trek,
}: {
  registration: FlowRegistration;
  trek: FlowTrek;
}) {
  const steps = registrationFlow(registration, trek);
  const next = nextStep(steps);
  const failed = steps.find((s) => s.key === "request" && s.state === "failed");
  const doneCount = steps.filter((s) => s.state === "done").length;
  const nextIndex = next ? steps.indexOf(next) : -1;

  return (
    <div className={styles.wrap}>
      {/* Phone only: the dots get too small to label, so say it in words. */}
      <p className={styles.phoneSummary}>
        {failed
          ? failed.detail
          : next
          ? `Step ${nextIndex + 1} of ${steps.length} · ${next.title}`
          : `All ${steps.length} steps done`}
        <span>
          {doneCount}/{steps.length} done
        </span>
      </p>
      <ol className={styles.line}>
        {steps.map((s) => (
          <li key={s.key} className={styles[s.state]} title={`${s.title}: ${s.detail || "not reached yet"}`}>
            <span className={styles.dot} />
            <span className={styles.name}>{s.title}</span>
          </li>
        ))}
      </ol>

      {failed ? (
        <div className={`${styles.next} ${styles.nextFailed}`}>
          <strong>{failed.detail}</strong>
          <span>Not part of this {trek.type === "WORKSHOP" ? "workshop" : "trek"}.</span>
        </div>
      ) : next ? (
        <div className={`${styles.next} ${next.state === "admin" ? styles.nextAdmin : styles.nextStudent}`}>
          <span className={styles.who}>
            {next.state === "admin" ? "Next step · on you" : next.state === "locked" ? "Next step · unlock when ready" : "Next step · on the student"}
          </span>
          <strong>
            {next.title}: {next.detail}
          </strong>
          {(next.state === "admin" || next.state === "locked") && next.key !== "request" && (
            <Link
              href={stepHref(trek, next.key, next.state === "admin" ? paymentsFilterFor(next.key, "admin") : undefined)}
            >
              Open {next.title.toLowerCase()} →
            </Link>
          )}
          {next.key === "request" && <span>Use Status below to approve or reject.</span>}
        </div>
      ) : (
        <div className={`${styles.next} ${styles.nextDone}`}>
          <strong>All steps done</strong>
        </div>
      )}
    </div>
  );
}
