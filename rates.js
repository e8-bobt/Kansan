/**
 * Kansan Rate Engine (PWA Edition)
 * Ported & enhanced from Kansan 2.1.0 extension background.js
 */
const MARKET_URL = 'https://open.er-api.com/v6/latest/USD';

const BANKS = {
  vpbank: {
    name: 'VPBank',
    page: 'https://www.vpbank.com.vn/ty-gia',
    api: 'https://www.vpbank.com.vn/uiux-api/api/exchange-rate'
  },
  tpbank: {
    name: 'TPBank',
    page: 'https://tpb.vn/cong-cu-tinh-toan/ty-gia-ngoai-te'
  },
  shinhan: {
    name: 'Shinhan Bank',
    page: 'https://shinhan.com.vn/vi/ty-gia'
  }
};

const CURRENCY_META = {
  USD: { name: 'Đô la Mỹ', symbol: '$' },
  VND: { name: 'Việt Nam Đồng', symbol: '₫' },
  EUR: { name: 'Euro', symbol: '€' },
  JPY: { name: 'Yên Nhật', symbol: '¥' },
  GBP: { name: 'Bảng Anh', symbol: '£' },
  CNY: { name: 'Nhân dân tệ', symbol: '¥' },
  KRW: { name: 'Won Hàn Quốc', symbol: '₩' },
  THB: { name: 'Baht Thái', symbol: '฿' },
  SGD: { name: 'Đô la Singapore', symbol: 'S$' },
  AUD: { name: 'Đô la Úc', symbol: 'A$' },
  CAD: { name: 'Đô la Canada', symbol: 'C$' },
  CHF: { name: 'Franc Thụy Sĩ', symbol: 'CHF' },
  HKD: { name: 'Đô la Hồng Kông', symbol: 'HK$' },
  TWD: { name: 'Đô la Đài Loan', symbol: 'NT$' },
  MYR: { name: 'Ringgit Malaysia', symbol: 'RM' },
  IDR: { name: 'Rupiah Indonesia', symbol: 'Rp' },
  INR: { name: 'Rupee Ấn Độ', symbol: '₹' },
  PHP: { name: 'Peso Philippines', symbol: '₱' },
  NZD: { name: 'Đô la New Zealand', symbol: 'NZ$' },
  RUB: { name: 'Rúp Nga', symbol: '₽' }
};

const CODES = new Set([
  'USD','EUR','JPY','GBP','CNY','KRW','THB','SGD','AUD','CAD','CHF','HKD',
  'NZD','INR','IDR','MYR','PHP','TWD','SEK','NOK','DKK','PLN','CZK','HUF',
  'TRY','RUB','AED','SAR','QAR','VND','BRL','MXN','ZAR','ILS','UAH','NGN'
]);

// Offline fallback (ƯỚC TÍNH, không phải niêm yết). Mốc: niêm yết Vietcombank 16/11/2026 (USD bán 25.910,
// EUR bán 29.170, GBP bán 34.570); các tiền còn lại nhân theo tỉ lệ. Chỉ dùng khi không có mạng và chưa có bộ nhớ đệm.
const FALLBACK_AS_OF = '11/2026';
const FALLBACK_VND_RATES = {
  USD: { buy: 25640, sell: 25930 },
  EUR: { buy: 28350, sell: 29170 },
  JPY: { buy: 163,   sell: 172 },
  GBP: { buy: 33400, sell: 34570 },
  CNY: { buy: 3540,  sell: 3670 },
  KRW: { buy: 17.9,  sell: 19.4 },
  THB: { buy: 745,   sell: 785 },
  SGD: { buy: 19900, sell: 20750 },
  AUD: { buy: 16670, sell: 17215 },
  CAD: { buy: 18280, sell: 18860 },
  CHF: { buy: 29030, sell: 29910 },
  HKD: { buy: 3308,  sell: 3420 },
  TWD: { buy: 789,   sell: 824 },
  MYR: { buy: 5755,  sell: 5980 },
  NZD: { buy: 15105, sell: 15650 }
};

const TTL = 5 * 60 * 1000;

