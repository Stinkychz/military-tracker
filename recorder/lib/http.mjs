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
