"use client";

import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import { MapPin, CalendarDays, MessageCircle, Wallet } from "lucide-react";

import JourneyTimeline from "./shared/JourneyTimeline";
import StatusBadge from "./shared/StatusBadge";
import { useCountdown } from "@/hooks/useCountdown";
import { useRegistrationPhase } from "@/hooks/useRegistrationPhase";
import {
  getJourneySteps,
  getJourneyBadge,
  getJourneyAction,
  type RegistrationLike,
  type RegistrationState,
} from "@/lib/registration-journey";
import { isYearEligible } from "@/lib/year-eligibility";
import styles from "./NextTrekCard.module.scss";

type Trek = {
  id: string;
  title: string;
  destination: string;
  date: string;
  coverImage?: string;
  difficulty: string;
  price: number;
  initialPayment: number;
  whatsappGroupLink?: string | null;
  restrictedYears?: string[];
  type?: string;
  activityType?: string;
  reimbursementOffered?: boolean;
  expectedReimbursementMin?: number | null;
  expectedReimbursementMax?: number | null;
};

type Props = {
  trek: Trek;
  registration: RegistrationLike | null;
  registrationState?: RegistrationState;
  registrationOpensAt?: string | null;
  userYear?: string | null;
};

export default function NextTrekCard({
  trek,
  registration,
  registrationState,
  registrationOpensAt,
  userYear,
}: Props) {
  const isWorkshop = trek.type === "WORKSHOP";

  // Same phase hook the homepage countdown uses — it ticks its own 1s
  // interval, so "Registrations Open In" flips live to "Trek Starts In"
  // (and the button unlocks) the instant registration opens, with no page
  // refresh needed. Passing hasRegistration swaps the trek-day label from
  // the homepage's "Next Adventure In" pitch to "Trek Starts In" — once
  // you're actually registered, it's your own trip counting down, not an
  // invitation to sign up.
  const { phase, target: phaseTarget, label: phaseLabel } = useRegistrationPhase(
    trek.date,
    registrationOpensAt,
    !!registration,
    isWorkshop ? (trek.activityType === "SESSION" ? "Session" : "Workshop") : "Trek"
  );

  // Only show the initial-payment-deadline countdown while that payment is
  // still actually pending — once it's paid (or offline-verified), the
  // deadline is moot and the countdown should fall back to the trek-day
  // countdown instead of continuing to tick down a deadline that no longer
  // matters.
  const paymentPending =
    !!registration &&
    !registration.initialPaymentPaid &&
    !registration.offlinePaymentVerified;

  const countdownTarget =
    paymentPending && registration?.initialPaymentDeadline
      ? registration.initialPaymentDeadline
      : phaseTarget;

  const countdown = useCountdown(countdownTarget);

  const isPaymentDeadlineCountdown =
    paymentPending && !!registration?.initialPaymentDeadline;

  const countdownLabel = isPaymentDeadlineCountdown
    ? "Payment Deadline"
    : phaseLabel;

  // Payment deadline and "next adventure" countdowns otherwise look
  // identical, so a payment deadline that's actually closing in needs to
  // visibly stand out — only the deadline countdown escalates color as it
  // gets close, the generic trek-day countdown never does.
  const hoursLeft = countdown.days * 24 + countdown.hours;
  const countdownUrgency: "normal" | "warning" | "danger" =
    isPaymentDeadlineCountdown && !countdown.passed
      ? hoursLeft <= 24
        ? "danger"
        : hoursLeft <= 48
        ? "warning"
        : "normal"
      : "normal";

  // The server only knows registrationState as of the initial page load, so
  // for a NOT_OPEN trek with no registration yet, defer to the live phase
  // instead — otherwise the Register button would stay locked forever until
  // a manual refresh, even after the countdown actually reaches zero.
  const effectiveRegistrationState: RegistrationState | undefined =
    !registration && registrationState === "NOT_OPEN"
      ? phase === "opensIn"
        ? "NOT_OPEN"
        : "OPEN"
      : registrationState;

  // getJourneyAction only ever returns one CTA, and once final payment
  // unlocks it switches the primary button over to "Pay Final Payment" —
  // dropping Trip Centre entirely even though it's still just as available.
  // Shown as a second, standing link instead of folding it into that single
  // action slot, the same way the WhatsApp join link below is additive
  // rather than competing for the primary button.
  const showTripCentre =
    !!registration &&
    (registration.initialPaymentPaid || registration.offlinePaymentVerified) &&
    !!registration.trek?.tripCentrePublished &&
    registration.status !== "COMPLETED" &&
    registration.status !== "MISSED";

  // getJourneyAction always leads with Initial Payment for anyone who
  // hasn't paid it yet, even once second payment is open for the trek —
  // otherwise whoever missed the initial window would have no way to find
  // the second payment at all until they'd already cleared the first.
  // Shown as its own standing action alongside the primary "Pay Initial
  // Payment" button, same pattern as Trip Centre/WhatsApp below, so both
  // are reachable at once instead of hiding one behind the other.
  const showSecondPaymentAlongsideInitial =
    !!registration &&
    registration.trek?.installments === 3 &&
    !registration.initialPaymentPaid &&
    !registration.offlinePaymentVerified &&
    !!registration.secondPaymentUnlocked &&
    !registration.secondPaymentPaid;

  // The only legitimate way to get someone into a WhatsApp group is an
  // invite link they tap themselves — there's no API to add a phone number
  // directly. Shown once the initial payment is actually verified, matching
  // exactly when the same link goes out by email (see the payments/verify
  // and payments/offline routes).
  const showWhatsappJoin =
    !!registration &&
    (registration.initialPaymentPaid || registration.offlinePaymentVerified) &&
    !!trek.whatsappGroupLink;

  // Cosmetic-only, same as the rest of this card's state — the real gate is
  // the registrations POST route. Only relevant pre-registration: once a
  // registration exists the student already cleared this check.
  const isYearRestricted =
    !registration && !isYearEligible(userYear, trek.restrictedYears);

  const badge = isYearRestricted
    ? { text: "Not Open For Your Year", tone: "danger" as const }
    : getJourneyBadge(registration, effectiveRegistrationState);
  const steps = getJourneySteps(registration, effectiveRegistrationState, trek);
  const action = getJourneyAction(trek.id, registration, effectiveRegistrationState);

  return (
    <motion.section
      className={styles.card}
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.6 }}
    >
      <div className={styles.imageSection}>
        <Image
          src={trek.coverImage || "/images/default-trek.jpg"}
          alt={trek.title}
          fill
          sizes="(max-width: 1200px) 100vw, 280px"
          className={styles.image}
        />
      </div>

      <div className={styles.detailsSection}>
        <div className={styles.header}>
          <div>
            <small>
              {isWorkshop
                ? trek.activityType === "SESSION"
                  ? "FEATURED SESSION"
                  : "FEATURED WORKSHOP"
                : "FEATURED TREK"}
            </small>
            <h2>{trek.title}</h2>

            <p>
              <MapPin size={14} /> {trek.destination}
            </p>

            <p>
              <CalendarDays size={14} />{" "}
              {new Date(trek.date).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </p>

            {!isWorkshop && (
              <small className={styles.transportNote}>
                Transportation from MAHE Gate 3 and forest permit included.
              </small>
            )}
          </div>

          {badge.text && <StatusBadge text={badge.text} tone={badge.tone} />}
        </div>

        {!isWorkshop && (
          <div className={styles.infoGrid}>
            <div>
              <span>Difficulty</span>
              <strong>{trek.difficulty}</strong>
            </div>

            <div>
              <span>Total Cost</span>
              <strong>₹{trek.price}</strong>
            </div>

            <div>
              <span>Initial</span>
              <strong>₹{trek.initialPayment}</strong>
            </div>
          </div>
        )}

        {trek.reimbursementOffered &&
          (trek.expectedReimbursementMin != null || trek.expectedReimbursementMax != null) && (
            <div className={styles.reimbursementNote}>
              <Wallet size={14} />
              <span>
                Expected college reimbursement: ₹{trek.expectedReimbursementMin ?? "?"}–₹
                {trek.expectedReimbursementMax ?? "?"}
              </span>
            </div>
          )}

        <div
          className={`${styles.countdownBlock} ${
            countdownUrgency === "danger"
              ? styles.countdownDanger
              : countdownUrgency === "warning"
              ? styles.countdownWarning
              : ""
          }`}
        >
          <p className={styles.countdownBlockLabel}>{countdownLabel}</p>

          <div className={styles.countdownUnits}>
            {[
              { label: "Days", value: countdown.days },
              { label: "Hours", value: countdown.hours },
              { label: "Min", value: countdown.minutes },
              { label: "Sec", value: countdown.seconds },
            ].map((unit) => (
              <div key={unit.label}>
                <h4>{String(unit.value).padStart(2, "0")}</h4>
                <span>{unit.label}</span>
              </div>
            ))}
          </div>
        </div>

        {!registration && (effectiveRegistrationState === "NOT_OPEN" || isYearRestricted) ? (
          <Link href={`/treks/${trek.id}`} className={`${styles.action} ${styles.register}`}>
            Open Trek
          </Link>
        ) : action.href ? (
          <Link href={action.href} className={`${styles.action} ${styles[action.variant]}`}>
            {action.text}
          </Link>
        ) : (
          <button className={`${styles.action} ${styles.disabled}`} disabled>
            {action.text}
          </button>
        )}

        {showSecondPaymentAlongsideInitial && (
          <Link
            href={`/student/payments/${registration!.id}?type=SECOND`}
            className={`${styles.action} ${styles.secondPay}`}
          >
            Pay Second Payment
          </Link>
        )}

        {showTripCentre && action.variant !== "tripCentre" && (
          <Link
            href={`/student/trip-centre/${registration!.id}`}
            className={`${styles.action} ${styles.tripCentre}`}
          >
            Open Trip Centre
          </Link>
        )}

        {showWhatsappJoin && (
          <a
            href={trek.whatsappGroupLink!}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.whatsappJoin}
          >
            <MessageCircle size={16} /> Join WhatsApp Group
          </a>
        )}
      </div>

      <div className={styles.timelineSection}>
        <JourneyTimeline steps={steps} />
      </div>
    </motion.section>
  );
}
