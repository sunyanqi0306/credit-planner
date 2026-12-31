// 只有這個檔案接觸 Firebase
import { initializeApp } from './fb/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from './fb/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, getDocsFromServer, onSnapshot, setDoc, deleteDoc, writeBatch, waitForPendingWrites, terminate, clearIndexedDbPersistence } from './fb/firebase-firestore.js';
export function init(config) {
  const app = initializeApp(config), auth = getAuth(app), db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  auth.languageCode = 'zh-TW'; const col = uid => collection(db, 'users', uid, 'docs'), plain = d => JSON.parse(JSON.stringify(d)), map = s => new Map(s.docs.map(d => [d.id, d.data()]));
  return {
    onUser: f => onAuthStateChanged(auth, u => f(u && { uid: u.uid, email: u.email })),
    login: () => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return signInWithPopup(auth, p).then(r => ({ uid: r.user.uid, email: r.user.email })); },
    load: async uid => map(await getDocsFromServer(col(uid))),
    // 讓雲端變成和 docs 一樣
    replace: async (uid, docs, old) => { const ops = [...[...old.keys()].filter(k => !docs.has(k)).map(k => b => b.delete(doc(col(uid), k))), ...[...docs].map(([k, d]) => b => b.set(doc(col(uid), k), plain(d)))]; for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(db); ops.slice(i, i + 400).forEach(o => o(b)); await b.commit(); } },
    listen: (uid, ok, bad) => onSnapshot(col(uid), { includeMetadataChanges: true }, s => ok({ docs: map(s), changed: s.docChanges().length > 0, cached: s.metadata.fromCache, pending: s.metadata.hasPendingWrites }), bad),
    set: (uid, id, d) => setDoc(doc(col(uid), id), plain(d)), del: (uid, id) => deleteDoc(doc(col(uid), id)),
    flush: () => waitForPendingWrites(db),
    logout: async () => { await signOut(auth); await terminate(db); await clearIndexedDbPersistence(db).catch(() => {}); },
  };
}
