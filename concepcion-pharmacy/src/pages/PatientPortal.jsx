import { useState, useEffect, useRef } from "react";
import { db } from "../firebase";
import { collection, addDoc, doc, onSnapshot, serverTimestamp } from "firebase/firestore";

const BARANGAYS = [
  "Alfonso", "Balutu", "Cafe", "Caluluan", "Castillo", "Corazon de Jesus",
  "Culatingan", "Dungan", "Dutung-A-Matas", "Green Village", "Lilibangan",
  "Mabilog", "Magao", "Malupa", "Minane", "Panalicsican", "Pando", "Parang",
  "Parulung", "Pitabunan", "San Agustin", "San Antonio", "San Bartolome",
  "San Francisco", "San Isidro", "San Jose", "San Juan", "San Martin",
  "San Nicolas Balas", "San Nicolas Poblacion", "San Vicente", "Santa Cruz",
  "Santa Maria", "Santa Monica", "Santa Rita", "Santa Rosa", "Santiago",
  "Santo Cristo", "Santo Niño", "Santo Rosario", "Talimunduc Marimla",
  "Talimunduc San Miguel", "Telabanca", "Tinang"
];

const CONTINUOUS_VIBRATE_PATTERN = [900, 150, 900];
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const VIBRATE_CYCLE_MS = 2100;
const RECENT_TICKETS_KEY = "concepcionRecentTickets";

function calculateAgeFromBirthday(birthdayStr) {
  if (!birthdayStr) return "";
  const parts = birthdayStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return "";
  const [year, month, day] = parts;
  const birthDate = new Date(year, month - 1, day);
  if (Number.isNaN(birthDate.getTime())) return "";

  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age -= 1;
  }
  return age >= 0 ? String(age) : "";
}

function formatBirthdayDisplay(birthday) {
  if (!birthday) return "";
  if (typeof birthday === "string") {
    const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(birthday.trim());
    if (isoMatch) {
      const month = String(Number(isoMatch[2])).padStart(2, "0");
      const day = String(Number(isoMatch[3])).padStart(2, "0");
      const year = isoMatch[1];
      return `${month}/${day}/${year}`;
    }
  }
  return String(birthday);
}

function playReadyChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 1174.66, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.value = 0.25;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const start = ctx.currentTime + idx * 0.22;
      osc.start(start);
      osc.stop(start + 0.18);
    });
  } catch {
    // AudioContext blocked if user has not interacted yet
  }
}

function readRecentTickets() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_TICKETS_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((item) => item?.id && item.status !== "dispensed");
  } catch {
    return [];
  }
}

