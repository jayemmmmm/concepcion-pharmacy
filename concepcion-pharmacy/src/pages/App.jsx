import { BrowserRouter, Routes, Route } from "react-router-dom";
import PatientPortal from "./pages/PatientPortal";
import PharmacistDashboard from "./pages/PharmacistDashboard";
import QrPoster from "./pages/QrPoster";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PatientPortal />} />
        <Route path="/pharmacist" element={<PharmacistDashboard />} />
        <Route path="/qr" element={<QrPoster />} />
      </Routes>
    </BrowserRouter>
  );
}