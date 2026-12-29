window.ArcanaStorage = (() => {
  const CHUNK_SIZE = 3500;
  const META_KEY = 'lt_meta';
  const LOCAL_KEY = 'lt_local_backup';

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  async function load() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      try {
        const metaRes = await chrome.storage.sync.get(META_KEY);
        const meta = metaRes[META_KEY];
        if (meta && meta.count > 0) {
          const keys = Array.from({ length: meta.count }, (_, i) => `lt_${i}`);
          const chunks = await chrome.storage.sync.get(keys);
          const raw = keys.map(k => chunks[k] || '').join('');
          if (raw) {
            return { data: JSON.parse(raw), mode: 'sync' };
          }
        }
        const localRes = await chrome.storage.local.get(LOCAL_KEY);
        if (localRes[LOCAL_KEY]) {
          return { data: localRes[LOCAL_KEY], mode: 'sync' };
        }
      } catch (e) {
        console.warn('Sync load error:', e);
      }
    }
    return { data: structuredClone(window.DEFAULT_ARCANATAB_DATA), mode: 'local' };
  }

  async function save(state) {
    const json = JSON.stringify(state);
    if (typeof chrome !== 'undefined' && chrome.storage) {
      try {
        await chrome.storage.local.set({ [LOCAL_KEY]: state });
      } catch (e) {
        console.warn('Local save error:', e);
      }
      if (chrome.storage.sync) {
        try {
          const chunks = [];
          for (let i = 0; i < json.length; i += CHUNK_SIZE) {
            chunks.push(json.slice(i, i + CHUNK_SIZE));
          }
          const payload = {
            [META_KEY]: { count: chunks.length, updatedAt: Date.now() }
          };
          chunks.forEach((c, idx) => {
            payload[`lt_${idx}`] = c;
          });
          await chrome.storage.sync.set(payload);
          return 'sync';
        } catch (e) {
          console.warn('Sync save error:', e);
          return 'local';
        }
      }
    }
    return 'local';
  }

  return { META_KEY, uid, load, save };
})();
