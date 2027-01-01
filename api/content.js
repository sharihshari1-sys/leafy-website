import { put, list, del } from '@vercel/blob';
import { authorised } from '../lib/auth.js';

const versions = async () => (await list({ prefix: 'content/' })).blobs.sort((a, b) => a.pathname.localeCompare(b.pathname));
const imagesOf = (d) => d ? [...d.projects.flatMap((p) => p.imgs), ...d.hero, ...d.before, ...d.after, ...d.services.flat(), ...d.about] : [];
const load = async (v) => (v ? (await fetch(v.url)).json() : null);

const text = (v, max) => String(v ?? '').replace(/[<>]/g, '').slice(0, max);
const urls = (v) => (Array.isArray(v) ? v : []).filter((u) => typeof u === 'string' && /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/images\/[\w.-]+$/i.test(u)).slice(0, 30);
const count = (v, max) => Math.min(max, Math.max(0, Math.floor(+v || 0)));
function clean(d) {
  return {
    projects: (d.projects || []).slice(0, 100).map((p) => ({
      name: text(p.name, 80), cat: p.cat === 'Commercial' ? 'Commercial' : 'Residential', loc: text(p.loc, 60),
      area: +p.area || 0, year: text(p.year, 4), blurb: text(p.blurb, 400), kind: 'living',
      pts: (p.pts || []).slice(0, 8).map((x) => text(x, 120)), imgs: urls(p.imgs),
    })),
    hero: urls(d.hero), heroReal: !!d.heroReal, before: urls(d.before), after: urls(d.after),
    services: [0, 1, 2, 3].map((i) => urls(d.services?.[i])), about: urls(d.about),
    years: count(d.years, 100), clients: count(d.clients, 100000),
    reviews: (d.reviews || []).slice(0, 12).map((r) => ({ name: text(r.name, 60), place: text(r.place, 60), text: text(r.text, 400).trim() })).filter((r) => r.name.trim() && r.text),
  };
}

// Details for two projects that were saved without any. Matched by their first photo, and applied only
// while the name is still "New project", so anything typed in the admin page always wins.
const FILL = {
  'photo-5tG0UPaOWNph': { name: 'Open Courtyard Dining & Kitchen', blurb: 'A dining and kitchen space planned together and opening to an outdoor area, making cooking, family meals and time outside feel connected.', pts: ['Dining and kitchen planned as one space.', 'Direct connection to an open outdoor area.', 'A layout suited to family meals and gatherings.'] },
  'photo-rvegx49VjSEo': { name: 'The Quiet Retreat Bedroom', blurb: 'A bedroom designed as a calm, comfortable and personal space for rest at the end of the day.', pts: ['A restful bedroom atmosphere.', 'Planned around comfort and everyday use.', 'A calm, uncluttered design.'] },
};
function filled(d) {
  for (const p of d?.projects || []) {
    if (p.name !== 'New project') continue;
    const id = Object.keys(FILL).find((k) => p.imgs?.[0]?.includes(k));
    if (id) Object.assign(p, FILL[id]);
  }
  return d;
}

export async function GET(request) {
  const admin = request.headers.has('x-admin-password');
  if (admin && !(await authorised(request))) return Response.json({ error: 'password' }, { status: 401 });
  const data = filled(await load((await versions()).at(-1)));
  return Response.json({ data }, { headers: { 'Cache-Control': admin ? 'no-store' : 'public, max-age=0, s-maxage=60' } });
}

export async function POST(request) {
  if (!(await authorised(request))) return Response.json({ error: 'password' }, { status: 401 });
  const data = clean(await request.json());
  const old = await versions();
  const previous = await load(old.at(-1));
  await put(`content/${Date.now()}.json`, JSON.stringify(data), { access: 'public', contentType: 'application/json' });
  // clean up: older versions, and photos that were removed in this save
  const keep = new Set(imagesOf(data));
  const gone = [...old.map((v) => v.url), ...imagesOf(previous).filter((u) => !keep.has(u))];
  if (gone.length) await del(gone);
  return Response.json({ ok: true });
}