function removeRecentTicket(ticketIdToRemove) {
  if (!ticketIdToRemove) return;
  try {
    const current = readRecentTickets().filter((item) => item.id !== ticketIdToRemove);
    localStorage.setItem(RECENT_TICKETS_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

function saveRecentTicket(entry) {
  if (!entry?.id) return;
  if (entry.status === "dispensed") {
    removeRecentTicket(entry.id);
    return;
  }
  try {
    const current = readRecentTickets().filter((item) => item.id !== entry.id);
    const updated = [entry, ...current].slice(0, 6);
    localStorage.setItem(RECENT_TICKETS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

function RecentTicketPill({ item, onSelect, onDispensed }) {
  const [liveStatus, setLiveStatus] = useState(item.status || "waiting");
  const [liveQueueNumber, setLiveQueueNumber] = useState(item.queueNumber);
  const [liveName, setLiveName] = useState(item.name);

  useEffect(() => {
    if (!item?.id) return;
    const unsub = onSnapshot(doc(db, "requests", item.id), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.status) setLiveStatus(data.status);
        if (data.queueNumber) setLiveQueueNumber(data.queueNumber);
        if (data.name) setLiveName(data.name);
        if (data.status === "dispensed") {
          removeRecentTicket(item.id);
          onDispensed?.(item.id);
        }
      }
    });
    return () => unsub();
  }, [item?.id, onDispensed]);

  if (liveStatus === "dispensed") {
    return null;
  }

  const isReady = liveStatus === "ready";

  const pillClasses = isReady
    ? "bg-amber-400 text-slate-950 border-amber-600 ring-2 ring-amber-300 animate-pulse"
    : "bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100";

  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${pillClasses}`}
    >
      {liveQueueNumber} • {liveName}
      {isReady ? " • READY!" : ""}
    </button>
  );
}

const fieldClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:bg-slate-100 disabled:text-slate-500";
const labelClass = "block text-sm font-semibold text-slate-700";
const cardClass = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

function PortalHeader() {
  return (
    <header className="bg-emerald-800 px-4 py-5 text-center text-white">
      <p className="text-xl font-bold">Concepcion LGU Pharmacy</p>
      <p className="text-sm text-emerald-100">Medicine Request</p>
    </header>
  );
}

function DetailRow({ label, value }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-right font-semibold text-slate-800">{value}</dd>
    </div>
  );
}

export default function PatientPortal() {
  const [ticketId, setTicketId] = useState(localStorage.getItem("activeTicketId") || null);
  const [ticketData, setTicketData] = useState(null);
  const [recentTickets, setRecentTickets] = useState(() => readRecentTickets());
  const [loading, setLoading] = useState(false);
  const [medicineInput, setMedicineInput] = useState("");
  const prevStatusRef = useRef(null);
  const vibrateLoopRef = useRef(null);
  const vibrateEndTimeRef = useRef(0);
  const [form, setForm] = useState({
    name: "",
    birthday: "",
    age: "",
    barangay: "San Nicolas Poblacion",
    medicines: [],
    receiverName: "",
    relationship: "Self"
  });

  useEffect(() => {
    if (!ticketId) return;
    const unsub = onSnapshot(doc(db, "requests", ticketId), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setTicketData(data);
        saveRecentTicket({
          id: snap.id,
          queueNumber: data.queueNumber,
          name: data.name,
          status: data.status,
        });
        setRecentTickets(readRecentTickets());
      }
    });
    return () => unsub();
  }, [ticketId]);

  useEffect(() => {
    const stopVibration = () => {
      if (vibrateLoopRef.current) {
        clearInterval(vibrateLoopRef.current);
        vibrateLoopRef.current = null;
      }
      vibrateEndTimeRef.current = 0;
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(0);
      }
    };

    const pulseIfActive = () => {
      if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
        return;
      }
      if (document.visibilityState === "hidden") return;
      if (Date.now() >= vibrateEndTimeRef.current) {
        stopVibration();
        return;
      }
      navigator.vibrate(0);
      navigator.vibrate(CONTINUOUS_VIBRATE_PATTERN);
    };

    const currentStatus = ticketData?.status;
    if (!currentStatus) return stopVibration;

    if (currentStatus === "ready" && prevStatusRef.current !== "ready") {
      stopVibration();
      vibrateEndTimeRef.current = Date.now() + FIVE_MINUTES_MS;
      pulseIfActive();
      playReadyChime();

      vibrateLoopRef.current = setInterval(() => {
        pulseIfActive();
      }, VIBRATE_CYCLE_MS);
    } else if (currentStatus !== "ready") {
      stopVibration();
    }

    prevStatusRef.current = currentStatus;
    return stopVibration;
  }, [ticketData?.status, ticketData?.calledAt]);

  const handleOpenAnotherForm = () => {
    if (ticketId && ticketData) {
      saveRecentTicket({
        id: ticketId,
        queueNumber: ticketData.queueNumber,
        name: ticketData.name,
        status: ticketData.status,
      });
      setRecentTickets(readRecentTickets());
    }

    if (ticketData?.status === "ready") {
      const ok = window.confirm(
        `Queue ${ticketData.queueNumber} is READY to claim now. Open another request form anyway?`
      );
      if (!ok) return;
    }

    localStorage.removeItem("activeTicketId");
    setTicketId(null);
    setTicketData(null);
    setForm((prev) => ({
      ...prev,
      medicines: [],
      receiverName: "",
      relationship: "Self"
    }));
    setMedicineInput("");
  };

  const handleSelectTicket = (id) => {
    localStorage.setItem("activeTicketId", id);
    setTicketId(id);
  };

  const handleDispensedRecentTicket = (dispensedId) => {
    setRecentTickets((prev) => prev.filter((item) => item.id !== dispensedId));
  };

  const handleBirthdayChange = (e) => {
    const nextBirthday = e.target.value;
    const computedAge = calculateAgeFromBirthday(nextBirthday);
    setForm((prev) => ({
      ...prev,
      birthday: nextBirthday,
      age: computedAge !== "" ? computedAge : prev.age
    }));
  };

  const addMedicine = (medToAdd) => {
    const chosen = (medToAdd || "").trim();
    if (!chosen) return false;
    setForm((prev) => {
      const alreadyExists = prev.medicines.some(
        (m) => m.toLowerCase() === chosen.toLowerCase()
      );
      if (alreadyExists) return prev;
      return { ...prev, medicines: [...prev.medicines, chosen] };
    });
    setMedicineInput("");
    return true;
  };

  const removeMedicine = (medToRemove) => {
    setForm((prev) => ({
      ...prev,
      medicines: prev.medicines.filter((m) => m !== medToRemove),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const pendingTyped = medicineInput.trim();
    const finalMedicines = [...form.medicines];
    if (
      pendingTyped &&
      !finalMedicines.some((m) => m.toLowerCase() === pendingTyped.toLowerCase())
    ) {
      finalMedicines.push(pendingTyped);
    }

    if (finalMedicines.length === 0) {
      alert("Please type at least one medicine needed.");
      return;
    }

    const resolvedAge =
      form.birthday ? Number(calculateAgeFromBirthday(form.birthday)) : Number(form.age);

    setLoading(true);
    try {
      const isSenior = resolvedAge >= 60;
      const prefix = isSenior ? "P" : "R";
      const randomNum = Math.floor(100 + Math.random() * 900);
      const queueNumber = `${prefix}-${randomNum}`;
      const resolvedReceiver =
        form.relationship === "Self"
          ? form.name.trim()
          : form.receiverName.trim() || form.name.trim();

      const docRef = await addDoc(collection(db, "requests"), {
        name: form.name,
        birthday: form.birthday || null,
        age: resolvedAge,
        barangay: form.barangay,
        medicines: finalMedicines,
        medicine: finalMedicines.join(", "),
        receiverName: resolvedReceiver,
        relationship: form.relationship,
        isSenior,
        queueNumber,
        status: "waiting",
        createdAt: serverTimestamp()
      });

      saveRecentTicket({
        id: docRef.id,
        queueNumber,
        name: form.name,
        status: "waiting",
      });
      setRecentTickets(readRecentTickets());
      localStorage.setItem("activeTicketId", docRef.id);
      setTicketId(docRef.id);
      setMedicineInput("");
    } catch (err) {
      alert("Error submitting request: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  if (ticketId && ticketData) {
    const ticketMedicines =
      Array.isArray(ticketData.medicines) && ticketData.medicines.length > 0
        ? ticketData.medicines
        : ticketData.medicine
          ? [ticketData.medicine]
          : [];
    const formattedBirthday = formatBirthdayDisplay(ticketData.birthday);
    const isReady = ticketData.status === "ready";
    const isDispensed = ticketData.status === "dispensed";

    return (
      <div className={`min-h-screen ${isReady ? "bg-amber-100" : "bg-slate-50"}`}>
        <PortalHeader />
        <main className="mx-auto w-full max-w-md space-y-4 p-4">
          <div
            role="status"
            className={`rounded-2xl p-5 text-center ${
              isReady
                ? "animate-pulse bg-emerald-600 text-white ring-4 ring-emerald-300"
                : isDispensed
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border border-blue-200 bg-blue-50 text-blue-800"
            }`}
          >
            <p className="text-2xl font-extrabold">
              {ticketData.status === "waiting" && "⏳ Waiting in Queue"}
              {isReady && "✅ Ready! Proceed to Window"}
              {isDispensed && "🎉 Medicine Claimed"}
            </p>
            {ticketData.status === "waiting" && (
              <p className="mt-1 text-sm">Keep this page open. It updates automatically.</p>
            )}
          </div>

          <div className={`${cardClass} text-center`}>
            <p className="text-sm font-semibold text-slate-500">Your queue number</p>
            <h1 className="mt-1 text-7xl font-extrabold tabular-nums text-emerald-700">
              {ticketData.queueNumber}
            </h1>
            {ticketData.isSenior && (
              <span className="mt-3 inline-block rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-white">
                PRIORITY LANE (SENIOR)
              </span>
            )}
          </div>

          <div className={cardClass}>
            <h2 className="font-bold text-slate-800">
              Medicines ({ticketMedicines.length})
            </h2>
            <ul className="mt-2 space-y-2">
              {ticketMedicines.map((med) => (
                <li
                  key={med}
                  className="break-words rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 font-semibold text-emerald-800"
                >
                  💊 {med}
                </li>
              ))}
            </ul>

            <dl className="mt-4 divide-y divide-slate-100 border-t border-slate-200 text-sm">
              <DetailRow label="Patient" value={ticketData.name} />
              <DetailRow label="Age" value={ticketData.age} />
              {formattedBirthday && <DetailRow label="Birthday" value={formattedBirthday} />}
              <DetailRow label="Barangay" value={ticketData.barangay} />
              <DetailRow label="Receiver" value={ticketData.receiverName || ticketData.name} />
              <DetailRow label="Relationship" value={ticketData.relationship} />
            </dl>
          </div>

          <button
            type="button"
            onClick={handleOpenAnotherForm}
            className={`w-full rounded-xl py-3 font-bold ${
              isDispensed
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            {isDispensed ? "Request Another Medicine" : "Fill Out Another Form"}
          </button>
        </main>
      </div>
    );
  }

  const hasAnyMedicine = form.medicines.length > 0 || medicineInput.trim().length > 0;

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader />
      <main className="mx-auto w-full max-w-md space-y-4 p-4">
        {recentTickets.length > 0 && (
          <div className={cardClass}>
            <p className="mb-2 text-sm font-bold text-slate-700">Your recent queue numbers</p>
            <div className="flex flex-wrap gap-2">
              {recentTickets.map((item) => (
                <RecentTicketPill
                  key={item.id}
                  item={item}
                  onSelect={handleSelectTicket}
                  onDispensed={handleDispensedRecentTicket}
                />
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <section className={`${cardClass} space-y-4`}>
            <h2 className="text-lg font-bold text-slate-900">1. Patient details</h2>

            <label className={labelClass}>
              Patient Full Name
              <input
                required
                type="text"
                autoComplete="name"
                placeholder="e.g. Juan Dela Cruz"
                className={fieldClass}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
              <label className={labelClass}>
                Birthday
                <input
                  required
                  type="date"
                  max={new Date().toISOString().split("T")[0]}
                  className={fieldClass}
                  value={form.birthday}
                  onChange={handleBirthdayChange}
                />
              </label>
              <label className={labelClass}>
                Age
                <input
                  required
                  type="number"
                  min="0"
                  max="120"
                  placeholder="Auto"
                  className={fieldClass}
                  value={form.age}
                  onChange={(e) => setForm({ ...form, age: e.target.value })}
                />
              </label>
            </div>

            <label className={labelClass}>
              Barangay
              <select
                className={fieldClass}
                value={form.barangay}
                onChange={(e) => setForm({ ...form, barangay: e.target.value })}
              >
                {BARANGAYS.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </label>
          </section>

          <section className={`${cardClass} space-y-3`}>
            <h2 className="text-lg font-bold text-slate-900">2. Medicines needed</h2>

            <div className="flex items-end gap-2">
              <label className={`${labelClass} min-w-0 flex-1`}>
                Medicine name and dosage
                <input
                  type="text"
                  value={medicineInput}
                  onChange={(e) => setMedicineInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addMedicine(medicineInput);
                    }
                  }}
                  placeholder="e.g. Losartan 50 mg"
                  className={fieldClass}
                />
              </label>
              <button
                type="button"
                onClick={() => addMedicine(medicineInput)}
                className="shrink-0 rounded-xl border border-emerald-600 px-4 py-3 font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                Add
              </button>
            </div>
            <p className="text-xs text-slate-500">
              To request more than one, tap <strong>Add</strong> after each medicine.
            </p>

            {form.medicines.length > 0 && (
              <ul className="space-y-2">
                {form.medicines.map((med) => (
                  <li
                    key={med}
                    className="flex items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-emerald-50 py-1 pl-3 pr-1"
                  >
                    <span className="min-w-0 break-words font-semibold text-emerald-800">
                      💊 {med}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeMedicine(med)}
                      className="shrink-0 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`${cardClass} space-y-4`}>
            <h2 className="text-lg font-bold text-slate-900">3. Who will claim it?</h2>

            <label className={labelClass}>
              Relationship to Patient
              <select
                className={fieldClass}
                value={form.relationship}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    relationship: e.target.value,
                    receiverName: e.target.value === "Self" ? prev.name : prev.receiverName,
                  }))
                }
              >
                {["Self", "Parent", "Spouse", "Child", "Sibling", "Representative"].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </label>

            <label className={labelClass}>
              Receiver
              <input
                required={form.relationship !== "Self"}
                disabled={form.relationship === "Self"}
                type="text"
                placeholder={
                  form.relationship === "Self"
                    ? form.name || "Same as patient (Self)"
                    : "Full name of person claiming medicine"
                }
                className={fieldClass}
                value={form.relationship === "Self" ? form.name : form.receiverName}
                onChange={(e) => setForm({ ...form, receiverName: e.target.value })}
              />
            </label>
          </section>

          <button
            disabled={loading || !hasAnyMedicine}
            type="submit"
            className="w-full rounded-xl bg-emerald-600 py-4 text-lg font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
          >
            {loading ? "Submitting..." : "Get Queue Number"}
          </button>
        </form>
      </main>
    </div>
  );
}