function textOf(s) {
  return s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function numeric(s) {
  const m = String(s).match(/\d[\d.,\s]*/);
  if (!m) return 0;
  let x = m[0].trim().replace(/\s/g, '');
  if (x.includes('.') && x.includes(',')) {
    x = x.lastIndexOf(',') > x.lastIndexOf('.')
      ? x.replace(/\./g, '').replace(',', '.')
      : x.replace(/,/g, '');
  } else if ((x.match(/[.,]/g) || []).length > 1) {
    x = x.replace(/[.,]/g, '');
  } else if (/[.,]\d{3}$/.test(x)) {
    x = x.replace(/[.,]/g, '');
  } else {
    x = x.replace(',', '.');
  }
  return Number(x) || 0;
}

function sane(buy, sell) {
  return buy > 0 && sell > 0 && buy <= sell * 1.02 && sell <= buy * 1.5;
}

function parseHtml(html) {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((m) => [...m[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => textOf(c[1])))
    .filter((r) => r.length >= 3);

  const headers = rows.find((r) => r.some((x) => /mua|buy/i.test(x)) && r.some((x) => /bán|ban|sell/i.test(x))) || [];
  const bi = headers.findIndex((x) => /mua.*(chuyển khoản|ck|transfer)|buy.*(transfer|tt)/i.test(x));
  const si = headers.findIndex((x) => /bán|ban|sell/i.test(x) && /chuyển khoản|ck|transfer/i.test(x));
  const bc = headers.findIndex((x) => /mua.*(tiền mặt|cash)|buy.*cash/i.test(x));
  const sc = headers.findIndex((x) => /bán|ban|sell/i.test(x) && /tiền mặt|cash/i.test(x));

  const out = {};
  for (const row of rows) {
    const code = row.map((x) => x.toUpperCase().trim()).find((x) => CODES.has(x) && x !== 'VND');
    if (!code) continue;
    const nums = row.map(numeric);
    const buyT = (bi >= 0 ? nums[bi] : 0) || nums[1] || nums[0];
    const sellT = (si >= 0 ? nums[si] : 0) || nums[nums.length - 1];
    const buyC = (bc >= 0 ? nums[bc] : 0) || nums[0] || buyT;
    const sellC = (sc >= 0 ? nums[sc] : 0) || sellT;
    if (sane(buyT, sellT)) {
      out[code] = { buyTransfer: buyT, sellTransfer: sellT, buyCash: buyC, sellCash: sellC };
    }
  }
  return Object.keys(out).length ? out : null;
}

function parseJson(text) {
  let root;
  try {
    root = JSON.parse(text);
  } catch {
    return null;
  }
  const out = {};
  function walk(x) {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) {
      x.forEach(walk);
      return;
    }
    const code = String(x.currencyCode || x.currency || x.code || x.ccy || '').toUpperCase();
    if (CODES.has(code) && code !== 'VND') {
      const get = (...ks) => {
        for (const k of ks) {
          const n = numeric(String(x[k] ?? ''));
          if (n) return n;
        }
        return 0;
      };
      const buy = get('buyTransfer', 'buy_transfer', 'transferBuy', 'buyTT', 'buy', 'buyRate');
      const sell = get('sellTransfer', 'sell_transfer', 'transferSell', 'sellTT', 'sell', 'sellRate');
      if (sane(buy, sell)) {
        out[code] = {
          buyTransfer: buy,
          sellTransfer: sell,
          buyCash: get('buyCash', 'cashBuy') || buy,
          sellCash: get('sellCash', 'cashSell') || sell
        };
      }
    }
    Object.values(x).forEach(walk);
  }
  walk(root);
  return Object.keys(out).length ? out : null;
}

async function fetchWithOptionalProxy(url, corsProxy) {
  const target = corsProxy ? `${corsProxy}${encodeURIComponent(url)}` : url;
  // Qua proxy: yêu cầu "đơn giản" (không header tùy biến, không cache:'no-store') để trình duyệt không gửi preflight.
  const init = corsProxy
    ? { credentials: 'omit' }
    : { cache: 'no-store', credentials: 'omit', headers: { Accept: 'application/json,text/html,*/*' } };
  const r = await fetch(target, init);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

/**
 * Gọi thử proxy. ok=true: trình duyệt đọc được phản hồi (proxy chạy và có header CORS).
 * ok=false, reachable=true: máy chủ có trả lời nhưng thiếu header CORS (Worker chạy sai mã, thường là mã mẫu "Hello World").
 * ok=false, reachable=false: không tới được (sai tên miền/NXDOMAIN, DNS hoặc nhà mạng chặn, tiện ích chặn quảng cáo).
 */
async function pingProxy(corsProxy) {
  let base;
  try { base = new URL(String(corsProxy).split('?')[0]); } catch { return { ok: false, invalid: true }; }
  const url = `${base.origin}${base.pathname}?ping=1`;
  try {
    const r = await fetch(url, { credentials: 'omit' });
    return { ok: true, status: r.status, url };
  } catch {
    try { await fetch(url, { mode: 'no-cors', credentials: 'omit' }); return { ok: false, reachable: true, url }; }
    catch { return { ok: false, reachable: false, url }; }
  }
}

async function fetchMarketRates(force = false) {
  const cacheKey = 'kansan_pwa_market';
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached?.ratesVndPerUnit && Date.now() - cached.fetchedAt < 3600000) {
        return { ...cached, cached: true };
      }
    } catch {}
  }

  const r = await fetch(MARKET_URL, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = await r.json();
  if (d.result !== 'success' || !d.rates?.VND) {
    throw new Error('Không lấy được tỷ giá tham chiếu.');
  }

  const vndPerUsd = d.rates.VND;
  const ratesVndPerUnit = {};
  for (const [code, ratePerUsd] of Object.entries(d.rates)) {
    if (code === 'VND' || !ratePerUsd) continue;
    const vndVal = vndPerUsd / ratePerUsd;
    ratesVndPerUnit[code] = { buy: vndVal, sell: vndVal };
  }

  const result = {
    bank: 'market',
    bankName: 'Tỷ giá tham chiếu (Open ER)',
    rateType: 'transfer',
    ratesVndPerUnit,
    fetchedAt: Date.now(),
    sourceUrl: MARKET_URL,
    source: 'market'
  };
  localStorage.setItem(cacheKey, JSON.stringify(result));
  return { ...result, cached: false };
}

