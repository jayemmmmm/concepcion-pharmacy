import { useState, useEffect, useRef } from "react";
import { db } from "../firebase";
import { collection, addDoc, doc, onSnapshot, serverTimestamp } from "firebase/firestore";

/*
  DESIGN NOTES
  - Type: Atkinson Hyperlegible (made for low-vision readers; many patients are seniors). One family, weights do the work.
  - Color: pine #0F3D33 (brand/ink), mint-grey #E9EFEC (page), white (paper), signal amber #FFB703 (only for "ready").
  - Memorable element: the queue ticket, with torn-stub notches. It turns amber when your medicine is ready.
  - Form: three plain sections, 52px+ fields, sentence-case labels, visible focus rings.
*/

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

/* ---------- shared style tokens ---------- */

const FONT_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&display=swap');
.pp-root { font-family: 'Atkinson Hyperlegible', system-ui, sans-serif; }
`;

const field =
  "mt-1.5 w-full min-h-[52px] px-4 rounded-xl border-2 border-[#C9D6D0] bg-white text-[17px] text-[#0F3D33] placeholder:text-[#7C918A] focus:outline-none focus-visible:border-[#0F3D33] focus-visible:ring-4 focus-visible:ring-[#0F3D33]/15 disabled:bg-[#EEF2F0] disabled:text-[#7C918A]";
const label = "block text-[15px] font-bold text-[#0F3D33]";

function Section({ title, children }) {
  return (
    <fieldset className="space-y-4">
      <legend className="text-lg font-bold text-[#0F3D33] mb-1">{title}</legend>
      {children}
    </fieldset>
  );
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

  if (liveStatus === "dispensed") return null;

  const isReady = liveStatus === "ready";

  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      className={`min-h-[44px] pl-3 pr-4 rounded-full text-sm font-bold border-2 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0F3D33]/25 ${
        isReady
          ? "bg-[#FFB703] border-[#B37F00] text-[#3A2900] motion-safe:animate-pulse"
          : "bg-white border-[#C9D6D0] text-[#0F3D33] hover:border-[#0F3D33]"
      }`}
    >
      <span className={`h-2.5 w-2.5 rounded-full ${isReady ? "bg-[#3A2900]" : "bg-[#7C918A]"}`} />
      <span className="tabular-nums">{liveQueueNumber}</span>
      <span className="font-normal truncate max-w-[9rem]">{liveName}</span>
      {isReady && <span>Ready</span>}
    </button>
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

  /* ---------------- TICKET VIEW ---------------- */

  if (ticketId && ticketData) {
    const ticketMedicines =
      Array.isArray(ticketData.medicines) && ticketData.medicines.length > 0
        ? ticketData.medicines
        : ticketData.medicine
          ? [ticketData.medicine]
          : [];
    const formattedBirthday = formatBirthdayDisplay(ticketData.birthday);
    const isReady = ticketData.status === "ready";
    const isDone = ticketData.status === "dispensed";
    const pageBg = isReady ? "bg-[#FFE9A8]" : "bg-[#E9EFEC]";
    const notchBg = isReady ? "bg-[#FFE9A8]" : "bg-[#E9EFEC]";

    return (
      <div className={`pp-root min-h-screen px-4 py-8 flex justify-center items-start ${pageBg}`}>
        <style>{FONT_CSS}</style>
        <div className="w-full max-w-md">
          <p className="text-center text-[15px] font-bold text-[#0F3D33] mb-4">
            Concepcion LGU Pharmacy
          </p>

          <div className="rounded-3xl bg-white shadow-[0_10px_30px_-12px_rgba(15,61,51,0.35)] overflow-hidden">
            {/* Stub: the number */}
            <div className={`px-6 pt-8 pb-7 text-center ${isReady ? "bg-[#FFB703]" : "bg-[#0F3D33]"}`}>
              <p className={`text-[15px] ${isReady ? "text-[#3A2900]" : "text-[#B9D3C9]"}`}>
                Your queue number
              </p>
              <h1
                className={`mt-1 text-[84px] leading-none font-bold tabular-nums tracking-tight ${
                  isReady ? "text-[#1F1500]" : "text-white"
                }`}
              >
                {ticketData.queueNumber}
              </h1>
              {ticketData.isSenior && (
                <p
                  className={`mt-3 inline-block rounded-full px-3 py-1 text-sm font-bold ${
                    isReady ? "bg-[#1F1500] text-[#FFB703]" : "bg-[#FFB703] text-[#1F1500]"
                  }`}
                >
                  Senior priority lane
                </p>
              )}
            </div>

            {/* Perforation */}
            <div className="relative h-0">
              <span className={`absolute -left-4 -top-4 h-8 w-8 rounded-full ${notchBg}`} />
              <span className={`absolute -right-4 -top-4 h-8 w-8 rounded-full ${notchBg}`} />
              <div className="mx-6 border-t-2 border-dashed border-[#C9D6D0]" />
            </div>

            {/* Status */}
            <div className="px-6 pt-7 pb-2" role="status" aria-live="polite">
              <p
                className={`text-2xl font-bold ${
                  isReady ? "text-[#8A5A00]" : isDone ? "text-[#0F3D33]" : "text-[#0F3D33]"
                }`}
              >
                {ticketData.status === "waiting" && "Waiting for your turn"}
                {isReady && "Ready. Go to the window now."}
                {isDone && "Medicine claimed"}
              </p>
              <p className="mt-1 text-[15px] text-[#4B635B]">
                {ticketData.status === "waiting" &&
                  "Keep this page open. Your phone will vibrate and ring when it is ready."}
                {isReady && "Show this number to the pharmacist."}
                {isDone && "Thank you. You can request another medicine below."}
              </p>
            </div>

            {/* Details */}
            <dl className="px-6 py-5 text-[16px] grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5">
              <dt className="text-[#4B635B]">Patient</dt>
              <dd className="font-bold text-[#0F3D33]">
                {ticketData.name} ({ticketData.age} yrs)
              </dd>
              {formattedBirthday && (
                <>
                  <dt className="text-[#4B635B]">Birthday</dt>
                  <dd className="font-bold text-[#0F3D33]">{formattedBirthday}</dd>
                </>
              )}
              <dt className="text-[#4B635B]">Barangay</dt>
              <dd className="font-bold text-[#0F3D33]">{ticketData.barangay}</dd>
              <dt className="text-[#4B635B]">Receiver</dt>
              <dd className="font-bold text-[#0F3D33]">
                {ticketData.receiverName || ticketData.name}
                <span className="font-normal text-[#4B635B]"> ({ticketData.relationship})</span>
              </dd>
              <dt className="text-[#4B635B]">Medicines</dt>
              <dd>
                <ul className="space-y-1">
                  {ticketMedicines.map((med) => (
                    <li key={med} className="font-bold text-[#0F3D33]">{med}</li>
                  ))}
                </ul>
              </dd>
            </dl>

            <div className="px-6 pb-6">
              <button
                type="button"
                onClick={handleOpenAnotherForm}
                className={`w-full min-h-[52px] rounded-xl font-bold text-[17px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0F3D33]/25 ${
                  isDone
                    ? "bg-[#0F3D33] text-white hover:bg-[#0A2B24]"
                    : "bg-white text-[#0F3D33] border-2 border-[#0F3D33] hover:bg-[#EEF2F0]"
                }`}
              >
                {isDone ? "Request another medicine" : "Start another request"}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- FORM VIEW ---------------- */

  const hasAnyMedicine = form.medicines.length > 0 || medicineInput.trim().length > 0;

  return (
    <div className="pp-root min-h-screen bg-[#E9EFEC] px-4 py-6 flex justify-center">
      <style>{FONT_CSS}</style>
      <div className="w-full max-w-md space-y-4">
        {recentTickets.length > 0 && (
          <div className="rounded-2xl bg-white p-4 shadow-[0_6px_20px_-12px_rgba(15,61,51,0.35)]">
            <p className="text-[15px] font-bold text-[#0F3D33]">Your active queue numbers</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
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

        <form
          onSubmit={handleSubmit}
          className="rounded-3xl bg-white overflow-hidden shadow-[0_10px_30px_-12px_rgba(15,61,51,0.35)]"
        >
          <header className="bg-[#0F3D33] px-6 py-6">
            <p className="text-[15px] text-[#B9D3C9]">Concepcion LGU Pharmacy</p>
            <h1 className="mt-1 text-[28px] leading-tight font-bold text-white">
              Request medicines
            </h1>
            <p className="mt-1.5 text-[15px] text-[#D5E5DE]">
              Fill this in to get your queue number. Seniors (60+) are placed in the priority lane.
            </p>
          </header>

          <div className="px-6 py-7 space-y-8">
            <Section title="About the patient">
              <div>
                <label className={label} htmlFor="pp-name">Full name</label>
                <input
                  id="pp-name"
                  required
                  type="text"
                  autoComplete="name"
                  placeholder="Juan Dela Cruz"
                  className={field}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-[1fr_6.5rem] gap-3">
                <div>
                  <label className={label} htmlFor="pp-bday">Birthday</label>
                  <input
                    id="pp-bday"
                    required
                    type="date"
                    max={new Date().toISOString().split("T")[0]}
                    className={field}
                    value={form.birthday}
                    onChange={handleBirthdayChange}
                  />
                </div>
                <div>
                  <label className={label} htmlFor="pp-age">Age</label>
                  <input
                    id="pp-age"
                    required
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="120"
                    placeholder="Auto"
                    className={field}
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className={label} htmlFor="pp-brgy">Barangay</label>
                <select
                  id="pp-brgy"
                  className={field}
                  value={form.barangay}
                  onChange={(e) => setForm({ ...form, barangay: e.target.value })}
                >
                  {BARANGAYS.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
            </Section>

            <Section title="Medicines needed">
              <div>
                <label className={label} htmlFor="pp-med">
                  Medicine name and dosage
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="pp-med"
                    type="text"
                    value={medicineInput}
                    onChange={(e) => setMedicineInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addMedicine(medicineInput);
                      }
                    }}
                    placeholder="Losartan 50 mg"
                    className={`${field} !mt-0 flex-1 min-w-0`}
                  />
                  <button
                    type="button"
                    onClick={() => addMedicine(medicineInput)}
                    className="min-h-[52px] px-5 rounded-xl bg-[#0F3D33] hover:bg-[#0A2B24] text-white font-bold shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0F3D33]/25"
                  >
                    Add
                  </button>
                </div>
                <p className="mt-1.5 text-sm text-[#4B635B]">
                  Tap Add after each medicine to list more than one.
                </p>
              </div>

              {form.medicines.length > 0 && (
                <ul className="rounded-xl border-2 border-[#C9D6D0] divide-y divide-[#E3EAE6]">
                  {form.medicines.map((med) => (
                    <li key={med} className="flex items-center justify-between gap-3 pl-4 pr-1 py-1">
                      <span className="font-bold text-[#0F3D33] break-words min-w-0">{med}</span>
                      <button
                        type="button"
                        onClick={() => removeMedicine(med)}
                        aria-label={`Remove ${med}`}
                        className="min-h-[44px] px-3 text-[15px] font-bold text-[#B3261E] hover:bg-[#FDECEA] rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#B3261E]/20"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Who will claim it">
              <div>
                <label className={label} htmlFor="pp-rel">Relationship to patient</label>
                <select
                  id="pp-rel"
                  className={field}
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
              </div>

              <div>
                <label className={label} htmlFor="pp-recv">Receiver's full name</label>
                <input
                  id="pp-recv"
                  required={form.relationship !== "Self"}
                  disabled={form.relationship === "Self"}
                  type="text"
                  placeholder={
                    form.relationship === "Self"
                      ? form.name || "Same as the patient"
                      : "Name of the person claiming"
                  }
                  className={field}
                  value={form.relationship === "Self" ? form.name : form.receiverName}
                  onChange={(e) => setForm({ ...form, receiverName: e.target.value })}
                />
              </div>
            </Section>

            <button
              disabled={loading || !hasAnyMedicine}
              type="submit"
              className="w-full min-h-[60px] rounded-2xl bg-[#FFB703] hover:bg-[#F2A900] text-[#1F1500] font-bold text-xl shadow-[0_4px_0_0_#B37F00] active:translate-y-[2px] active:shadow-[0_2px_0_0_#B37F00] disabled:opacity-45 disabled:shadow-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0F3D33]/30"
            >
              {loading ? "Getting your number…" : "Get my queue number"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}