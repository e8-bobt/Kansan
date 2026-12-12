// Kansan CORS proxy (Cloudflare Workers, gói miễn phí là đủ). Chỉ cho phép đúng các domain ngân hàng.
// Dùng: deploy rồi nhập https://<ten>.workers.dev/?url= vào Cài đặt → CORS Proxy.
// Thêm domain ngân hàng mới vào đây (chỉ tên miền, không có https://).
const ALLOW = ['www.vpbank.com.vn', 'tpb.vn', 'www.tpb.vn', 'shinhan.com.vn', 'www.shinhan.com.vn'];

export default {
  async fetch(req) {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET', 'Vary': 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const target = new URL(req.url).searchParams.get('url');
    let u;
    try { u = new URL(target); } catch { return new Response('bad url', { status: 400, headers: cors }); }
    if (u.protocol !== 'https:' || !ALLOW.includes(u.hostname)) return new Response('host not allowed', { status: 403, headers: cors });
    const r = await fetch(u.href, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Kansan)', 'Accept': 'application/json,text/html,*/*' },
      cf: { cacheTtl: 120, cacheEverything: true }
    });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': r.headers.get('Content-Type') || 'text/plain', 'Cache-Control': 'public, max-age=120' } });
  }
};
