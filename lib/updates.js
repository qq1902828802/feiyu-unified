export async function checkUpdates(core) {
  const cfg = core.config?.advanced?.updates ?? {};
  const out = { ok: true, enabled: cfg.enabled !== false, checkedAt: Date.now(), components: [] };
  if (cfg.enabled === false) return { ...out, disabled: true };
  const items = [
    ['pet', cfg.pet?.versionUrl],
    ['voice-local', cfg.voice?.localVersionUrl],
    ['voice-cloud', cfg.voice?.cloudVersionUrl],
  ];
  for (const [name, url] of items) {
    if (!url || !/^https?:\/\//i.test(String(url))) { out.components.push({ name, configured: false }); continue; }
    try {
      const res = await fetch(String(url), { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      out.components.push({ name, configured: true, ok: true, version: data?.version ?? data?.tag ?? data?.name ?? null, url: String(url) });
    } catch (error) {
      out.components.push({ name, configured: true, ok: false, error: String(error?.message ?? error), url: String(url) });
    }
  }
  return out;
}
