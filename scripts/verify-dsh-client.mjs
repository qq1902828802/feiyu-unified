// Development-only live check: reads the running DSH's plugin bundle manifest.
// Runtime code in this package does not import the old SurfCore tree.
import { discoverDshBaseUrl, discoverDshSessionCookie } from './lib/dsh-dev.mjs';

const base = await discoverDshBaseUrl();
const cookie = discoverDshSessionCookie(base);
const html = await (await fetch(`${base}/`, { headers: { cookie } })).text();
const urls = [...html.matchAll(/plugins\/[^\s"'<>]+/g)].map((m) => m[0].replaceAll('&amp;', '&'));
const match = urls.find((x) => x.includes('@local/surfcore-unified/client.js'));
console.log('DSH', base, 'new module URL found', Boolean(match));
if (match) {
  const res = await fetch(`${base}/${match}`, { headers: { cookie } });
  const text = await res.text();
  console.log('status', res.status, 'bytes', text.length, 'has tabs', text.includes('SurfCore 一体版') && text.includes('日记') && text.includes('梗百科'));
}
const api = await (await fetch(`${base}/dsh-surfcore-unified/api/overview`, { headers: { cookie } })).json();
console.log('api ok', api.ok, 'modules', api.modules?.length, 'qq', api.modules?.find((m) => m.id === 'qq')?.state);
