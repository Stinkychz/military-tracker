export const UA = 'open-source-military-tracker';
export async function getJson(url, headers = {}) {
  let err;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      err = new Error(`HTTP ${r.status}`);
      if (r.status === 429 || r.status === 403) break; // retrying would only use more quota
    } catch (e) { err = e; }
    await new Promise((s) => setTimeout(s, 2000));
  }
  throw err;
}

/** fetch that tries again after a dropped connection or a server error. Those are common from shared machines and usually pass in seconds. */
export async function steadyFetch(url, init = {}, { timeout = 20000, waits = [2000, 6000], fetchImpl = fetch } = {}) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeout) });
      if (r.status < 500 || i >= waits.length) return r;
    } catch (e) { if (i >= waits.length) throw e; }
    await new Promise((ok) => setTimeout(ok, waits[i]));
  }
}
