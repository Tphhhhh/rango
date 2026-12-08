// Install counter (sent by rango on its first run, src/client/count.ts): adds 1 to the
// count of the day for that version. Nothing about the caller is read or kept.
// Table, created once:
//   CREATE TABLE installs (day TEXT NOT NULL, version TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, version));
// Read it:
//   npx --yes wrangler d1 execute rango-installs --remote --command "SELECT day, version, n FROM installs ORDER BY day"
export async function onRequestPost({ request, env }) {
  let version = 'other';
  try {
    const { v } = await request.json();
    if (typeof v === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v)) version = v;
  } catch { /* not JSON: counted as other */ }
  await env.DB.prepare('INSERT INTO installs (day, version, n) VALUES (?1, ?2, 1) ON CONFLICT (day, version) DO UPDATE SET n = n + 1')
    .bind(new Date().toISOString().slice(0, 10), version).run();
  return new Response(null, { status: 204 });
}
