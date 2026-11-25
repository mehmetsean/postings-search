import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { config } from "./config";
import { projectId } from "./model";

type Services = { auth: Auth; db: Firestore };

let services: Services | null = null;

export function getServices(): Services {
  if (services !== null) return services;
  if (config === null) throw new Error("Accounts are off");
  const app = getApps().length > 0 ? getApp() : initializeApp({ projectId, apiKey: "demo-key" });
  const auth = getAuth(app);
  const db = getFirestore(app);
  connectAuthEmulator(auth, `http://${config.host}:${config.authPort}`, { disableWarnings: true });
  connectFirestoreEmulator(db, config.host, config.firestorePort);
  services = { auth, db };
  return services;
}
