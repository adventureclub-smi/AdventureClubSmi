import Link from "next/link";
import { prisma } from "@/lib/prisma";
import {
  registrationFlow,
  summarizeFlow,
  stepHref,
  paymentsFilterFor,
  isOutOfFlow,
  type FlowStepKey,
} from "@/lib/admin-registration-flow";
import styles from "./TrekOverview.module.scss";

interface Props {
  trekId: string;
}

// The trek's control centre: the whole registration process as numbered
// steps, how many people are at each one, and — above all — what is
// waiting on an admin right now, each with a link straight to just those
// people. Replaces the old Overview (5 counts + trek info), which showed
// nothing about what needed doing.
export default async function TrekOverview({ trekId }: Props) {
  const trek = await prisma.trek.findUnique({
    where: { id: trekId },
    include: {
      registrations: {
        include: {
          user: { select: { fullName: true } },
          payments: { select: { type: true, status: true, createdAt: true }, orderBy: { createdAt: "asc" } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!trek) {
    return <h2>Trek not found.</h2>;
  }

  const now = new Date();
  const flowTrek = {
    id: trek.id,
    price: trek.price,
    installments: trek.installments,
    type: trek.type,
    activityType: trek.activityType,
    date: trek.date,
  };

  const regs = trek.registrations;
  const { steps, out, notGoing } = summarizeFlow(regs, flowTrek, now);

  const seatsTaken = regs.filter((r) => ["APPROVED", "COMPLETED", "MISSED"].includes(r.status)).length;
  const waiting = regs.filter((r) => r.status === "WAITING").length;

  // "Needs you now": one row per (step, action), with the first few names so
  // an admin can see at a glance who it's about.
  type Todo = { key: FlowStepKey; title: string; text: string; names: string[]; count: number };
  const todos = new Map<string, Todo>();
  for (const r of regs) {
    if (isOutOfFlow(r) || r.hiddenFromPayments) continue;
    const name = r.user?.fullName ?? r.guestName ?? r.registrationNumber;
    for (const s of registrationFlow(r, flowTrek, now)) {
      if (s.state !== "admin") continue;
      const id = `${s.key}:${s.detail}`;
      const t = todos.get(id) ?? { key: s.key, title: s.title, text: s.detail, names: [], count: 0 };
      t.count++;
      if (t.names.length < 4) t.names.push(name);
      todos.set(id, t);
    }
  }
  const todoList = Array.from(todos.values());

  const daysToGo = Math.ceil(
    (new Date(trek.date).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000
  );
  const noun = trek.type === "WORKSHOP" ? (trek.activityType === "SESSION" ? "session" : "workshop") : "trek";

  return (
    <div className={styles.container}>
      <section className={styles.summary}>
        <div>
          <span className={styles.big}>{seatsTaken}</span>
          <span className={styles.of}>/ {trek.seats} seats filled</span>
          <div className={styles.bar}>
            <span style={{ width: `${Math.min(100, (seatsTaken / Math.max(1, trek.seats)) * 100)}%` }} />
          </div>
        </div>
        <div className={styles.summaryFacts}>
          {waiting > 0 && (
            <span>
              <strong>{waiting}</strong> {daysToGo < 0 ? "never approved" : "waiting for approval"}
            </span>
          )}
          <span>
            <strong>{regs.length}</strong> registered in total
          </span>
          {out > 0 && (
            <span>
              <strong>{out}</strong> rejected / waitlisted / timed out
            </span>
          )}
          {notGoing > 0 && (
            <span>
              <strong>{notGoing}</strong> marked not going
            </span>
          )}
          <span>
            {daysToGo > 0
              ? `${daysToGo} day${daysToGo === 1 ? "" : "s"} to the ${noun}`
              : daysToGo === 0
              ? `The ${noun} is today`
              : `The ${noun} was ${-daysToGo} day${daysToGo === -1 ? "" : "s"} ago`}
          </span>
        </div>
      </section>

      <section className={styles.todo}>
        <h2>Needs you now</h2>
        {todoList.length === 0 ? (
          <p className={styles.allClear}>Nothing is waiting on you. Everyone is either done or waiting on themselves.</p>
        ) : (
          <ul>
            {todoList.map((t) => {
              const filter = paymentsFilterFor(t.key, "admin");
              return (
                <li key={`${t.key}:${t.text}`}>
                  <Link href={stepHref(flowTrek, t.key, filter)} className={styles.todoRow}>
                    <span className={styles.todoCount}>{t.count}</span>
                    <span className={styles.todoText}>
                      <strong>{t.text}</strong>
                      <small>
                        {t.title} · {t.names.join(", ")}
                        {t.count > t.names.length ? ` +${t.count - t.names.length} more` : ""}
                      </small>
                    </span>
                    <span className={styles.todoGo}>Open →</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={styles.flow}>
        <h2>The process, step by step</h2>
        <ol>
          {steps.map((s, i) => {
            const total = Math.max(1, s.reached);
            return (
              <li key={s.key} className={styles.step}>
                <span className={styles.stepNum}>{i + 1}</span>
                <div className={styles.stepBody}>
                  <div className={styles.stepHead}>
                    <Link href={stepHref(flowTrek, s.key)}>{s.title}</Link>
                    <span className={styles.stepDone}>
                      {s.reached === 0 ? "No one here yet" : `${s.done} of ${s.reached} done`}
                    </span>
                  </div>
                  {s.reached > 0 && (
                    <div className={styles.stack} aria-hidden>
                      <span className={styles.sDone} style={{ width: `${(s.done / total) * 100}%` }} />
                      <span className={styles.sAdmin} style={{ width: `${(s.admin / total) * 100}%` }} />
                      <span className={styles.sStudent} style={{ width: `${(s.student / total) * 100}%` }} />
                      <span className={styles.sLocked} style={{ width: `${(s.locked / total) * 100}%` }} />
                      <span className={styles.sFailed} style={{ width: `${(s.failed / total) * 100}%` }} />
                    </div>
                  )}
                  <div className={styles.chips}>
                    {s.admin > 0 && (
                      <Link className={styles.chipAdmin} href={stepHref(flowTrek, s.key, paymentsFilterFor(s.key, "admin"))}>
                        {s.admin} waiting on you{s.adminDetail ? ` · ${s.adminDetail.toLowerCase()}` : ""}
                      </Link>
                    )}
                    {s.student > 0 && (
                      <Link className={styles.chipStudent} href={stepHref(flowTrek, s.key, paymentsFilterFor(s.key, "student"))}>
                        {s.student} waiting on the student{s.overdue > 0 ? ` · ${s.overdue} past deadline` : ""}
                      </Link>
                    )}
                    {s.locked > 0 && (
                      <Link className={styles.chipLocked} href={stepHref(flowTrek, s.key)}>
                        {s.locked} not unlocked yet
                      </Link>
                    )}
                    {s.failed > 0 && <span className={styles.chipFailed}>{s.failed} didn&apos;t make it</span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <p className={styles.legend}>
          <span className={styles.lDone} /> done <span className={styles.lAdmin} /> waiting on you{" "}
          <span className={styles.lStudent} /> waiting on the student <span className={styles.lLocked} /> not unlocked{" "}
          <span className={styles.lFailed} /> didn&apos;t pay / absent
        </p>
      </section>

      <details className={styles.info}>
        <summary>Trek information</summary>
        <div className={styles.grid}>
          {[
            ["Destination", trek.destination],
            ["Trail type", trek.trailType],
            ["Difficulty", trek.difficulty],
            ["Altitude", trek.altitude],
            ["Duration", trek.duration],
            ["Distance", trek.distance],
            ["Trek day", trek.trekDay],
            ["Date", new Date(trek.date).toLocaleDateString()],
            ["Total cost", `₹${trek.price}`],
            [trek.installments === 1 ? "Full payment" : "Initial payment", `₹${trek.initialPayment}`],
            ...(trek.installments === 3 ? [["Second payment", `₹${trek.secondPayment}`]] : []),
            ...(trek.installments !== 1 ? [["Final payment", `₹${trek.finalPayment}`]] : []),
          ].map(([k, v]) => (
            <div key={k}>
              <strong>{k}</strong>
              <p>{v}</p>
            </div>
          ))}
        </div>
        <div className={styles.description}>
          <strong>Description</strong>
          <p>{trek.description}</p>
        </div>
      </details>
    </div>
  );
}
