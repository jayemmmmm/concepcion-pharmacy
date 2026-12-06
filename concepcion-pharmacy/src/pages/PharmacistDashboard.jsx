import { exportDispensedToExcel } from "../utils/exportExcel";
import { useEffect, useMemo, useRef, useState } from "react";
import { db } from "../firebase";
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";

function resolveDateValue(timestampValue) {
  if (!timestampValue) return null;
  if (typeof timestampValue.toDate === "function") {
    const d = timestampValue.toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(timestampValue);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDispensedDate(dispensedAt) {
  const options = {
    month: "2-digit",
    day: "2-digit",
    year: "2-digit",
  };
  const date = resolveDateValue(dispensedAt);
  if (!date) {
    return new Date().toLocaleDateString("en-US", options);
  }
  return date.toLocaleDateString("en-US", options);
}

function formatFullDispensedDate(dispensedAt) {
  const date = resolveDateValue(dispensedAt);
  const targetDate = date || new Date();
  return targetDate.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatDispensedTime(dispensedAt) {
  const date = resolveDateValue(dispensedAt);
  if (!date) return "";
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatBirthday(birthday) {
  if (!birthday) return "";
  const options = {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  };

  if (typeof birthday.toDate === "function") {
    const d = birthday.toDate();
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", options);
  }

  if (typeof birthday === "string") {
    const trimmed = birthday.trim();
    const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
    if (isoMatch) {
      const month = String(Number(isoMatch[2])).padStart(2, "0");
      const day = String(Number(isoMatch[3])).padStart(2, "0");
      const year = isoMatch[1];
      return `${month}/${day}/${year}`;
    }

    const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(trimmed);
    if (slashMatch) {
      const month = String(Number(slashMatch[1])).padStart(2, "0");
      const day = String(Number(slashMatch[2])).padStart(2, "0");
      const year =
        slashMatch[3].length === 2 ? `20${slashMatch[3]}` : slashMatch[3];
      return `${month}/${day}/${year}`;
    }

    return trimmed;
  }

  const d = new Date(birthday);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", options);
}

function normalizeDateQuery(raw) {
  const cleaned = (raw || "").trim();
  if (!cleaned) return "";
  const parts = cleaned.split("/").map((p) => p.trim());
  if (parts.length === 3 && parts.every((p) => /^\d+$/.test(p))) {
    const month = String(Number(parts[0])).padStart(2, "0");
    const day = String(Number(parts[1])).padStart(2, "0");
    const year = parts[2].length === 4 ? parts[2].slice(-2) : parts[2].padStart(2, "0");
    return `${month}/${day}/${year}`;
  }
  return cleaned;
}

export default function PharmacistDashboard() {
  const [requests, setRequests] = useState([]);
  const [dispensedRequests, setDispensedRequests] = useState([]);
  const [nameFilter, setNameFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [philhealthDrafts, setPhilhealthDrafts] = useState({});
  const [facilityDrafts, setFacilityDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);
  const saveTimersRef = useRef({});

  useEffect(() => {
    const activeQuery = query(
      collection(db, "requests"),
      where("status", "in", ["waiting", "ready"]),
      orderBy("createdAt", "asc")
    );
    const unsubActive = onSnapshot(activeQuery, (snapshot) => {
      const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      setRequests(list);

      setPhilhealthDrafts((prev) => {
        const next = { ...prev };
        for (const item of list) {
          if (next[item.id] === undefined) {
            next[item.id] = item.philhealthId || "";
          }
        }
        return next;
      });

      setFacilityDrafts((prev) => {
        const next = { ...prev };
        for (const item of list) {
          if (next[item.id] === undefined) {
            next[item.id] = item.facility || "";
          }
        }
        return next;
      });
    });

    const dispensedQuery = query(
      collection(db, "requests"),
      where("status", "==", "dispensed")
    );
    const unsubDispensed = onSnapshot(dispensedQuery, (snapshot) => {
      const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => {
        const aTime = a.dispensedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0;
        const bTime = b.dispensedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0;
        return bTime - aTime;
      });
      setDispensedRequests(list);
    });

    return () => {
      unsubActive();
      unsubDispensed();
      Object.values(saveTimersRef.current).forEach((timerId) => clearTimeout(timerId));
    };
  }, []);

  const filteredDispensedRequests = useMemo(() => {
    const nameQ = nameFilter.trim().toLowerCase();
    const dateQ = dateFilter.trim();
    const normalizedDateQ = dateQ ? normalizeDateQuery(dateQ) : "";

    return dispensedRequests.filter((req) => {
      if (nameQ) {
        const patientName = (req.name || "").toLowerCase();
        if (!patientName.includes(nameQ)) return false;
      }

      if (dateQ) {
        const formatted = formatDispensedDate(req.dispensedAt);
        const compact = formatted
          .split("/")
          .map((part) => String(Number(part)))
          .join("/");
        const fullDateLabel = formatFullDispensedDate(req.dispensedAt).toLowerCase();
        const matchesDate =
          formatted === normalizedDateQ ||
          formatted.includes(dateQ) ||
          compact === dateQ.replace(/^0+/, "").replace(/\/0+/g, "/") ||
          fullDateLabel.includes(dateQ.toLowerCase());
        if (!matchesDate) return false;
      }

      return true;
    });
  }, [dispensedRequests, nameFilter, dateFilter]);

  const groupedDispensedByDate = useMemo(() => {
    const groupsMap = new Map();
    for (const req of filteredDispensedRequests) {
      const dateKey = formatFullDispensedDate(req.dispensedAt);
      if (!groupsMap.has(dateKey)) {
        groupsMap.set(dateKey, []);
      }
      groupsMap.get(dateKey).push(req);
    }
    return Array.from(groupsMap.entries()).map(([dateLabel, items]) => ({
      dateLabel,
      items,
    }));
  }, [filteredDispensedRequests]);

  const persistField = async (id, field, value) => {
    const timerKey = `${id}-${field}`;
    if (saveTimersRef.current[timerKey]) {
      clearTimeout(saveTimersRef.current[timerKey]);
      delete saveTimersRef.current[timerKey];
    }

    try {
      await updateDoc(doc(db, "requests", id), {
        [field]: (value ?? "").trim(),
      });
    } catch (err) {
      console.error(`Failed to auto-save ${field}:`, err);
    }
  };

  const scheduleAutoSave = (id, field, value) => {
    const timerKey = `${id}-${field}`;
    if (saveTimersRef.current[timerKey]) {
      clearTimeout(saveTimersRef.current[timerKey]);
    }
    saveTimersRef.current[timerKey] = setTimeout(() => {
      persistField(id, field, value);
    }, 400);
  };

  const updateStatus = async (id, status, req) => {
    setSavingId(id);
    try {
      const payload = { status };
      if (req) {
        payload.philhealthId = (
          philhealthDrafts[id] ??
          req.philhealthId ??
          ""
        ).trim();
        payload.facility = (
          facilityDrafts[id] ??
          req.facility ??
          ""
        ).trim();
      }
      if (status === "ready") {
        payload.calledAt = serverTimestamp();
      }
      if (status === "dispensed") {
        payload.dispensedAt = serverTimestamp();
      }
      await updateDoc(doc(db, "requests", id), payload);
    } finally {
      setSavingId(null);
    }
  };

  const deleteRequest = async (id, queueNumber, name) => {
    const confirmed = window.confirm(
      `Delete dispensed record ${queueNumber} (${name}) permanently?`
    );
    if (!confirmed) return;
    await deleteDoc(doc(db, "requests", id));
  };

  const handleExportToExcel = () => {
    exportDispensedToExcel(filteredDispensedRequests, {
      dateFilter: dateFilter.trim(),
      nameFilter: nameFilter.trim(),
    });
  };

  const hasDispensedFilter = Boolean(nameFilter.trim() || dateFilter.trim());

  return (
    <div className="min-h-screen bg-slate-100 p-6">
      <div className="max-w-5xl mx-auto space-y-10">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 mb-6">
            Concepcion Pharmacy — Live Request Queue ({requests.length})
          </h1>

          {requests.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl text-center text-slate-500">
              No pending medicine requests right now.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {requests.map((req) => {
                const currentPhilhealth =
                  philhealthDrafts[req.id] ?? req.philhealthId ?? "";
                const currentFacility =
                  facilityDrafts[req.id] ?? req.facility ?? "";
                const formattedBday = formatBirthday(req.birthday);

                return (
                  <div
                    key={req.id}
                    className={`bg-white p-5 rounded-2xl shadow border-l-8 ${
                      req.isSenior ? "border-amber-500" : "border-emerald-600"
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="text-2xl font-extrabold text-slate-900">
                          {req.queueNumber}
                        </span>
                        {req.isSenior && (
                          <span className="ml-2 px-2 py-0.5 bg-amber-100 text-amber-800 text-xs font-bold rounded">
                            SENIOR PRIORITY
                          </span>
                        )}
                        <h2 className="text-lg font-bold text-slate-800 mt-1">{req.name}</h2>
                        <p className="text-sm text-slate-500">
                          Age: {req.age}
                          {formattedBday ? ` • Bday: ${formattedBday}` : ""} • Brgy. {req.barangay}
                        </p>
                      </div>
                      <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-blue-100 text-blue-800">
                        {req.status}
                      </span>
                    </div>

                    <div className="mt-4 p-3 bg-slate-50 rounded-xl border text-sm space-y-2.5">
                      <p className="text-base font-bold text-emerald-700">💊 {req.medicine}</p>
                      <p>
                        <strong>Claimant:</strong> {req.relationship}
                      </p>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          PhilHealth Number
                        </label>
                        <input
                          type="text"
                          placeholder="Enter PhilHealth number"
                          value={currentPhilhealth}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setPhilhealthDrafts((prev) => ({
                              ...prev,
                              [req.id]: nextVal,
                            }));
                            scheduleAutoSave(req.id, "philhealthId", nextVal);
                          }}
                          onBlur={(e) => persistField(req.id, "philhealthId", e.target.value)}
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Facility
                        </label>
                        <input
                          type="text"
                          placeholder="Enter facility"
                          value={currentFacility}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setFacilityDrafts((prev) => ({
                              ...prev,
                              [req.id]: nextVal,
                            }));
                            scheduleAutoSave(req.id, "facility", nextVal);
                          }}
                          onBlur={(e) => persistField(req.id, "facility", e.target.value)}
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="mt-4 flex gap-2">
                      {req.status === "waiting" && (
                        <button
                          disabled={savingId === req.id}
                          onClick={() => updateStatus(req.id, "ready", req)}
                          className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl"
                        >
                          Call Patient (Ready)
                        </button>
                      )}
                      <button
                        disabled={savingId === req.id}
                        onClick={() => updateStatus(req.id, "dispensed", req)}
                        className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-xl"
                      >
                        Mark Dispensed
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-bold text-slate-800">
                Dispensed Patients ({filteredDispensedRequests.length})
              </h2>
              <input
                type="text"
                placeholder="Search patient name..."
                value={nameFilter}
                onChange={(e) => setNameFilter(e.target.value)}
                className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Filter date (e.g. 12/6/26)"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {hasDispensedFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setNameFilter("");
                    setDateFilter("");
                  }}
                  className="px-3 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-sm font-semibold rounded-xl"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={handleExportToExcel}
                disabled={filteredDispensedRequests.length === 0}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-sm font-semibold rounded-xl shadow-sm"
              >
                Export to Excel (.xlsx)
              </button>
            </div>
          </div>

          {groupedDispensedByDate.length === 0 ? (
            <div className="bg-white p-6 rounded-2xl text-center text-slate-500 border">
              {hasDispensedFilter
                ? `No dispensed patients found${
                    nameFilter.trim() ? ` matching "${nameFilter.trim()}"` : ""
                  }${dateFilter.trim() ? ` for "${dateFilter.trim()}"` : ""}.`
                : "No dispensed patients yet."}
            </div>
          ) : (
            <div className="space-y-7">
              {groupedDispensedByDate.map((group) => (
                <div key={group.dateLabel} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-300 pb-2">
                    <h3 className="text-lg font-bold text-slate-800">
                      {group.dateLabel}
                    </h3>
                    <span className="text-xs font-semibold text-slate-500">
                      {group.items.length} {group.items.length === 1 ? "record" : "records"}
                    </span>
                  </div>

                  <div className="grid md:grid-cols-2 gap-4">
                    {group.items.map((req) => {
                      const formattedBday = formatBirthday(req.birthday);
                      const dispensedTime = formatDispensedTime(req.dispensedAt);

                      return (
                        <div
                          key={req.id}
                          className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 opacity-90"
                        >
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="text-lg font-extrabold text-slate-800">
                                {req.queueNumber}
                              </span>
                              <span className="ml-2 text-base font-bold text-slate-800">
                                {req.name}
                              </span>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Age: {req.age}
                                {formattedBday ? ` • Bday: ${formattedBday}` : ""} • Brgy. {req.barangay}
                              </p>
                            </div>
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold uppercase bg-emerald-100 text-emerald-800">
                              DISPENSED
                            </span>
                          </div>

                          <div className="mt-3 pt-3 border-t text-sm text-slate-700 space-y-1">
                            <p className="font-semibold text-emerald-700">💊 {req.medicine}</p>
                            {req.philhealthId && (
                              <p className="text-xs text-slate-600">
                                <strong>PhilHealth:</strong> {req.philhealthId}
                              </p>
                            )}
                            {req.facility && (
                              <p className="text-xs text-slate-600">
                                <strong>Facility:</strong> {req.facility}
                              </p>
                            )}
                            <p className="text-xs font-medium text-slate-600 pt-1">
                              Date Dispensed: {formatDispensedDate(req.dispensedAt)}
                              {dispensedTime ? ` • Time: ${dispensedTime}` : ""}
                            </p>
                          </div>

                          <div className="mt-3 pt-3 border-t flex justify-end">
                            <button
                              onClick={() => deleteRequest(req.id, req.queueNumber, req.name)}
                              className="px-3 py-1.5 bg-red-50 text-red-700 hover:bg-red-100 text-xs font-semibold rounded-lg border border-red-200"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}