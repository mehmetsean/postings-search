import { collection, deleteDoc, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";
import { entitlementPath, postingsPath, readEntitlement, readSavedPosting, readSavedSearch, searchesPath, slotIds, type SavedPosting, type SavedSearch } from "./model";

export function watchPostings(db: Firestore, uid: string, onChange: (list: SavedPosting[]) => void, onError: () => void): () => void {
  const q = query(collection(db, postingsPath(uid)), orderBy("savedAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => readSavedPosting(d.data()));
      onChange(list.filter((item) => item !== null));
    },
    onError,
  );
}

export function watchSearches(db: Firestore, uid: string, onChange: (list: SavedSearch[]) => void, onError: () => void): () => void {
  const q = query(collection(db, searchesPath(uid)), orderBy("savedAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => readSavedSearch(d.id, d.data()));
      onChange(list.filter((item) => item !== null));
    },
    onError,
  );
}

export function watchEntitlement(db: Firestore, uid: string, onChange: (active: boolean) => void, onError: () => void): () => void {
  return onSnapshot(doc(db, entitlementPath(uid)), (snap) => onChange(readEntitlement(snap.data())), onError);
}

export async function putPosting(db: Firestore, uid: string, item: SavedPosting): Promise<void> {
  await setDoc(doc(db, postingsPath(uid), item.postingId), { ...item, savedAt: serverTimestamp() });
}

export async function removePosting(db: Firestore, uid: string, postingId: string): Promise<void> {
  await deleteDoc(doc(db, postingsPath(uid), postingId));
}

export async function putSearch(db: Firestore, uid: string, item: { name: string; query: string }): Promise<string | null> {
  return runTransaction(db, async (tx) => {
    let free: string | null = null;
    for (const id of slotIds) {
      const ref = doc(db, searchesPath(uid), id);
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        free = free ?? id;
      } else if (snap.data()?.name === item.name && snap.data()?.query === item.query) {
        return id;
      }
    }
    if (free === null) return null;
    tx.set(doc(db, searchesPath(uid), free), { name: item.name, query: item.query, savedAt: serverTimestamp() });
    return free;
  });
}

export async function removeSearch(db: Firestore, uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, searchesPath(uid), id));
}
