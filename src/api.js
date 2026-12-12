// Calls to dRisk's own serverless functions (same site: the security policy blocks any other server).

/** POST JSON; returns the answer, or { error: code, ... } for any failure. */
export async function postJson(path, body) {
  let res;
  try {
    res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return { error: "network" };
  }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) return { error: data?.error || `http_${res.status}`, ...(data || {}) };
  return data ?? { error: "bad_answer" };
}