async function fetchBankOrReferenceRates({ bank, rateType, customBanks, corsProxy, force = false }) {
  if (bank === 'market') {
    return fetchMarketRates(force);
  }

  const cacheKey = `kansan_pwa_${bank}_${rateType}`;
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached?.ratesVndPerUnit && Date.now() - cached.fetchedAt < TTL) {
        return { ...cached, cached: true };
      }
    } catch {}
  }

  let cfg = BANKS[bank];
  if (!cfg) {
    const custom = (customBanks || []).find((x) => x.id === bank);
    if (!custom) throw new Error('Nguồn tỷ giá không tồn tại.');
    cfg = { name: custom.name, page: custom.url, api: custom.api || '' };
  }

  try {
    let table = null;
    let sourceUrl = cfg.page;
    if (cfg.api) {
      try {
        const txt = await fetchWithOptionalProxy(cfg.api, corsProxy);
        table = parseJson(txt);
        if (table) sourceUrl = cfg.api;
      } catch {}
    }
    if (!table) {
      const body = await fetchWithOptionalProxy(cfg.page, corsProxy);
      table = parseJson(body) || parseHtml(body);
    }
    if (!table) {
      throw new Error(`Không đọc được bảng tỷ giá ${cfg.name}.`);
    }

    const ratesVndPerUnit = {};
    for (const [code, v] of Object.entries(table)) {
      ratesVndPerUnit[code] = {
        buy: rateType === 'cash' ? v.buyCash : v.buyTransfer,
        sell: rateType === 'cash' ? v.sellCash : v.sellTransfer
      };
    }

    // Loại tiền ngân hàng không niêm yết: bổ sung bằng tỷ giá tham chiếu (có ghi rõ) để Konbini/Recap không bị trống hoặc ra 0.
    const filled = [];
    const missing = Object.keys(CURRENCY_META).filter((c) => c !== 'VND' && !ratesVndPerUnit[c]?.buy);
    if (missing.length) {
      let ref = null;
      try { ref = (await fetchMarketRates(false)).ratesVndPerUnit; } catch {}
      for (const c of missing) {
        const v = ref?.[c] || FALLBACK_VND_RATES[c];
        if (v?.buy && v?.sell) { ratesVndPerUnit[c] = { buy: v.buy, sell: v.sell }; filled.push(c); }
      }
    }

    const result = {
      filled,
      bank,
      bankName: cfg.name,
      rateType,
      ratesVndPerUnit,
      fetchedAt: Date.now(),
      sourceUrl,
      source: 'bank'
    };
    localStorage.setItem(cacheKey, JSON.stringify(result));
    return { ...result, cached: false };
  } catch (err) {
    // In standalone web/PWA browsers, direct cross-origin requests to Vietnamese bank domains
    // may be blocked by CORS unless a CORS proxy is configured. Automatically fallback to live
    // Open ER rates (which support CORS) or cached/reference rates so the app always works seamlessly.
    try {
      const market = await fetchMarketRates(force);
      return {
        ...market,
        source: 'market-fallback',
        requestedBank: cfg.name,
        bankName: `${cfg.name} → tỷ giá tham chiếu`,
        note: `Chưa đọc được tỷ giá ${cfg.name} (trình duyệt chặn CORS hoặc trang không có bảng tĩnh) nên đang dùng tỷ giá tham chiếu. Cấu hình CORS Proxy trong Cài đặt để lấy trực tiếp.`
      };
    } catch {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached?.ratesVndPerUnit) {
        return { ...cached, cached: true, note: 'Đang dùng dữ liệu ngoại tuyến từ bộ nhớ đệm.' };
      }
      return {
        bank,
        source: 'offline',
        requestedBank: cfg.name,
        asOf: FALLBACK_AS_OF,
        bankName: `${cfg.name} (ngoại tuyến)`,
        rateType,
        ratesVndPerUnit: FALLBACK_VND_RATES,
        fetchedAt: Date.now(),
        cached: true,
        note: `Ngoại tuyến: bảng ước tính mốc ${FALLBACK_AS_OF}, chỉ để tham khảo.`
      };
    }
  }
}

