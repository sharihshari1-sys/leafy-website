import { put } from '@vercel/blob';
import { authorised } from '../lib/auth.js';

export async function POST(request) {
  if (!(await authorised(request))) return Response.json({ error: 'password' }, { status: 401 });
  const body = Buffer.from(await request.arrayBuffer());
  const isJpeg = body[0] === 0xff && body[1] === 0xd8;
  if (!isJpeg || body.length > 4_000_000) return Response.json({ error: 'file' }, { status: 400 });
  const blob = await put('images/photo.jpg', body, { access: 'public', addRandomSuffix: true, contentType: 'image/jpeg' });
  return Response.json({ url: blob.url });
}
