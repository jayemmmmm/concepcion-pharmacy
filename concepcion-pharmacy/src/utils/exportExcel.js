import * as XLSX from "xlsx";

function resolveDateValue(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") {
    const d = value.toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateMMDDYY(value) {
  const date = resolveDateValue(value);
  if (!date) return "";
  return date.toLocaleDateString("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "2-digit",
  });
}

function formatBirthdayValue(birthday) {
  if (!birthday) return "";
  if (typeof birthday.toDate === "function") {
    const d = birthday.toDate();
    return Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleDateString("en-US", {
          month: "2-digit",
          day: "2-digit",
          year: "numeric",
        });
  }
  return String(birthday);
}

export function exportDispensedToExcel(dispensedRequests = [], meta = {}) {
  const list = Array.isArray(dispensedRequests) ? dispensedRequests : [];

  const rows = list.map((req) => ({
    Date: formatDateMMDDYY(req.dispensedAt),
    Name: req.name || "",
    Age: req.age ?? "",
    Birthday: formatBirthdayValue(req.birthday || req.bday || req.birthDate),
    Brgy: req.barangay || "",
    Receiver:
      req.receiverName || (req.relationship === "Self" ? req.name : ""),
    Relationship: req.relationship || "",
    Facility: (req.facility ?? req.facilityName ?? "").trim(),
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Dispensed Patients");

  const safeDatePart = (meta?.dateFilter || "").trim().replace(/[\\/]+/g, "-");
  const filename = safeDatePart
    ? `Concepcion_Dispensed_Patients_${safeDatePart}.xlsx`
    : "Concepcion_Dispensed_Patients.xlsx";

  XLSX.writeFile(workbook, filename);
}