/**
 * Compute conversion amount between any two currencies (fromCode -> toCode)
 * using VND as pivot, preserving Kansan's buy/sell bank convention:
 * - Foreign -> VND: uses bank BUY rate (ngân hàng mua ngoại tệ vào)
 * - VND -> Foreign: uses bank SELL rate (ngân hàng bán ngoại tệ ra)
 * - Foreign A -> Foreign B: converts A -> VND (buy) then VND -> B (sell)
 */
function convertAmount(amount, fromCode, toCode, ratesVndPerUnit) {
  if (!amount || isNaN(amount)) return 0;
  if (fromCode === toCode) return amount;

  const fromRate = ratesVndPerUnit?.[fromCode];
  const toRate = ratesVndPerUnit?.[toCode];

  if (toCode === 'VND') {
    if (!fromRate?.buy) return 0;
    return amount * fromRate.buy;
  }

  if (fromCode === 'VND') {
    if (!toRate?.sell) return 0;
    return amount / toRate.sell;
  }

  if (!fromRate?.buy || !toRate?.sell) return 0;
  const inVnd = amount * fromRate.buy;
  return inVnd / toRate.sell;
}


/**
 * Probe one preset bank: returns {ok, kind, count, has, ms} or {ok:false, reason, ms}
 * reason: 'network' (CORS / offline / DNS) | 'parse' (loaded but no rate table found) | 'HTTP xxx'
 */
