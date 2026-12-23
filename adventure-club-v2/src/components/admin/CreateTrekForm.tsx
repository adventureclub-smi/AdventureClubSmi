"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, X } from "lucide-react";

import PageHeader from "@/components/admin/shared/PageHeader";
import TestVisibilityPicker from "@/components/admin/TestVisibilityPicker";
import { YEARS } from "@/lib/academic-options";
import { formatIstDateTimeLocal } from "@/lib/ist-time";
import styles from "./CreateTrekForm.module.scss";

type FormState = {
  title: string;
  destination: string;
  trailType: string;
  difficulty: string;
  altitude: string;
  duration: string;
  distance: string;
  trekDay: string;
  date: string;
  price: string;
  installments: "1" | "2" | "3";
  initialPayment: string;
  secondPayment: string;
  finalPayment: string;
  seats: string;
  description: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  distanceKm: string;
  altitudeMeters: string;
  campNights: string;
  countsAsPeak: boolean;
  latitude: string;
  longitude: string;
  isTest: boolean;
  testVisibleToUserIds: string[];
  restrictedYears: string[];
  reimbursementOffered: boolean;
  expectedReimbursementMin: string;
  expectedReimbursementMax: string;
  costBreakdown: { label: string; amount: string }[];
  clubCoverMin: string;
  clubCoverMax: string;
  otherDeptPrice: string;
  transportIncluded: boolean;
  bonfireIncluded: boolean;
};

const emptyForm: FormState = {
  title: "",
  destination: "",
  trailType: "",
  difficulty: "",
  altitude: "",
  duration: "",
  distance: "",
  trekDay: "",
  date: "",
  price: "",
  installments: "2",
  initialPayment: "",
  secondPayment: "",
  finalPayment: "",
  seats: "",
  description: "",
  registrationOpensAt: "",
  registrationClosesAt: "",
  distanceKm: "",
  altitudeMeters: "",
  campNights: "",
  countsAsPeak: true,
  latitude: "",
  longitude: "",
  isTest: false,
  testVisibleToUserIds: [],
  restrictedYears: [],
  reimbursementOffered: false,
  expectedReimbursementMin: "",
  expectedReimbursementMax: "",
  costBreakdown: [],
  clubCoverMin: "",
  clubCoverMax: "",
  otherDeptPrice: "",
  transportIncluded: false,
  bonfireIncluded: false,
};

// Both read off Asia/Kolkata explicitly via formatIstDateTimeLocal — see
// its own comment for why naively reading local Date getters (getHours(),
// getDate()...) silently shows the wrong time whenever the admin's own
// machine isn't set to IST.
function toDateInput(value?: string | null) {
  const full = formatIstDateTimeLocal(value);
  return full ? full.slice(0, 10) : "";
}

function toDateTimeInput(value?: string | null) {
  return formatIstDateTimeLocal(value);
}

