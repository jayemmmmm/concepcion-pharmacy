import { useState, useEffect, useMemo } from "react";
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

const MEDICINE_CATEGORIES = [
  {
    category: "Anti-Asthma / COPD / Cough Suppressant / Mucolytic",
    items: [
      "Acetylcysteine 600 mg effervescent tab",
      "Butamirate citrate 50 mg tab",
      "Butamirate citrate 7.5 mg/5 mL syrup 120 mL",
      "Lagundi 600 mg tab",
      "Lagundi 300 mg/5 mL syrup",
      "Montelukast 10 mg tab",
      "Montelukast 5 mg/tablet (100 tablets/box)",
      "Montelukast 4 mg chewable tablet (100 tablets/box)",
      "Prednisone 10 mg tab",
      "Ipratropium bromide + salbutamol 500 mcg + 2.5 mg nebule 2.5 mL",
      "Lagundi 300 mg/5 mL syrup 60 mL",
      "Salbutamol (as sulfate) 2 mg/5 mL syrup 60 mL",
      "Fluticasone + salmeterol 250 mcg + 25 mcg x 120 actuations MDI",
      "Budesonide 250 mcg/mL 2 mL nebule 30s/box",
      "Budesonide + formoterol 160 mcg + 4.5 mcg x 60 doses inhaler",
    ],
  },
  {
    category: "Antihistamine",
    items: [
      "Cetirizine (as dihydrochloride) 1 mg/1 mL syrup 60 mL",
      "Cetirizine (as dihydrochloride) 2.5 mg/mL 10 mL drops",
      "Cetirizine (as dihydrochloride) 10 mg tab",
      "Chlorphenamine maleate 4 mg tab",
      "Diphenhydramine HCl 2.5 mg/mL syrup 60 mL",
      "Diphenhydramine 25 mg cap",
      "Diphenhydramine 50 mg cap",
      "Loratadine 10 mg tab",
    ],
  },
  {
    category: "Antacid / Gut Support / Other Therapy",
    items: [
      "Aluminum magnesium 200 mg/tab",
      "Aluminum magnesium suspension",
      "Hyoscine N-butylbromide 10 mg tab",
      "Omeprazole 20 mg cap (100 capsules/box)",
      "Omeprazole 40 mg cap",
      "Pantoprazole 40 mg tab",
    ],
  },
  {
    category: "Anti-Infectious",
    items: [
      "Amoxicillin 500 mg caps",
      "Amoxicillin 250 mg/5 mL powder for susp 60 mL",
      "Azithromycin 500 mg tab",
      "Cefalexin 500 mg cap",
      "Cefalexin 250 mg/5 mL powder for susp",
      "Cefixime 200 mg capsule",
      "Cefixime 100 mg/5 mL granules for suspension 60 mL",
      "Cefuroxime (as axetil) 500 mg tab",
      "Cefuroxime 250 mg/5 mL powder for susp 50 mL",
      "Ciprofloxacin 500 mg tab",
      "Clarithromycin 250 mg/5 mL susp in 70 mL",
      "Clindamycin 300 mg cap",
      "Co-amoxiclav 625 mg tab",
      "Co-amoxiclav 200 mg + 28.5 mg/5 mL susp",
      "Co-amoxiclav 400 mg + 57 mg/5 mL granules for suspension 70 mL",
      "Cloxacillin 500 mg cap",
      "Doxycycline (as hyclate) 100 mg cap",
      "Levofloxacin 500 mg tab",
      "Metronidazole 500 mg tab",
      "Nitrofurantoin 100 mg cap",
      "Ofloxacin 400 mg tab",
      "Oseltamivir 75 mg capsule",
      "Tobramycin ophthalmic drop 5 mL soln",
      "Tobramycin + dexamethasone 0.3% + 0.1% ophthalmic drop 5 mL soln",
    ],
  },
  {
    category: "Anti-Hypertensive",
    items: [
      "Amlodipine 5 mg tab",
      "Amlodipine 10 mg tab",
      "Atenolol 50 mg tablet",
      "Captopril 25 mg tab",
      "Carvedilol 6.25 mg tab",
      "Carvedilol 25 mg tab",
      "Clonidine 75 mcg tablet",
      "Diltiazem 60 mg capsule",
      "Enalapril 20 mg tablet 90s/box",
      "Losartan 50 mg tab",
      "Losartan 100 mg tab",
      "Losartan + hydrochlorothiazide 50 mg/12.5 mg tablet",
      "Metoprolol 50 mg tartrate tab",
      "Tamsulosin HCl 200 mcg cap",
      "Tamsulosin HCl 400 mcg capsule 30s/box",
      "Telmisartan 40 mg tab",
      "Telmisartan 40 mg + hydrochlorothiazide 12.5 mg tab",
      "Telmisartan 80 mg tab",
    ],
  },
  {
    category: "Anti-Thrombotics",
    items: ["Aspirin 80 mg tab", "Clopidogrel 75 mg tab"],
  },
  {
    category: "Anti-Angina",
    items: [
      "Isosorbide dinitrate 10 mg tab",
      "Isosorbide dinitrate 5 mg tablet",
      "Isosorbide mononitrate 30 mg tab",
      "Trimetazidine 35 mg tab",
    ],
  },
  {
    category: "Anti-Vertigo",
    items: ["Betahistine 16 mg tab", "Cinnarizine 25 mg tab"],
  },
  {
    category: "Analgesic / Antipyretic / Nervous System",
    items: [
      "Celecoxib 200 mg cap",
      "Gabapentin 100 mg tab",
      "Mefenamic acid 500 mg cap",
      "Paracetamol 500 mg tab",
      "Paracetamol 100 mg/mL (alcohol-free) 15 mL drops",
      "Paracetamol 125 mg/5 mL (alcohol-free) suspension 60 mL",
      "Paracetamol 250 mg/5 mL susp 60 mL (alcohol-free)",
      "Ibuprofen 400 mg tablet 100s/box",
    ],
  },
  {
    category: "Diuretic / Gout",
    items: [
      "Hydrochlorothiazide 12.5 mg tab",
      "Hydrochlorothiazide 25 mg tab",
      "Furosemide 40 mg tab",
      "Colchicine 500 mcg tab",
    ],
  },
  {
    category: "Vitamins",
    items: [
      "Ascorbic acid 500 mg tab",
      "Ascorbic acid syrup 100 mg/5 mL",
      "Ascorbic acid 100 mg/mL drops 15 mL",
      "Calcium carbonate 500 mg tab",
      "Calcium carbonate + cholecalciferol (Vit. D3) 600 mg + 400 IU tab",
      "Ferrous sulfate w/ folic acid 60 mg elemental iron + 40 mcg tab",
      "Iron (ferrous salt) equiv. to 60 mg elemental iron tab",
      "Iron (ferrous salt) equiv. to 30 mg elemental iron/5 mL syrup 60 mL",
      "Micronutrient powder 1g sachet 30s/box",
      "Multivitamins caps",
      "Multivitamins syrup 60 mL",
      "Multivitamins oral drops 15 mL",
      "Vitamin B complex tablet 100 mg/50 mg/50 mcg",
      "Vitamin A 100,000 IU 100s/bottle",
      "Vitamin A 200,000 IU 100s/bottle",
      "Zinc sulfate equiv. 20 mg elem. zinc/5 mL syrup 60 mL",
      "Zinc sulfate equiv. 10 mg elem. zinc/drops 15 mL",
    ],
  },
  {
    category: "Anti-Dyslipidemia",
    items: [
      "Atorvastatin 10 mg/tab (100 tablets/box)",
      "Atorvastatin 20 mg tab",
      "Atorvastatin 40 mg tab",
      "Fenofibrate 200 mg cap",
      "Fenofibrate 160 mg cap",
      "Rosuvastatin 20 mg tab",
      "Rosuvastatin 10 mg tab",
      "Simvastatin 20 mg tab",
    ],
  },
  {
    category: "Anti-Diabetics",
    items: [
      "Dapagliflozin 10 mg film coated tab",
      "Gliclazide 80 mg tab",
      "Gliclazide 60 mg tab",
      "Gliclazide 30 mg tab",
      "Insulin 70/30",
      "Metformin 500 mg tab",
    ],
  },
  {
    category: "Anti-Viral",
    items: ["Aciclovir 800 mg tablet 20s/box"],
  },
  {
    category: "Topicals",
    items: [
      "Hydrocortisone cream 1% 10 grams",
      "Ketoconazole cream 15g tube",
      "Clotrimazole cream",
      "Mupirocin ointment 2% 20 mg/g 5g",
      "Betamethasone",
      "Sulfur ointment",
    ],
  },
  {
    category: "Mental Health Drugs",
    items: [
      "Chlorpromazine 200 mg tablet 100s/box",
      "Escitalopram 10 mg tablet 30s/box",
      "Haloperidol 5 mg tablet 100s/box",
      "Levetiracetam 500 mg tablet 30s/box",
      "Olanzapine 10 mg tablet 100s/box",
      "Quetiapine 200 mg tablet 30s/box",
      "Risperidone 2 mg tablet 30s/box",
      "Sodium valproate + valproic acid 500 mg controlled release tablet",
    ],
  },
];

