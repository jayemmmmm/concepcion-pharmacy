import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAnalytics } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyBEow6kXK33C4Cvop9RsiIyUETt6rV09tI",
  authDomain: "concepcion-lgu-pharmacy.firebaseapp.com",
  projectId: "concepcion-lgu-pharmacy",
  storageBucket: "concepcion-lgu-pharmacy.firebasestorage.app",
  messagingSenderId: "556596636911",
  appId: "1:556596636911:web:dd39df00b4fb7e0df37f1a",
  measurementId: "G-72XBE0ZQ50"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const analytics = getAnalytics(app);