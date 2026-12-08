import { exportDispensedToExcel } from "../utils/exportExcel";
import { useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "../firebase";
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

/* ---------- Presentational components ---------- */

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30";

function StatCard({ label, value, accent }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex items-center gap-2">
        <span className={`h-2 w-2 shrink-0 rounded-full ${accent}`} />
        <p className="text-xs font-medium text-slate-500 sm:text-sm">{label}</p>
      </div>
      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">
        {value}
      </p>
    </div>
  );
}

function TabButton({ active, onClick, children, count }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition sm:flex-none ${
        active
          ? "bg-white text-slate-900 shadow-sm"
          : "text-slate-600 hover:text-slate-900"
      }`}
    >
      {children}
      <span
        className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
          active ? "bg-emerald-100 text-emerald-800" : "bg-slate-300/60 text-slate-600"
        }`}
      >
        {count}
      </span>
    </button>
  );
}

function EmptyState({ title, hint }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <p className="text-base font-semibold text-slate-700">{title}</p>
      {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
    </div>
  );
}

function PatientMeta({ req }) {
  const formattedBday = formatBirthday(req.birthday);
  return (
    <p className="text-sm text-slate-500">
      Age {req.age}
      {formattedBday ? ` · Born ${formattedBday}` : ""} · Brgy. {req.barangay}
    </p>
  );
}