const ALL_MEDICINES = MEDICINE_CATEGORIES.flatMap((group) => group.items);

export default function PatientPortal() {
  const [ticketId, setTicketId] = useState(localStorage.getItem("activeTicketId") || null);
  const [ticketData, setTicketData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [medicineSearch, setMedicineSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [pickerMedicine, setPickerMedicine] = useState("");
  const [form, setForm] = useState({
    name: "",
    age: "",
    barangay: "San Nicolas Poblacion",
    medicines: ALL_MEDICINES[0] ? [ALL_MEDICINES[0]] : [],
    receiverName: "",
    relationship: "Self"
  });

  const filteredMedicineGroups = useMemo(() => {
    const q = medicineSearch.trim().toLowerCase();

    return MEDICINE_CATEGORIES.filter(
      (group) => selectedCategory === "ALL" || group.category === selectedCategory
    )
      .map((group) => ({
        category: group.category,
        items: group.items.filter(
          (med) =>
            !q ||
            med.toLowerCase().includes(q) ||
            group.category.toLowerCase().includes(q)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [medicineSearch, selectedCategory]);

  const totalMedicineMatches = useMemo(
    () => filteredMedicineGroups.reduce((sum, group) => sum + group.items.length, 0),
    [filteredMedicineGroups]
  );

  useEffect(() => {
    if (!ticketId) return;
    const unsub = onSnapshot(doc(db, "requests", ticketId), (snap) => {
      if (snap.exists()) setTicketData(snap.data());
    });
    return () => unsub();
  }, [ticketId]);

  const addMedicine = (medToAdd) => {
    const chosen = (medToAdd || "").trim();
    if (!chosen) return;
    setForm((prev) => {
      if (prev.medicines.includes(chosen)) return prev;
      return { ...prev, medicines: [...prev.medicines, chosen] };
    });
  };

  const removeMedicine = (medToRemove) => {
    setForm((prev) => ({
      ...prev,
      medicines: prev.medicines.filter((m) => m !== medToRemove),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.medicines.length === 0) {
      alert("Please select at least one medicine.");
      return;
    }
    setLoading(true);
    try {
      const isSenior = Number(form.age) >= 60;
      const prefix = isSenior ? "P" : "R";
      const randomNum = Math.floor(100 + Math.random() * 900);
      const queueNumber = `${prefix}-${randomNum}`;
      const resolvedReceiver =
        form.relationship === "Self"
          ? form.name.trim()
          : form.receiverName.trim() || form.name.trim();

      const docRef = await addDoc(collection(db, "requests"), {
        name: form.name,
        age: Number(form.age),
        barangay: form.barangay,
        medicines: form.medicines,
        medicine: form.medicines.join(", "),
        receiverName: resolvedReceiver,
        relationship: form.relationship,
        isSenior,
        queueNumber,
        status: "waiting",
        createdAt: serverTimestamp()
      });

      localStorage.setItem("activeTicketId", docRef.id);
      setTicketId(docRef.id);
    } catch (err) {
      alert("Error submitting request: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  if (ticketId && ticketData) {
    const ticketMedicines = Array.isArray(ticketData.medicines) && ticketData.medicines.length > 0
      ? ticketData.medicines
      : ticketData.medicine
        ? [ticketData.medicine]
        : [];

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
              onClick={() => { localStorage.removeItem("activeTicketId"); setTicketId(null); }}
              className="w-full py-3 bg-emerald-600 text-white font-bold rounded-xl"
            >
              Request Another Medicine
            </button>
          )}
        </div>
      </div>
    );
  }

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
            <label className="block text-sm font-semibold text-slate-700">Age</label>
            <input
              required
              type="number"
              min="0"
              max="120"
              placeholder="e.g. 65"
              className="mt-1 w-full p-3 border rounded-xl text-base"
              value={form.age}
              onChange={(e) => setForm({ ...form, age: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700">Barangay</label>
            <select
              className="mt-1 w-full p-3 border rounded-xl text-base bg-white"
              value={form.barangay}
              onChange={(e) => setForm({ ...form, barangay: e.target.value })}
            >
              {BARANGAYS.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
        </div>

        <div className="space-y-2 min-w-0">
          <label className="block text-sm font-semibold text-slate-700">
            Medicines Needed ({form.medicines.length} selected)
          </label>

          <input
            type="text"
            value={medicineSearch}
            onChange={(e) => setMedicineSearch(e.target.value)}
            placeholder="Search medicine name or dosage..."
            className="w-full px-3 py-2 border rounded-xl text-sm"
          />

          <select
            aria-label="Filter by medicine category"
            className="w-full min-w-0 truncate px-3 py-2 border rounded-xl text-sm bg-white"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
          >
            <option value="ALL">All Categories ({MEDICINE_CATEGORIES.length})</option>
            {MEDICINE_CATEGORIES.map((group) => (
              <option key={group.category} value={group.category}>
                {group.category}
              </option>
            ))}
          </select>

          <select
            className="w-full min-w-0 truncate p-3 border rounded-xl text-sm bg-white"
            value={pickerMedicine}
            onChange={(e) => {
              const chosen = e.target.value;
              setPickerMedicine("");
              if (chosen) {
                addMedicine(chosen);
              }
            }}
          >
            <option value="">
              {totalMedicineMatches === 0
                ? "No matching medicine found"
                : `Tap to add a medicine (${totalMedicineMatches} available)`}
            </option>
            {filteredMedicineGroups.map((group) => (
              <optgroup key={group.category} label={group.category}>
                {group.items.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          {(medicineSearch || selectedCategory !== "ALL") && (
            <div className="flex justify-between items-center text-xs text-slate-500">
              <span>{totalMedicineMatches} matching medicine(s)</span>
              <button
                type="button"
                onClick={() => {
                  setMedicineSearch("");
                  setSelectedCategory("ALL");
                }}
                className="text-emerald-700 font-semibold hover:underline"
              >
                Reset filter
              </button>
            </div>
          )}

          {form.medicines.length > 0 ? (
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
          ) : (
            <p className="text-xs text-red-600">Select at least one medicine to submit.</p>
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
          disabled={loading || form.medicines.length === 0}
          type="submit"
          className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-lg rounded-xl shadow disabled:opacity-50"
        >
          {loading ? "Submitting..." : "Get Queue Number"}
        </button>
      </form>
    </div>
  );
}