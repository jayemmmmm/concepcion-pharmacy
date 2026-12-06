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

const LONG_VIBRATE_PATTERN = [
  800, 250, 800, 250, 800, 250,
  1000, 250, 1000, 250, 1000, 250,
  1200, 250, 1200
];

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const VIBRATE_CYCLE_MS = 7500;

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

export default function PatientPortal() {
  const [ticketId, setTicketId] = useState(localStorage.getItem("activeTicketId") || null);
  const [ticketData, setTicketData] = useState(null);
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
      if (snap.exists()) setTicketData(snap.data());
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
      navigator.vibrate(LONG_VIBRATE_PATTERN);
    };

    const currentStatus = ticketData?.status;
    if (!currentStatus) return stopVibration;

    if (currentStatus === "ready" && prevStatusRef.current !== "ready") {
      stopVibration();
      vibrateEndTimeRef.current = Date.now() + FIVE_MINUTES_MS;
      pulseIfActive();

      vibrateLoopRef.current = setInterval(() => {
        pulseIfActive();
      }, VIBRATE_CYCLE_MS);
    } else if (currentStatus !== "ready") {
      stopVibration();
    }

    prevStatusRef.current = currentStatus;
    return stopVibration;
  }, [ticketData?.status, ticketData?.calledAt]);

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

    return (
      <div className="min-h-screen bg-slate-100 p-4 flex items-center justify-center">
        <div className="bg-white w-full max-w-md rounded-2xl shadow-lg p-6 text-center space-y-4">
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">
            Concepcion LGU Pharmacy
          </p>
          <div className="bg-emerald-50 border-2 border-emerald-500 rounded-xl py-6">
            <p className="text-xs text-slate-500">YOUR QUEUE NUMBER</p>
            <h1 className="text-5xl font-extrabold text-emerald-700 mt-1">
              {ticketData.queueNumber}
            </h1>
            {ticketData.isSenior && (
              <span className="inline-block mt-2 px-3 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full">
                PRIORITY LANE (SENIOR)
              </span>
            )}
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border">
            <p className="text-xs text-slate-500">CURRENT STATUS</p>
            <p className="text-xl font-bold uppercase mt-1 text-blue-700">
              {ticketData.status === "waiting" && "⏳ Waiting in Queue"}
              {ticketData.status === "ready" && "✅ Ready! Proceed to Window"}
              {ticketData.status === "dispensed" && "🎉 Medicine Claimed"}
            </p>
          </div>

          <div className="text-left text-sm text-slate-600 space-y-1 border-t pt-4">
            <p><strong>Patient:</strong> {ticketData.name} ({ticketData.age} yrs)</p>
            {formattedBirthday && (
              <p><strong>Birthday:</strong> {formattedBirthday}</p>
            )}
            <p><strong>Barangay:</strong> {ticketData.barangay}</p>
            <div>
              <strong>Medicines ({ticketMedicines.length}):</strong>
              <ul className="list-disc list-inside mt-1 space-y-0.5 text-slate-700">
                {ticketMedicines.map((med) => (
                  <li key={med}>{med}</li>
                ))}
              </ul>
            </div>
            <p><strong>Receiver:</strong> {ticketData.receiverName || ticketData.name}</p>
            <p><strong>Relationship:</strong> {ticketData.relationship}</p>
          </div>

          {ticketData.status === "dispensed" && (
            <button
              onClick={() => {
                localStorage.removeItem("activeTicketId");
                setTicketId(null);
              }}
              className="w-full py-3 bg-emerald-600 text-white font-bold rounded-xl"
            >
              Request Another Medicine
            </button>
          )}
        </div>
      </div>
    );
  }

  const hasAnyMedicine = form.medicines.length > 0 || medicineInput.trim().length > 0;

  return (
    <div className="min-h-screen bg-slate-100 p-4 flex justify-center">
      <form onSubmit={handleSubmit} className="bg-white w-full max-w-md rounded-2xl shadow-md p-6 space-y-4">
        <div className="border-b pb-3">
          <h1 className="text-xl font-bold text-slate-800">Concepcion Medicine Request</h1>
          <p className="text-xs text-slate-500">Fill out clearly to get your queue number</p>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700">Patient Full Name</label>
          <input
            required
            type="text"
            placeholder="e.g. Juan Dela Cruz"
            className="mt-1 w-full p-3 border rounded-xl text-base"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-slate-700">Birthday</label>
            <input
              required
              type="date"
              max={new Date().toISOString().split("T")[0]}
              className="mt-1 w-full p-3 border rounded-xl text-base bg-white"
              value={form.birthday}
              onChange={handleBirthdayChange}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700">Age</label>
            <input
              required
              type="number"
              min="0"
              max="120"
              placeholder="Auto-filled or type age"
              className="mt-1 w-full p-3 border rounded-xl text-base"
              value={form.age}
              onChange={(e) => setForm({ ...form, age: e.target.value })}
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700">Barangay</label>
          <select
            className="mt-1 w-full p-3 border rounded-xl text-base bg-white"
            value={form.barangay}
            onChange={(e) => setForm({ ...form, barangay: e.target.value })}
          >
            {BARANGAYS.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>

        <div className="space-y-2 min-w-0">
          <label className="block text-sm font-semibold text-slate-700">
            Medicines Needed ({form.medicines.length} added)
          </label>

          <div className="flex gap-2">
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
              placeholder="Type medicine name & dosage (e.g. Losartan 50 mg)"
              className="flex-1 min-w-0 p-3 border rounded-xl text-base"
            />
            <button
              type="button"
              onClick={() => addMedicine(medicineInput)}
              className="px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl shrink-0"
            >
              Add
            </button>
          </div>
          <p className="text-xs text-slate-500">
            Type a medicine and tap <strong>Add</strong> or press Enter to list multiple medicines.
          </p>

          {form.medicines.length > 0 && (
            <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              {form.medicines.map((med) => (
                <div
                  key={med}
                  className="flex items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 text-sm"
                >
                  <span className="font-medium text-slate-800">{med}</span>
                  <button
                    type="button"
                    onClick={() => removeMedicine(med)}
                    className="text-xs font-semibold text-red-600 hover:text-red-800"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700">Receiver</label>
          <input
            required={form.relationship !== "Self"}
            disabled={form.relationship === "Self"}
            type="text"
            placeholder={
              form.relationship === "Self"
                ? form.name || "Same as patient (Self)"
                : "Full name of person claiming medicine"
            }
            className="mt-1 w-full p-3 border rounded-xl text-base disabled:bg-slate-100 disabled:text-slate-500"
            value={form.relationship === "Self" ? form.name : form.receiverName}
            onChange={(e) => setForm({ ...form, receiverName: e.target.value })}
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700">Relationship to Patient</label>
          <select
            className="mt-1 w-full p-3 border rounded-xl text-base bg-white"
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

        <button
          disabled={loading || !hasAnyMedicine}
          type="submit"
          className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-lg rounded-xl shadow disabled:opacity-50"
        >
          {loading ? "Submitting..." : "Get Queue Number"}
        </button>
      </form>
    </div>
  );
}