async function probeBank(bank, corsProxy) {
  const cfg = BANKS[bank];
  const t0 = Date.now();
  const tries = [];
  if (cfg.api) tries.push(['api', cfg.api]);
  tries.push(['page', cfg.page]);
  let reason = 'network';
  for (const [kind, url] of tries) {
    try {
      const body = await fetchWithOptionalProxy(url, corsProxy);
      const table = parseJson(body) || parseHtml(body);
      if (table) {
        return { ok: true, kind, count: Object.keys(table).length, ms: Date.now() - t0,
                 has: { USD: !!table.USD, JPY: !!table.JPY, EUR: !!table.EUR }, sample: table.USD || null };
      }
      reason = 'parse';
    } catch (e) {
      if (reason !== 'parse') reason = /^HTTP/.test(e.message) ? e.message : 'network';
    }
  }
  return { ok: false, reason, ms: Date.now() - t0 };
}

/**
 * Đọc số người dùng gõ/hiển thị theo kiểu Việt hoặc Anh: "2.564.000", "1.280", "14,5", "1,234.5", "163.000".
 * Một dấu phân cách đứng trước đúng 3 chữ số (và phần nguyên khác 0) được hiểu là phân cách hàng nghìn.
 */
function parseLocaleNumber(str) {
  let s = String(str ?? '').trim().replace(/[\s\u00A0']/g, '');
  if (!s || !/^[\d.,]+$/.test(s)) return NaN;
  const hasDot = s.includes('.'), hasComma = s.includes(',');
  if (hasDot && hasComma) {
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    const th = dec === '.' ? ',' : '.';
    s = s.split(th).join('').replace(dec, '.');
  } else if (hasDot || hasComma) {
    const parts = s.split(hasDot ? '.' : ',');
    if (parts.length > 2) s = parts.join('');
    else if (parts[1].length === 3 && parts[0] !== '' && parts[0] !== '0') s = parts.join('');
    else s = parts.join('.');
  }
  const n = parseFloat(s);
  return isFinite(n) ? n : NaN;
}

/** Ô số tự nhập luôn hiển thị kiểu Việt: "." ngăn nghìn, "," thập phân. Đọc chính xác theo quy ước đó. */
function parseViField(str) {
  const s = String(str ?? '').trim().replace(/\./g, '').replace(',', '.');
  if (!s || !/^\d*\.?\d*$/.test(s) || s === '.') return NaN;
  return parseFloat(s);
}
/** Số → chuỗi hiển thị trong ô số (1280 → "1.280", 14.5 → "14,5"). */
function numToField(n) {
  return isFinite(n) ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 }).format(n) : '';
}

/**
 * Tự chèn dấu phân cách nghìn khi gõ. Quy ước: gõ "," = thập phân; gõ "." = thập phân, trừ khi
 * (a) gõ tiếp "." lần nữa hoặc (b) đúng 3 chữ số theo sau và phần nguyên khác 0 → hiểu là dấu ngăn nghìn (số tiền ít khi có 3 chữ số thập phân).
 * Dán văn bản: dùng parseLocaleNumber rồi định dạng lại.
 * Trả về { text, caret, dotDec } (dotDec: dấu thập phân hiện tại do người dùng gõ bằng ".").
 */
