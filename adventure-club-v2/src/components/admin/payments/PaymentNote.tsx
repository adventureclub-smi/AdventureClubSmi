"use client";

import { useState } from "react";
import { StickyNote } from "lucide-react";
import styles from "./PaymentDrawer.module.scss";

interface Props {
  registrationId: string;
  type: "INITIAL" | "SECOND" | "FINAL";
  initial: string | null | undefined;
  onSaved: () => void;
}

// Admin-only note on one payment leg, e.g. "paid in cash" or "a friend paid".
export default function PaymentNote({ registrationId, type, initial, onSaved }: Props) {
  const [saved, setSaved] = useState(initial ?? "");
  const [draft, setDraft] = useState(initial ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const changed = draft.trim() !== saved.trim();

  async function save() {
    setSaving(true);
    setMessage("");

    try {
      const res = await fetch("/api/admin/payments/note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId, type, note: draft }),
      });

      if (!res.ok) {
        setMessage("Couldn't save. Try again.");
        return;
      }

      const data = await res.json();
      const value = data.note ?? "";
      setSaved(value);
      setDraft(value);
      setMessage("Saved");
      onSaved();
    } catch {
      setMessage("Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.noteBox}>
      <label className={styles.noteLabel}>
        <StickyNote size={13} /> Notes <span>(only admins see this)</span>
      </label>

      <textarea
        className={styles.noteInput}
        rows={2}
        maxLength={1000}
        placeholder="e.g. Paid in cash, a friend paid for them..."
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setMessage("");
        }}
      />

      <div className={styles.noteFoot}>
        {message && <span className={styles.noteMessage}>{message}</span>}
        <button
          type="button"
          className={styles.noteSave}
          disabled={!changed || saving}
          onClick={save}
        >
          {saving ? "Saving..." : "Save note"}
        </button>
      </div>
    </div>
  );
}
