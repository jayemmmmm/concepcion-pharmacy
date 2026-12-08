import { BrowserRouter, Routes, Route } from "react-router-dom";
import PatientPortal from "./pages/PatientPortal";
import PharmacistDashboard from "./pages/PharmacistDashboard";
import QrPoster from "./pages/QrPoster";
import RequirePharmacist from "./pages/RequirePharmacist";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PatientPortal />} />
        <Route
          path="/pharmacist"
          element={
            <RequirePharmacist>
              <PharmacistDashboard />
            </RequirePharmacist>
          }
        />
        <Route path="/qr" element={<QrPoster />} />
      </Routes>
    </BrowserRouter>
  );
}