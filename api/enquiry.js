import { put, list, del } from '@vercel/blob';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { authorised } from '../lib/auth.js';

// The Blob store is public, so every enquiry is encrypted before it is stored.
// The key comes from ADMIN_PASSWORD: changing the password makes older enquiries unreadable.
const key = () => createHash('sha256').update('enquiry:' + (process.env.ADMIN_PASSWORD || '').trim()).digest();
function seal(text) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
function open(b64) {
  const b = Buffer.from(b64, 'base64'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
const all = async () => (await list({ prefix: 'enquiries/', limit: 1000 })).blobs;

export async function POST(request) {
  if ((process.env.ADMIN_PASSWORD || '').trim().length < 8) return Response.json({ error: 'setup' }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 8000) return Response.json({ error: 'size' }, { status: 413 });
  let d; try { d = JSON.parse(raw); } catch { return Response.json({ error: 'data' }, { status: 400 }); }
  const summary = String(d?.summary || '').slice(0, 3000);
  if (String(d?.phone || '').replace(/\D/g, '').length < 8 || !summary) return Response.json({ error: 'data' }, { status: 400 });
  if ((await all()).length >= 500) return Response.json({ error: 'full' }, { status: 429 });
  await put(`enquiries/${Date.now()}.txt`, seal(summary), { access: 'public', addRandomSuffix: true, contentType: 'text/plain' });
  return Response.json({ ok: true });
}

export async function GET(request) {
  if (!(await authorised(request))) return Response.json({ error: 'password' }, { status: 401 });
  const newest = (await all()).sort((a, b) => b.pathname.localeCompare(a.pathname)).slice(0, 100);
  const items = await Promise.all(newest.map(async (b) => {
    try { return { url: b.url, time: parseInt(b.pathname.split('/')[1], 10), text: open(await (await fetch(b.url)).text()) }; }
    catch { return { url: b.url, time: parseInt(b.pathname.split('/')[1], 10), text: '(Saved with an older password; cannot be read.)' }; }
  }));
  return Response.json({ items }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(request) {
  if (!(await authorised(request))) return Response.json({ error: 'password' }, { status: 401 });
  const { url } = await request.json();
  if (!(await all()).some((b) => b.url === url)) return Response.json({ error: 'data' }, { status: 400 });
  await del(url);
  return Response.json({ ok: true });
}