export default function PharmacistDashboard({ userEmail, onSignOut }) {
  const [requests, setRequests] = useState([]);
  const [dispensedRequests, setDispensedRequests] = useState([]);
  const [nameFilter, setNameFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [philhealthDrafts, setPhilhealthDrafts] = useState({});
  const [facilityDrafts, setFacilityDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [activeTab, setActiveTab] = useState("queue");
  const [authEmail, setAuthEmail] = useState(userEmail || "");
  const [signingOut, setSigningOut] = useState(false);
  const saveTimersRef = useRef({});

  useEffect(() => {
    if (userEmail) {
      setAuthEmail(userEmail);
      return;
    }
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setAuthEmail(currentUser?.email || "");
    });
    return () => unsubAuth();
  }, [userEmail]);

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

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      if (typeof onSignOut === "function") {
        await onSignOut();
      } else {
        await signOut(auth);
      }
    } catch (err) {
      console.error("Failed to sign out:", err);
      setSigningOut(false);
    }
  };

  const hasDispensedFilter = Boolean(nameFilter.trim() || dateFilter.trim());

  const waitingCount = requests.filter((r) => r.status === "waiting").length;
  const readyCount = requests.filter((r) => r.status === "ready").length;
  const seniorCount = requests.filter((r) => r.isSenior).length;
  const todayLabel = formatFullDispensedDate(null);
  const dispensedTodayCount = dispensedRequests.filter(
    (r) => formatFullDispensedDate(r.dispensedAt) === todayLabel
  ).length;

  const renderDraftInput = (req, field, label, drafts, setDrafts) => (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
      <input
        type="text"
        placeholder={`Enter ${label}`}
        value={drafts[req.id] ?? req[field] ?? ""}
        onChange={(e) => {
          const nextVal = e.target.value;
          setDrafts((prev) => ({ ...prev, [req.id]: nextVal }));
          scheduleAutoSave(req.id, field, nextVal);
        }}
        onBlur={(e) => persistField(req.id, field, e.target.value)}
        className={inputClass}
      />
    </label>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="bg-emerald-800 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">Concepcion Pharmacy</h1>
            <p className="text-sm text-emerald-100">Pharmacist Dashboard</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5 sm:gap-3">
            <span className="text-sm font-medium text-emerald-100">{todayLabel}</span>
            {authEmail && (
              <>
                <span className="hidden h-4 w-px bg-emerald-600 sm:inline-block" aria-hidden="true" />
                <span
                  className="max-w-[200px] truncate text-sm text-emerald-50 sm:max-w-xs"
                  title={authEmail}
                >
                  {authEmail}
                </span>
              </>
            )}
            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOut}
              className="rounded-lg border border-emerald-400/50 bg-emerald-900/60 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-950 disabled:opacity-50"
            >
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Waiting" value={waitingCount} accent="bg-slate-400" />
          <StatCard label="Ready for pickup" value={readyCount} accent="bg-blue-500" />
          <StatCard label="Seniors in queue" value={seniorCount} accent="bg-amber-500" />
          <StatCard label="Dispensed today" value={dispensedTodayCount} accent="bg-emerald-600" />
        </section>

        <nav className="flex gap-1 rounded-xl bg-slate-200/70 p-1 sm:inline-flex">
          <TabButton
            active={activeTab === "queue"}
            onClick={() => setActiveTab("queue")}
            count={requests.length}
          >
            Live Queue
          </TabButton>
          <TabButton
            active={activeTab === "dispensed"}
            onClick={() => setActiveTab("dispensed")}
            count={dispensedRequests.length}
          >
            Dispensed
          </TabButton>
        </nav>

        {activeTab === "queue" &&
          (requests.length === 0 ? (
            <EmptyState
              title="No pending medicine requests"
              hint="New requests will appear here automatically."
            />
          ) : (
            <section className="grid items-start gap-4 md:grid-cols-2">
              {requests.map((req) => {
                const isReady = req.status === "ready";

                return (
                  <article
                    key={req.id}
                    className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${
                      isReady ? "border-blue-300 ring-2 ring-blue-100" : "border-slate-200"
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between gap-2 border-b px-4 py-2 ${
                        req.isSenior
                          ? "border-amber-200 bg-amber-50"
                          : "border-slate-100 bg-slate-50"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-2xl font-extrabold tabular-nums text-slate-900">
                          {req.queueNumber}
                        </span>
                        {req.isSenior && (
                          <span className="rounded-md bg-amber-500 px-2 py-0.5 text-xs font-bold text-white">
                            SENIOR PRIORITY
                          </span>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                          isReady ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>

                    <div className="space-y-4 p-4">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">{req.name}</h2>
                        <PatientMeta req={req} />
                      </div>

                      <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2.5">
                        <p className="text-base font-bold text-emerald-800">💊 {req.medicine}</p>
                        <p className="mt-0.5 text-sm text-slate-600">
                          Claimant: <span className="font-semibold">{req.relationship}</span>
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {renderDraftInput(
                          req,
                          "philhealthId",
                          "PhilHealth number",
                          philhealthDrafts,
                          setPhilhealthDrafts
                        )}
                        {renderDraftInput(
                          req,
                          "facility",
                          "Facility",
                          facilityDrafts,
                          setFacilityDrafts
                        )}
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row">
                        {req.status === "waiting" && (
                          <button
                            type="button"
                            disabled={savingId === req.id}
                            onClick={() => updateStatus(req.id, "ready", req)}
                            className="flex-1 rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            Call Patient (Ready)
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingId === req.id}
                          onClick={() => updateStatus(req.id, "dispensed", req)}
                          className="flex-1 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Mark Dispensed
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          ))}

        {activeTab === "dispensed" && (
          <section className="space-y-5">
            <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center">
              <input
                type="search"
                aria-label="Search patient name"
                placeholder="Search patient name..."
                value={nameFilter}
                onChange={(e) => setNameFilter(e.target.value)}
                className={`${inputClass} sm:flex-1`}
              />
              <input
                type="text"
                aria-label="Filter by date"
                placeholder="Date (e.g. 12/6/26)"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className={`${inputClass} sm:w-52`}
              />
              {hasDispensedFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setNameFilter("");
                    setDateFilter("");
                  }}
                  className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={handleExportToExcel}
                disabled={filteredDispensedRequests.length === 0}
                className="whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
              >
                Export to Excel ({filteredDispensedRequests.length})
              </button>
            </div>

            {groupedDispensedByDate.length === 0 ? (
              <EmptyState
                title={
                  hasDispensedFilter
                    ? "No matching records"
                    : "No dispensed patients yet"
                }
                hint={hasDispensedFilter ? "Try a different name or date." : ""}
              />
            ) : (
              groupedDispensedByDate.map((group) => (
                <div key={group.dateLabel}>
                  <div className="mb-2 flex items-baseline justify-between px-1">
                    <h3 className="font-bold text-slate-800">{group.dateLabel}</h3>
                    <span className="text-xs font-semibold text-slate-500">
                      {group.items.length} {group.items.length === 1 ? "record" : "records"}
                    </span>
                  </div>

                  <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    {group.items.map((req) => {
                      const dispensedTime = formatDispensedTime(req.dispensedAt);

                      return (
                        <li
                          key={req.id}
                          className="grid gap-2 p-4 hover:bg-slate-50 md:grid-cols-[5rem_1fr_1fr_8rem] md:items-start md:gap-4"
                        >
                          <span className="text-lg font-extrabold tabular-nums text-slate-900">
                            {req.queueNumber}
                          </span>

                          <div>
                            <p className="font-bold text-slate-900">{req.name}</p>
                            <PatientMeta req={req} />
                          </div>

                          <div className="text-sm">
                            <p className="font-semibold text-emerald-700">💊 {req.medicine}</p>
                            {req.philhealthId && (
                              <p className="text-slate-500">PhilHealth: {req.philhealthId}</p>
                            )}
                            {req.facility && (
                              <p className="text-slate-500">Facility: {req.facility}</p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 md:flex-col md:items-end">
                            <p className="text-xs font-medium text-slate-500 md:text-right">
                              {formatDispensedDate(req.dispensedAt)}
                              {dispensedTime ? ` · ${dispensedTime}` : ""}
                            </p>
                            <button
                              type="button"
                              onClick={() => deleteRequest(req.id, req.queueNumber, req.name)}
                              className="rounded-md px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                            >
                              Delete
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </section>
        )}
      </main>
    </div>
  );
}