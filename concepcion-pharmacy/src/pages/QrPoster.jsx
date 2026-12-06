import { QRCodeSVG } from "qrcode.react";

const PERMANENT_PORTAL_URL =
  import.meta.env.VITE_PUBLIC_URL || "[https://concepcion-pharmacy.vercel.app](https://concepcion-pharmacy.vercel.app)";

export default function QrPoster() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white p-8 text-center print:p-2">
      <div className="border-4 border-emerald-700 rounded-3xl p-10 max-w-md w-full space-y-6 print:border-2 print:shadow-none">
        <h1 className="text-3xl font-extrabold text-emerald-800">
          CONCEPCION LGU PHARMACY
        </h1>
        <p className="text-lg font-medium text-slate-700">
          Scan QR Code with your phone camera to request medicine
        </p>

        <div className="flex justify-center p-4 bg-white">
          <QRCodeSVG value={PERMANENT_PORTAL_URL} size={240} level="H" />
        </div>

        <p className="text-sm text-slate-500">
          No smartphone? Ask our triage staff at the window for assistance.
        </p>
        <p className="text-xs font-mono text-slate-400 break-all">
          {PERMANENT_PORTAL_URL}
        </p>
      </div>
    </div>
  );
}