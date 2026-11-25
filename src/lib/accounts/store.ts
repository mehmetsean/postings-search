import { collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";
import { postingsPath, readSavedPosting, readSavedSearch, searchesPath, type SavedPosting, type SavedSearch } from "./model";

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

export async function putPosting(db: Firestore, uid: string, item: SavedPosting): Promise<void> {
  await setDoc(doc(db, postingsPath(uid), item.postingId), { ...item, savedAt: serverTimestamp() });
}

export async function removePosting(db: Firestore, uid: string, postingId: string): Promise<void> {
  await deleteDoc(doc(db, postingsPath(uid), postingId));
}

export async function putSearch(db: Firestore, uid: string, item: SavedSearch): Promise<void> {
  await setDoc(doc(db, searchesPath(uid), item.id), { name: item.name, query: item.query, savedAt: serverTimestamp() });
}

export async function removeSearch(db: Firestore, uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, searchesPath(uid), id));
}
