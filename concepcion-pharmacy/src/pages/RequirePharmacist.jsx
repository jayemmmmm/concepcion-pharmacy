import { useEffect, useState } from "react";
import { db } from "../firebase";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";

const auth = getAuth(db.app);

// Emails allowed to become pharmacists automatically on first sign in.
// The Firestore rules must list the same emails, because the rules are what enforce this.
const ADMIN_EMAILS = ["jayemdizon93@gmail.com"];

const fieldClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30";

// Put <AccountBadge /> in your dashboard header, next to the date.
export function AccountBadge() {
  return (
    <div className="flex items-center gap-3 text-sm text-emerald-100">
      <span className="max-w-[10rem] truncate sm:max-w-[16rem]">
        {auth.currentUser?.email}
      </span>
      <button
        type="button"
        onClick={() => signOut(auth)}
        className="shrink-0 rounded-lg border border-emerald-300 px-3 py-1 font-semibold text-white hover:bg-emerald-800"
      >
        Sign out
      </button>
    </div>
  );
}

export default function RequirePharmacist({ children }) {
  const [status, setStatus] = useState("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setStatus("signedOut");
        return;
      }
      setStatus("checking");
      console.log("v2 check:", user.email, user.uid);
      try {
        const ref = doc(db, "pharmacists", user.uid);
        let snap = await getDoc(ref);
        if (
          !snap.exists() &&
          ADMIN_EMAILS.includes((user.email || "").toLowerCase())
        ) {
          await setDoc(ref, {
            email: user.email,
            createdAt: serverTimestamp(),
          });
          snap = await getDoc(ref);
        }
        if (snap.exists()) {
          setError("");
          setStatus("allowed");
          return;
        }
        setError("This account is not authorized for the pharmacy dashboard.");
      } catch (err) {
        console.error(err);
        setError("Could not verify your account. Check your connection and try again.");
      }
      await signOut(auth);
    });
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword("");
    } catch (err) {
      console.error(err);
      if (err.code === "auth/too-many-requests") {
        setError("Too many attempts. Please wait a few minutes.");
      } else if (err.code === "auth/network-request-failed") {
        setError("No internet connection.");
      } else {
        setError("Sign in failed. Check your email and password.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (status === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-500">
        Checking access...
      </div>
    );
  }

  if (status === "allowed") {
    return (
      <>{children}</>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <form
        onSubmit={handleLogin}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="text-center">
          <h1 className="text-xl font-bold text-emerald-800">Concepcion Pharmacy</h1>
          <p className="text-sm text-slate-500">Pharmacist sign in</p>
        </div>

        <label className="block text-sm font-semibold text-slate-700">
          Email
          <input
            required
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={fieldClass}
          />
        </label>

        <label className="block text-sm font-semibold text-slate-700">
          Password
          <input
            required
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={fieldClass}
          />
        </label>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-emerald-600 py-3 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {submitting ? "Signing in..." : "Sign In"}
        </button>
      </form>
    </div>
  );
}