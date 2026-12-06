import * as XLSX from "xlsx";

function formatDateMMDDYY(value) {
  const options = { month: "2-digit", day: "2-digit", year: "2-digit" };
  if (!value) return new Date().toLocaleDateString("en-US", options);
  const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return new Date().toLocaleDateString("en-US", options);
  }
  return date.toLocaleDateString("en-US", options);
}

export function exportDispensedToExcel(dispensedRequests) {
  const rows = dispensedRequests.map((req) => ({
    Date: formatDateMMDDYY(req.dispensedAt),
    Name: req.name || "",
    Age: req.age ?? "",
    Bday: req.bday || req.birthday || req.birthDate || "",
    Brgy: req.barangay || "",
    Receiver: req.receiverName || (req.relationship === "Self" ? req.name : ""),
    Relationship: req.relationship || "",
    Facility: (req.facility ?? req.facilityName ?? "").trim(),
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Dispensed Patients");
  XLSX.writeFile(workbook, "Concepcion_Dispensed_Patients.xlsx");
}