export default function CreateTrekForm({ trekId }: { trekId?: string }) {
  const router = useRouter();
  const isEdit = !!trekId;

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(false);
  const [loadingTrek, setLoadingTrek] = useState(isEdit);
  const [status, setStatus] = useState("");

  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");

  const [form, setForm] = useState<FormState>(emptyForm);

  const costTotal = form.costBreakdown.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  function addCostItem() {
    setForm((f) => ({ ...f, costBreakdown: [...f.costBreakdown, { label: "", amount: "" }] }));
  }

  function updateCostItem(index: number, patch: Partial<{ label: string; amount: string }>) {
    setForm((f) => ({
      ...f,
      costBreakdown: f.costBreakdown.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  }

  function removeCostItem(index: number) {
    setForm((f) => ({ ...f, costBreakdown: f.costBreakdown.filter((_, i) => i !== index) }));
  }

  useEffect(() => {
    if (!trekId) return;

    let active = true;

    async function load() {
      try {
        const res = await fetch(`/api/treks/${trekId}`);
        if (!res.ok || !active) return;

        const trek = await res.json();

        setForm({
          title: trek.title || "",
          destination: trek.destination || "",
          trailType: trek.trailType || "",
          difficulty: trek.difficulty || "",
          altitude: trek.altitude || "",
          duration: trek.duration || "",
          distance: trek.distance || "",
          trekDay: trek.trekDay || "",
          date: toDateInput(trek.date),
          price: String(trek.price ?? ""),
          installments: trek.installments === 1 ? "1" : trek.installments === 3 ? "3" : "2",
          initialPayment: String(trek.initialPayment ?? ""),
          secondPayment: String(trek.secondPayment ?? ""),
          finalPayment: String(trek.finalPayment ?? ""),
          seats: String(trek.seats ?? ""),
          description: trek.description || "",
          registrationOpensAt: toDateTimeInput(trek.registrationOpensAt),
          registrationClosesAt: toDateTimeInput(trek.registrationClosesAt),
          distanceKm: String(trek.distanceKm ?? ""),
          altitudeMeters: String(trek.altitudeMeters ?? ""),
          campNights: String(trek.campNights ?? ""),
          countsAsPeak: trek.countsAsPeak ?? true,
          latitude: trek.latitude != null ? String(trek.latitude) : "",
          longitude: trek.longitude != null ? String(trek.longitude) : "",
          isTest: trek.isTest ?? false,
          testVisibleToUserIds: trek.testVisibleToUserIds ?? [],
          restrictedYears: trek.restrictedYears ?? [],
          reimbursementOffered: trek.reimbursementOffered ?? false,
          expectedReimbursementMin:
            trek.expectedReimbursementMin != null ? String(trek.expectedReimbursementMin) : "",
          expectedReimbursementMax:
            trek.expectedReimbursementMax != null ? String(trek.expectedReimbursementMax) : "",
          costBreakdown: (trek.costBreakdown ?? []).map((item: { label: string; amount: number }) => ({
            label: item.label,
            amount: String(item.amount),
          })),
          clubCoverMin: trek.clubCoverMin != null ? String(trek.clubCoverMin) : "",
          clubCoverMax: trek.clubCoverMax != null ? String(trek.clubCoverMax) : "",
          otherDeptPrice: trek.otherDeptPrice != null ? String(trek.otherDeptPrice) : "",
          transportIncluded: trek.transportIncluded ?? false,
          bonfireIncluded: trek.bonfireIncluded ?? false,
        });

        if (trek.coverImage) setPreview(trek.coverImage);
      } finally {
        if (active) setLoadingTrek(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [trekId]);

  function handleChange(
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) {
    const target = e.target;

    if (target instanceof HTMLInputElement && target.type === "checkbox") {
      setForm({ ...form, [target.name]: target.checked });
      return;
    }

    setForm({ ...form, [target.name]: target.value });
  }

  function toggleRestrictedYear(year: string) {
    setForm((prev) => ({
      ...prev,
      restrictedYears: prev.restrictedYears.includes(year)
        ? prev.restrictedYears.filter((y) => y !== year)
        : [...prev.restrictedYears, year],
    }));
  }

  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setStatus("Please select an image.");
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      setStatus("Maximum image size is 4MB.");
      return;
    }

    setSelectedImage(file);
    setPreview(URL.createObjectURL(file));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    setLoading(true);
    setStatus("");

    let coverImage = preview.startsWith("blob:") ? "" : preview;

    if (selectedImage) {
      const imageData = new FormData();
      imageData.append("file", selectedImage);

      const uploadRes = await fetch("/api/upload", {
        method: "POST",
        body: imageData,
      });

      const upload = await uploadRes.json().catch(() => null);

      if (!uploadRes.ok) {
        setStatus(
          upload?.message ||
            (uploadRes.status === 413
              ? "That image is too large for the server to accept. Please choose a smaller one."
              : "Failed to upload the cover image.")
        );
        setLoading(false);
        return;
      }

      coverImage = upload.url;
    }

    const payload = {
      ...form,
      coverImage,
      price: Number(form.price),
      initialPayment: Number(form.initialPayment),
      secondPayment: Number(form.secondPayment) || 0,
      finalPayment: Number(form.finalPayment),
      seats: Number(form.seats),
      distanceKm: Number(form.distanceKm) || 0,
      altitudeMeters: Number(form.altitudeMeters) || 0,
      campNights: Number(form.campNights) || 0,
      expectedReimbursementMin:
        form.expectedReimbursementMin !== "" ? Number(form.expectedReimbursementMin) : null,
      expectedReimbursementMax:
        form.expectedReimbursementMax !== "" ? Number(form.expectedReimbursementMax) : null,
      costBreakdown: form.costBreakdown
        .filter((item) => item.label.trim() && item.amount !== "")
        .map((item) => ({ label: item.label.trim(), amount: Number(item.amount) })),
      clubCoverMin: form.clubCoverMin !== "" ? Number(form.clubCoverMin) : null,
      clubCoverMax: form.clubCoverMax !== "" ? Number(form.clubCoverMax) : null,
      otherDeptPrice: form.otherDeptPrice !== "" ? Number(form.otherDeptPrice) : null,
      countsAsPeak: form.countsAsPeak,
      isTest: form.isTest,
      testVisibleToUserIds: form.isTest ? form.testVisibleToUserIds : [],
    };

    const res = await fetch(isEdit ? `/api/treks/${trekId}` : "/api/treks", {
      method: isEdit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => null);

    setLoading(false);

    if (!res.ok) {
      setStatus(data?.message || "Something went wrong.");
      return;
    }

    router.push("/admin/treks");
    router.refresh();
  }

  if (loadingTrek) {
    return <div className={styles.container}>Loading trek...</div>;
  }

  return (
    <div className={styles.container}>
      <PageHeader
        title={isEdit ? "Edit Trek" : "Create New Trek"}
        breadcrumb={[
          { label: "Admin", href: "/admin" },
          { label: "Treks", href: "/admin/treks" },
          { label: isEdit ? "Edit" : "Create" },
        ]}
      />

      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.imageSection}>
          <label>Trek Cover Image</label>

          <input
            hidden
            type="file"
            ref={fileInputRef}
            accept="image/*"
            onChange={handleImageChange}
          />

          <div className={styles.uploadBox} onClick={() => fileInputRef.current?.click()}>
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Preview" className={styles.preview} />
            ) : (
              <>
                <ImagePlus size={40} className={styles.uploadIcon} />
                <h3>Upload Trek Cover</h3>
                <p>Click to upload</p>
                <small>JPG • PNG • WEBP</small>
              </>
            )}
          </div>

          {preview && (
            <button
              type="button"
              className={styles.removeImage}
              onClick={() => {
                setSelectedImage(null);
                setPreview("");
              }}
            >
              <X size={14} /> Remove Image
            </button>
          )}
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Basic Details</div>

          <div className={styles.sectionGrid}>
            <label className={styles.field}>
              <span>Trek Title</span>
              <input
                name="title"
                placeholder="e.g. Skandagiri Sunrise Trek"
                value={form.title}
                onChange={handleChange}
                required
              />
            </label>

            <label className={styles.field}>
              <span>Destination</span>
              <input
                name="destination"
                placeholder="e.g. Skandagiri, Karnataka"
                value={form.destination}
                onChange={handleChange}
                required
              />
            </label>

            <label className={styles.field}>
              <span>Trail Type</span>
              <select name="trailType" value={form.trailType} onChange={handleChange} required>
                <option value="">Select Trail Type</option>
                <option>Out & Back</option>
                <option>Loop</option>
                <option>Point to Point</option>
                <option>Circuit</option>
              </select>
            </label>

            <label className={styles.field}>
              <span>Difficulty</span>
              <select name="difficulty" value={form.difficulty} onChange={handleChange} required>
                <option value="">Select Difficulty</option>
                <option>Easy</option>
                <option>Moderate</option>
                <option>Hard</option>
                <option>Extreme</option>
              </select>
            </label>

            <label className={styles.field}>
              <span>Altitude</span>
              <input
                name="altitude"
                placeholder="e.g. 1450 m"
                value={form.altitude}
                onChange={handleChange}
                required
              />
            </label>

            <label className={styles.field}>
              <span>Duration</span>
              <input
                name="duration"
                placeholder="e.g. 1 Day / 8 Hours"
                value={form.duration}
                onChange={handleChange}
                required
              />
            </label>

            <label className={styles.field}>
              <span>Distance</span>
              <input
                name="distance"
                placeholder="e.g. 16 km"
                value={form.distance}
                onChange={handleChange}
                required
              />
            </label>

            <label className={styles.field}>
              <span>Day of Trek</span>
              <select name="trekDay" value={form.trekDay} onChange={handleChange} required>
                <option value="">Select Day</option>
                <option>Monday</option>
                <option>Tuesday</option>
                <option>Wednesday</option>
                <option>Thursday</option>
                <option>Friday</option>
                <option>Saturday</option>
                <option>Sunday</option>
              </select>
            </label>
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Schedule</div>
          <p className={styles.sectionHint}>
            Drives the homepage countdowns: it shows &ldquo;Registrations Open
            In&rdquo; counting down to the date below until registration
            opens, then switches to &ldquo;Next Adventure In&rdquo; counting
            down to the Trek Date.
          </p>

          <div className={styles.sectionGrid}>
            <label className={styles.field}>
              <span>Trek Date</span>
              <small>The day the trek actually happens</small>
              <input
                type="date"
                name="date"
                value={form.date}
                onChange={handleChange}
                required
              />
            </label>

            <label className={styles.field}>
              <span>Registration Opens At</span>
              <small>When students can start registering</small>
              <input
                type="datetime-local"
                name="registrationOpensAt"
                value={form.registrationOpensAt}
                onChange={handleChange}
              />
            </label>

            <label className={styles.field}>
              <span>Registration Closes At</span>
              <small>Deadline for new registrations</small>
              <input
                type="datetime-local"
                name="registrationClosesAt"
                value={form.registrationClosesAt}
                onChange={handleChange}
              />
            </label>
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Registration Eligibility</div>
          <p className={styles.sectionHint}>
            Leave every year unchecked to keep this trek open to everyone.
            Check one or more years to restrict registration to just those
            students — the trek stays visible to everyone either way, and
            everyone&apos;s own year is still shown as normal; this only
            gates who&apos;s actually allowed to register.
          </p>

          <div className={styles.portfolioGrid}>
            {YEARS.map((year) => (
              <label key={year} className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={form.restrictedYears.includes(year)}
                  onChange={() => toggleRestrictedYear(year)}
                />
                {year}
              </label>
            ))}
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Pricing & Seats</div>

          <div className={styles.sectionGrid}>
            <label className={styles.field}>
              <span>Total Trek Cost (₹)</span>
              <input
                type="number"
                name="price"
                placeholder="e.g. 1200"
                value={form.price}
                onChange={handleChange}
                required
              />
            </label>

            <label className={styles.field}>
              <span>Cost for Other Departments (₹)</span>
              <small>
                Optional. What students from other departments pay (no club cover).
                Leave blank to show only the cost above.
              </small>
              <input
                type="number"
                min="0"
                name="otherDeptPrice"
                placeholder="e.g. 1750"
                value={form.otherDeptPrice}
                onChange={handleChange}
              />
            </label>

            <label className={styles.field}>
              <span>Payment Installments</span>
              <small>
                Some treks only ever collect one payment instead of an
                initial + final split
              </small>
              <select name="installments" value={form.installments} onChange={handleChange}>
                <option value="2">2 Installments (Initial + Final)</option>
                <option value="3">3 Installments (Initial + Second + Final)</option>
                <option value="1">1 Installment (Full Payment)</option>
              </select>
            </label>

            <label className={styles.field}>
              <span>{form.installments === "1" ? "Full Payment (₹)" : "Initial Payment (₹)"}</span>
              <input
                type="number"
                name="initialPayment"
                placeholder="e.g. 500"
                value={form.initialPayment}
                onChange={handleChange}
                required
              />
            </label>

            {form.installments === "3" && (
              <label className={styles.field}>
                <span>Second Payment (₹)</span>
                <input
                  type="number"
                  name="secondPayment"
                  placeholder="e.g. 500"
                  value={form.secondPayment}
                  onChange={handleChange}
                  required
                />
              </label>
            )}

            {form.installments !== "1" && (
              <label className={styles.field}>
                <span>Final Payment (₹)</span>
                <input
                  type="number"
                  name="finalPayment"
                  placeholder="e.g. 700"
                  value={form.finalPayment}
                  onChange={handleChange}
                  required
                />
              </label>
            )}

            <label className={styles.field}>
              <span>Total Seats</span>
              <input
                type="number"
                name="seats"
                placeholder="e.g. 40"
                value={form.seats}
                onChange={handleChange}
                required
              />
            </label>
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Description</div>

          <label className={styles.field}>
            <span>Trek Description</span>
            <textarea
              name="description"
              placeholder="What makes this trek worth joining?"
              rows={6}
              value={form.description}
              onChange={handleChange}
              required
            />
          </label>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Portfolio Automation</div>

          <div className={styles.portfolioGrid}>
            <label className={styles.field}>
              <span>Distance (km)</span>
              <input
                type="number"
                step="0.1"
                name="distanceKm"
                placeholder="e.g. 16"
                value={form.distanceKm}
                onChange={handleChange}
              />
            </label>

            <label className={styles.field}>
              <span>Altitude (m)</span>
              <input
                type="number"
                name="altitudeMeters"
                placeholder="e.g. 1450"
                value={form.altitudeMeters}
                onChange={handleChange}
              />
            </label>

            <label className={styles.field}>
              <span>Camp Nights</span>
              <input
                type="number"
                name="campNights"
                placeholder="e.g. 1"
                value={form.campNights}
                onChange={handleChange}
              />
            </label>

            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                name="countsAsPeak"
                checked={form.countsAsPeak}
                onChange={handleChange}
              />
              Counts as Peak
            </label>
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Transport</div>
          <p className={styles.sectionHint}>
            Shown as a highlighted badge right on the registration page,
            before anyone signs up — students factor this into whether they
            need to sort their own way there and back.
          </p>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              name="transportIncluded"
              checked={form.transportIncluded}
              onChange={handleChange}
            />
            Transport is included for this trek
          </label>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              name="bonfireIncluded"
              checked={form.bonfireIncluded}
              onChange={handleChange}
            />
            This trek has a bonfire night
          </label>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Cost Breakdown</div>
          <p className={styles.sectionHint}>
            Optional. Shows students where their money goes, under the price on
            the trek page. Add one line per cost; the total adds itself up.
            What students actually pay is still the Price above.
          </p>

          <div className={styles.costRows}>
            {form.costBreakdown.map((item, i) => (
              <div key={i} className={styles.costRow}>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  placeholder="₹ amount"
                  aria-label={`Cost ${i + 1} amount`}
                  value={item.amount}
                  onChange={(e) => updateCostItem(i, { amount: e.target.value })}
                />
                <input
                  type="text"
                  placeholder="What it's for, e.g. Bus (2 days)"
                  aria-label={`Cost ${i + 1} description`}
                  maxLength={80}
                  value={item.label}
                  onChange={(e) => updateCostItem(i, { label: e.target.value })}
                />
                <button
                  type="button"
                  className={styles.costRemove}
                  onClick={() => removeCostItem(i)}
                  aria-label={`Remove cost ${i + 1}`}
                >
                  ×
                </button>
              </div>
            ))}

            <button type="button" className={styles.costAdd} onClick={addCostItem}>
              + Add a cost
            </button>
          </div>

          {form.costBreakdown.length > 0 && (
            <>
              <div className={styles.costTotal}>
                <span>Total cost per person</span>
                <strong>₹{costTotal}</strong>
              </div>

              <div className={styles.sectionGrid}>
                <label className={styles.field}>
                  <span>Total club covers per person, from (₹)</span>
                  <input
                    type="number"
                    min="0"
                    name="clubCoverMin"
                    placeholder="e.g. 500"
                    value={form.clubCoverMin}
                    onChange={handleChange}
                  />
                </label>

                <label className={styles.field}>
                  <span>Total club covers per person, up to (₹)</span>
                  <input
                    type="number"
                    min="0"
                    name="clubCoverMax"
                    placeholder="e.g. 600 (or leave blank)"
                    value={form.clubCoverMax}
                    onChange={handleChange}
                  />
                </label>
              </div>

              <p className={styles.sectionHint}>
                Students will see: total ₹{costTotal}
                {form.clubCoverMin || form.clubCoverMax
                  ? `, total club covers ${[form.clubCoverMin, form.clubCoverMax].filter(Boolean).map((n) => `₹${n}`).join(" – ")}`
                  : ""}
                , you pay ₹{form.price || 0}
                {form.reimbursementOffered && (form.expectedReimbursementMin || form.expectedReimbursementMax)
                  ? `, ₹${[form.expectedReimbursementMin, form.expectedReimbursementMax].filter(Boolean).join("–")} refunded later (from College Reimbursement below)`
                  : ""}
                .
              </p>
            </>
          )}
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>College Reimbursement</div>
          <p className={styles.sectionHint}>
            Not every trek gets reimbursed by the college — leave this off and
            participants won&apos;t see any reimbursement status at all. Turn
            it on if this one does and set the expected range below; students
            see this on their dashboard and the trek page. The exact amount
            per person is still set later, from the Refunds tab, once it&apos;s
            actually paid out.
          </p>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              name="reimbursementOffered"
              checked={form.reimbursementOffered}
              onChange={handleChange}
            />
            This trek offers college reimbursement
          </label>

          {form.reimbursementOffered && (
            <div className={styles.sectionGrid}>
              <label className={styles.field}>
                <span>Expected Min (₹)</span>
                <input
                  type="number"
                  min="0"
                  name="expectedReimbursementMin"
                  placeholder="e.g. 200"
                  value={form.expectedReimbursementMin}
                  onChange={handleChange}
                />
              </label>

              <label className={styles.field}>
                <span>Expected Max (₹)</span>
                <input
                  type="number"
                  min="0"
                  name="expectedReimbursementMax"
                  placeholder="e.g. 300"
                  value={form.expectedReimbursementMax}
                  onChange={handleChange}
                />
              </label>
            </div>
          )}
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Map Location</div>
          <p className={styles.sectionHint}>
            Coordinates for this trek&apos;s pin on the homepage trek map.
            Leave blank if you don&apos;t have them yet — the trek just
            won&apos;t show a pin until they&apos;re added.
          </p>

          <div className={styles.sectionGrid}>
            <label className={styles.field}>
              <span>Latitude</span>
              <input
                type="number"
                step="any"
                name="latitude"
                placeholder="e.g. 13.3702"
                value={form.latitude}
                onChange={handleChange}
              />
            </label>

            <label className={styles.field}>
              <span>Longitude</span>
              <input
                type="number"
                step="any"
                name="longitude"
                placeholder="e.g. 77.6835"
                value={form.longitude}
                onChange={handleChange}
              />
            </label>
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>Test Mode</div>
          <p className={styles.sectionHint}>
            A test trek never appears on the homepage or the public treks
            list, and stays invisible to every student except the ones you
            pick below — they&apos;ll see it on their own dashboard like any
            other trek. Admins always see it, tagged TEST.
          </p>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              name="isTest"
              checked={form.isTest}
              onChange={handleChange}
            />
            This is a test trek
          </label>

          {form.isTest && (
            <TestVisibilityPicker
              selectedIds={form.testVisibleToUserIds}
              onChange={(ids) => setForm({ ...form, testVisibleToUserIds: ids })}
            />
          )}
        </div>

        {status && <p className={styles.status}>{status}</p>}

        <button type="submit" disabled={loading}>
          {loading
            ? isEdit
              ? "Saving Changes..."
              : "Creating Trek..."
            : isEdit
            ? "Save Changes"
            : "Create Trek"}
        </button>
      </form>
    </div>
  );
}