function formatNumField(raw, caret, data, inputType, prevText, prevDotDec) {
  inputType = inputType || ''; prevText = prevText || '';
  if (/^(insertFromPaste|insertFromDrop|insertReplacementText)/.test(inputType) || (data && data.length > 1)) {
    const n = parseLocaleNumber(String(raw).replace(/[^\d.,\s]/g, ''));
    const text = isFinite(n) ? numToField(n) : '';
    return { text, caret: text.length, dotDec: false };
  }
  const isDel = /^delete/.test(inputType);
  let s = String(raw), c = Math.max(0, Math.min(caret == null ? s.length : caret, s.length));
  s = s.slice(0, c).replace(/[^\d.,]/g, '') + '\u0001' + s.slice(c).replace(/[^\d.,]/g, '');   // \u0001 đánh dấu con trỏ
  let typed = data;
  if (typed == null && /^insert/.test(inputType)) { const i = s.indexOf('\u0001'); typed = i > 0 ? s[i - 1] : null; }
  const prevDigits = prevText.replace(/\D/g, '');
  const prevDec = prevText.includes(',');

  // Gỡ ký tự phân cách vừa gõ ra khỏi chuỗi để quyết định ý nghĩa của nó
  const ci = s.indexOf('\u0001');
  let sepTyped = (typed === ',' || typed === '.') && ci > 0 && s[ci - 1] === typed;
  let decIdx = -1, dotDec = false;
  if (sepTyped) {
    s = s.slice(0, ci - 1) + s.slice(ci);                  // bỏ ký tự vừa gõ; ci-1 là vị trí của nó
    if (prevDec && prevDotDec && typed === '.') { sepTyped = false; /* hiểu dấu "." trước là ngăn nghìn */ s = s.replace(',', ''); }
    else if (prevDec) { sepTyped = false; }                 // đã có thập phân: bỏ qua dấu vừa gõ
    else { s = s.slice(0, ci - 1) + (typed === ',' ? ',' : '.') + s.slice(ci - 1); decIdx = 1; dotDec = typed === '.'; }
  }
  // Chuẩn hóa: các dấu "." còn lại là dấu ngăn nghìn do app chèn; "," là thập phân
  let work = s, cp = work.indexOf('\u0001');
  let hasDec = false, intD = '', fracD = '', dc = 0, seenCaret = false, inFrac = false;
  const typedDecPos = sepTyped ? work.indexOf(typed === ',' ? ',' : '.', Math.max(0, cp - 1)) : -1;
  for (let i = 0; i < work.length; i++) {
    const ch = work[i];
    if (ch === '\u0001') { seenCaret = true; continue; }
    if (/\d/.test(ch)) { if (inFrac) fracD += ch; else intD += ch; if (!seenCaret) dc++; continue; }
    if (ch === ',' || (ch === '.' && i === typedDecPos)) { if (!hasDec) { hasDec = true; inFrac = true; } }
  }
  if (!hasDec) dotDec = false; else if (!sepTyped) dotDec = !!prevDotDec && prevDec;

  // Xóa: nếu chỉ mất một dấu phân cách (chữ số không đổi) thì xóa luôn chữ số kế bên để con trỏ không bị kẹt
  if (isDel && (intD + fracD) === prevDigits && hasDec === prevDec && prevDigits.length) {
    const all = intD + fracD; let idx = /Backward/.test(inputType) ? dc - 1 : dc;
    if (idx >= 0 && idx < all.length) {
      if (idx < intD.length) intD = intD.slice(0, idx) + intD.slice(idx + 1); else { const f = idx - intD.length; fracD = fracD.slice(0, f) + fracD.slice(f + 1); }
      if (/Backward/.test(inputType)) dc--;
    }
  }
  intD = intD.slice(0, 15); fracD = fracD.slice(0, 8);
  if (intD.length > 1 && /^0/.test(intD)) { const t = intD.replace(/^0+/, '') || '0'; dc = Math.max(0, dc - (intD.length - t.length)); intD = t; }
  if (hasDec && intD === '') { intD = '0'; dc += 1; }
  // "1.280" / "163.000" gõ bằng dấu chấm → ngăn nghìn, không phải thập phân
  if (hasDec && dotDec && fracD.length === 3 && /^[1-9]\d*$/.test(intD)) { intD += fracD; fracD = ''; hasDec = false; dotDec = false; }
  const grouped = intD.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const text = grouped + (hasDec ? ',' + fracD : '');
  // Đặt con trỏ sau chữ số thứ dc
  let pos = 0, seen = 0;
  if (dc > 0) { for (pos = 0; pos < text.length; pos++) { if (/\d/.test(text[pos])) { seen++; if (seen === dc) { pos++; break; } } } }
  if (sepTyped && hasDec && seen >= intD.length - 0 && dc >= intD.length) pos = text.indexOf(',') + 1;
  return { text, caret: Math.min(pos, text.length), dotDec };
}

if (typeof module !== 'undefined') {
  module.exports = { formatNumField, parseViField, numToField, pingProxy, parseLocaleNumber, BANKS, parseHtml, parseJson, probeBank, fetchWithOptionalProxy, convertAmount };
}
