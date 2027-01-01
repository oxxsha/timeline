// Penyimpanan data perjalanan di browser (IndexedDB).
function db(mode, run) {
  return new Promise((ok, gagal) => {
    const r = indexedDB.open('timeline', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => gagal(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', mode), q = run(tx.objectStore('kv'));
      tx.oncomplete = () => { r.result.close(); ok(q.result); };
      tx.onerror = () => gagal(tx.error);
    };
  });
}
export const saveTrip = (ds) => db('readwrite', (s) => s.put(ds, 'ds')).catch((e) => console.warn('[simpan]', e));
export const readTrip = () => db('readonly', (s) => s.get('ds')).catch(() => null);
export const clearTrip = () => db('readwrite', (s) => s.delete('ds'));
