import { createHash, timingSafeEqual } from 'node:crypto';
const h = (s) => createHash('sha256').update(s).digest();
export async function authorised(request) {
  const real = (process.env.ADMIN_PASSWORD || '').trim();
  const given = decodeURIComponent(request.headers.get('x-admin-password') || '').trim();
  const ok = real.length >= 8 && timingSafeEqual(h(given), h(real));
  if (!ok) await new Promise((r) => setTimeout(r, 1000)); // slows password guessing
  return ok;
}
