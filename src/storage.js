import { initializeApp } from 'firebase/app';
import { getDatabase, ref, set, onValue, off } from 'firebase/database';
import { firebaseConfig } from './firebaseConfig.js';

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

const DATA_PATH = 'attendance-records';
const ARCHIVE_PATH = 'attendance-archive';

// ---------- One-off reads/writes ----------
export async function loadRecords() {
  return new Promise((resolve) => {
    const r = ref(db, DATA_PATH);
    onValue(r, (snap) => {
      const val = snap.val();
      resolve(val && typeof val === 'object' ? val : {});
    }, { onlyOnce: true }, () => resolve({}));
  });
}

export async function saveRecords(records) {
  try {
    await set(ref(db, DATA_PATH), records);
    return true;
  } catch (err) {
    console.error('save failed', err);
    return false;
  }
}

export async function loadArchive() {
  return new Promise((resolve) => {
    const r = ref(db, ARCHIVE_PATH);
    onValue(r, (snap) => {
      const val = snap.val();
      resolve(Array.isArray(val) ? val : (val ? Object.values(val) : []));
    }, { onlyOnce: true }, () => resolve([]));
  });
}

export async function saveArchive(archive) {
  try {
    await set(ref(db, ARCHIVE_PATH), archive);
    return true;
  } catch (err) {
    console.error('archive save failed', err);
    return false;
  }
}

// ---------- Live subscriptions (true real-time, no polling) ----------
export function subscribeRecords(callback) {
  const r = ref(db, DATA_PATH);
  const handler = (snap) => {
    const val = snap.val();
    callback(val && typeof val === 'object' ? val : {});
  };
  onValue(r, handler);
  return () => off(r, 'value', handler);
}

export function subscribeArchive(callback) {
  const r = ref(db, ARCHIVE_PATH);
  const handler = (snap) => {
    const val = snap.val();
    callback(Array.isArray(val) ? val : (val ? Object.values(val) : []));
  };
  onValue(r, handler);
  return () => off(r, 'value', handler);
}
