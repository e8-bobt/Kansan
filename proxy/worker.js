// Kansan CORS proxy (Cloudflare Workers, gói miễn phí là đủ). Chỉ cho phép đúng các domain ngân hàng.
// Dùng: deploy rồi nhập https://<địa-chỉ-worker>/?url= vào Cài đặt → CORS Proxy.
// Thêm domain ngân hàng mới vào ALLOW (chỉ tên miền, không có https://).
const ALLOW = ['www.vpbank.com.vn', 'tpb.vn', 'www.tpb.vn', 'shinhan.com.vn', 'www.shinhan.com.vn'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin'
};
const text = (body, status) => new Response(body, { status, headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' } });

export default {
  async fetch(req) {
    if (req.method === 'OPTIONS') {
      const h = { ...CORS };
      const asked = req.headers.get('Access-Control-Request-Headers');
      if (asked) h['Access-Control-Allow-Headers'] = asked;
      return new Response(null, { status: 204, headers: h });
    }
    const reqUrl = new URL(req.url);
    if (reqUrl.searchParams.has('ping')) return text('kansan-proxy ok', 200);

    let u;
    try { u = new URL(reqUrl.searchParams.get('url')); } catch { return text('bad url', 400); }
    if (u.protocol !== 'https:' || !ALLOW.includes(u.hostname)) return text('host not allowed', 403);

    try {
      const r = await fetch(u.href, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Kansan)', 'Accept': 'application/json,text/html,*/*' },
        cf: { cacheTtl: 120, cacheEverything: true }
      });
      return new Response(r.body, { status: r.status, headers: { ...CORS, 'Content-Type': r.headers.get('Content-Type') || 'text/plain', 'Cache-Control': 'public, max-age=120' } });
    } catch (e) {
      return text('upstream error: ' + (e && e.message ? e.message : e), 502); // vẫn có header CORS để app đọc được lỗi
    }
  }
};
