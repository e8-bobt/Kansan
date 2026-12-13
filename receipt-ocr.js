/**
 * Kansan · đọc số tổng trên hóa đơn (từ pack 3, đã chỉnh).
 * - Offline (mặc định): OCR chạy trên máy (Tesseract.js), ảnh chỉ nằm trong RAM rồi được giải phóng.
 * - AI online: Gemini Vision. Chỉ chạy khi người dùng chọn "AI online" và có API key; ảnh được gửi tới Google.
 * - Loại tiền do người dùng chọn là chuẩn. Hóa đơn chỉ GỢI Ý loại tiền khác, trừ khi người dùng bật "tự đổi loại tiền".
 * - Tesseract chỉ được tải khi bấm "Đọc số" lần đầu (không tải mỗi lần mở app).
 */
const TESS_SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'; // nên ghim bản cố định sau khi kiểm tra
const GEMINI_MODEL = 'gemini-2.5-flash'; // đổi nếu Google đổi tên model (xem GUIDE)
let _tessLoad = null;
function ensureTesseract() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Tesseract) return Promise.resolve(true);
  if (!_tessLoad) {
    _tessLoad = new Promise((resolve) => {
      const el = document.createElement('script');
      el.src = TESS_SRC;
      el.onload = () => resolve(!!window.Tesseract);
      el.onerror = () => { _tessLoad = null; resolve(false); };
      document.head.appendChild(el);
    });
  }
  return _tessLoad;
}

let _tesseractWorkerPromise = null;
let _ocrProgress = null; // gắn lại cho mỗi lần quét (logger của worker chỉ tạo một lần)

async function getOfflineTesseractWorker() {
  if (!(await ensureTesseract())) return null;
  if (!_tesseractWorkerPromise) {
    _tesseractWorkerPromise = (async () => {
      // Load English + Japanese so both Western and Japanese/Asian receipts are recognized offline
      const worker = await window.Tesseract.createWorker(['eng', 'jpn'], 1, {
        workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js',
        corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5/tesseract-core-simd-lstm.wasm.js',
        langPath: 'https://tessdata.projectnaptha.com/4.0.0',
        logger: (m) => { if (_ocrProgress && m && m.status) _ocrProgress(m); }
      });
      await worker.setParameters({
        tessedit_pageseg_mode: '6',
        preserve_interword_spaces: '1'
      });
      return worker;
    })().catch((err) => {
      _tesseractWorkerPromise = null;
      throw err;
    });
  }
  return _tesseractWorkerPromise;
}

function computeOtsuThreshold(grayBuffer) {
  const hist = new Uint32Array(256);
  const total = grayBuffer.length;
  for (let i = 0; i < total; i++) {
    hist[grayBuffer[i]]++;
  }
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }
  return threshold;
}

function preprocessReceiptInMemory(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      try {
        const MAX_DIM = 1600;
        const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        // 1. Color canvas (for Gemini Vision if user configured API key)
        const colorCanvas = document.createElement('canvas');
        colorCanvas.width = width;
        colorCanvas.height = height;
        const colorCtx = colorCanvas.getContext('2d');
        colorCtx.drawImage(img, 0, 0, width, height);
        const dataUrl = colorCanvas.toDataURL('image/jpeg', 0.85);

        // 2. High-contrast Otsu binarized canvas for thermal receipt OCR
        const ocrCanvas = document.createElement('canvas');
        ocrCanvas.width = width;
        ocrCanvas.height = height;
        const ocrCtx = ocrCanvas.getContext('2d', { willReadFrequently: true });
        ocrCtx.drawImage(colorCanvas, 0, 0);

        const imgData = ocrCtx.getImageData(0, 0, width, height);
        const d = imgData.data;
        const pixelCount = width * height;
        const grayBuf = new Uint8Array(pixelCount);

        for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
          grayBuf[p] = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        }

        const otsu = computeOtsuThreshold(grayBuf);
        // Bias slightly darker (+8) so faint thermal receipt ink stays solid
        const cutoff = Math.min(235, Math.max(40, otsu + 8));

        for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
          const g = grayBuf[p];
          // Soft-threshold: keep crisp black text on pure white background while preserving anti-aliased edges
          let val;
          if (g < cutoff - 18) val = 0;
          else if (g > cutoff + 18) val = 255;
          else val = Math.round(((g - (cutoff - 18)) / 36) * 255);

          d[i] = val;
          d[i + 1] = val;
          d[i + 2] = val;
        }
        ocrCtx.putImageData(imgData, 0, 0);

        URL.revokeObjectURL(objectUrl);
        resolve({ colorCanvas, ocrCanvas, base64: dataUrl.split(',')[1] });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không đọc được tệp ảnh hóa đơn.'));
    };

    img.src = objectUrl;
  });
}

function normalizeReceiptNumberToken(rawToken, currencyHint) {
  let cleaned = String(rawToken || '').trim().replace(/\s+/g, '');
  if (!cleaned) return null;

  const hasSeparator = /[.,]/.test(cleaned);
  const digitsOnly = cleaned.replace(/[.,]/g, '');

  // Reject barcodes, phone numbers, timestamps, receipt serials (>= 8 digits without decimal/thousand structure)
  if (!hasSeparator && digitsOnly.length >= 8) return null;
  // Reject leading-zero IDs like 001234 or 0901234567 (unless 0.xx decimal)
  if (/^0\d+/.test(cleaned)) return null;

  if (cleaned.includes('.') && cleaned.includes(',')) {
    cleaned = cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if ((cleaned.match(/[.,]/g) || []).length > 1) {
    cleaned = cleaned.replace(/[.,]/g, '');
  } else if (/[.,]\d{3}$/.test(cleaned)) {
    // e.g. 1,280 or 12.500 -> thousand separator
    cleaned = cleaned.replace(/[.,]/g, '');
  } else if (/[.,]\d{1,2}$/.test(cleaned)) {
    // Decimal cents like 12.50 or 12,50
    // Note: JPY/KRW/VND rarely use cents on receipts; if dot is followed by 2 digits on JPY, ignore or treat carefully
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/[.,]/g, '');
  }

  const num = Number(cleaned);
  if (!isFinite(num) || num <= 0 || num >= 50000000) return null;

  // For zero-decimal currencies (JPY, KRW, VND), ignore tiny 1-digit noise like "1" or "2" unless explicitly marked with currency
  if (['JPY', 'KRW', 'VND'].includes(currencyHint) && num < 10 && !Number.isInteger(num)) {
    return null;
  }

  return { num, hasSeparator };
}

const RECEIPT_CURRENCIES = ['VND', 'USD', 'EUR', 'JPY', 'GBP', 'KRW', 'THB', 'CNY', 'SGD', 'AUD', 'CAD', 'CHF', 'HKD', 'TWD', 'MYR', 'NZD'];
const ZERO_DECIMAL = ['JPY', 'KRW', 'VND'];

/**
 * Gợi ý loại tiền từ chữ trên hóa đơn, chỉ khi bằng chứng rõ (ký hiệu dính liền số, hoặc mã ISO đứng riêng).
 * Trả về mã tiền KHÁC loại người dùng đang chọn, hoặc null. Không bao giờ tự đổi.
 */
function detectCurrencyStrict(text, selected) {
  const t = String(text || '');
  const evidence = {
    JPY: [/\bJPY\b/g, /\d\s?円/g, /円\s?\d/g, /[¥￥]\s?\d/g],
    KRW: [/\bKRW\b/g, /₩\s?\d/g, /\d\s?원/g],
    THB: [/\bTHB\b/g, /฿\s?\d/g, /\d\s?บาท/g],
    EUR: [/\bEUR\b/g, /€\s?\d/g, /\d\s?€/g],
    GBP: [/\bGBP\b/g, /£\s?\d/g],
    USD: [/\bUSD\b/g, /\$\s?\d/g],
    VND: [/\bVND\b/g, /\d\s?₫/g, /\d\s?đ\b/g]
  };
  const score = {};
  for (const [cur, res] of Object.entries(evidence)) {
    let n = 0;
    for (const re of res) n += (t.match(re) || []).length;
    if (n) score[cur] = n;
  }
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const [top, topN] = ranked[0];
  const second = ranked[1]?.[1] || 0;
  if (top === selected) return null;
  // Cần ít nhất 2 dấu hiệu và rõ ràng hơn loại đứng nhì (tránh nhiễu OCR như "$" lẻ loi)
  return topN >= 2 && topN > second ? top : null;
}

function parseBestTotalFromText(rawText, fallbackCurrency) {
  const text = String(rawText || '');
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // Quy tắc số (JPY/KRW/VND không có số lẻ…) dựa trên loại tiền NGƯỜI DÙNG chọn; hóa đơn chỉ đưa ra gợi ý.
  const detectedCurrency = fallbackCurrency;
  const suggestedCurrency = detectCurrencyStrict(text, fallbackCurrency);

  // Strong positive signals for final payable total
  const grandTotalRegex = /(grand\s*total|amount\s*due|balance\s*due|total\s*due|to\s*pay|net\s*total|tổng\s*cộng|tổng\s*tiền|thanh\s*toán|合計|お買上|お会計|領収|ご請求|支払|합계|결제금액|รวมทั้งสิ้น|ยอดสุทธิ)/i;
  const generalTotalRegex = /(total|tổng|tong|summe|totale|รวม)/i;
  const subtotalRegex = /(subtotal|sub\s*total|小計|小计)/i;
  const currencySymbolRegex = /[¥￥$€£₩฿₫円원บาท]/;

  // Strong negative signals (change due, cash tendered, tax ID, date, phone, points, item count)
  const excludeLineRegex = /(お釣|おつり|change|お預|預り|tendered|cash\s*given|ポイント|point|tel|fax|電話|date|日時|レシート|receipt|no\.|#|伝票|レジ|担当|tax\s*id|vat\s*no|card|visa|master|auth|承認|有効期限)/i;
  const dateOrTimeRegex = /\b\d{1,4}[\/\-年]\d{1,2}[\/\-月]\d{1,4}\b|\b\d{1,2}:\d{2}\b/;

  const candidateMap = new Map(); // num -> { amount, score, line }
  const totalLines = Math.max(1, lines.length);

  lines.forEach((line, idx) => {
    const relativeY = idx / totalLines; // 0 = top, 1 = bottom
    const isGrandTotal = grandTotalRegex.test(line);
    const isSubtotal = subtotalRegex.test(line);
    const isGeneralTotal = !isSubtotal && generalTotalRegex.test(line);
    const isExcluded = excludeLineRegex.test(line);

    if (!isGrandTotal && isExcluded) return;

    // Strip date/time substrings before extracting numbers so "2026/12/11" doesn't pollute numbers
    const sanitizedLine = line.replace(dateOrTimeRegex, ' ');
    const matches = sanitizedLine.match(/\d[\d.,\s]*\d|\d+/g);
    if (!matches) return;

    const hasCurrOnLine = currencySymbolRegex.test(line);

    matches.forEach((m, mIdx) => {
      // Skip item quantity like "2点" or "x2"
      if (new RegExp(`(?:x|×|\\*)\\s*${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:点|個|pcs|qty)`, 'i').test(line)) {
        return;
      }

      const parsed = normalizeReceiptNumberToken(m, detectedCurrency);
      if (!parsed) return;
      const { num, hasSeparator } = parsed;

      // In zero-decimal currencies, single/double digit numbers without total keyword are usually item counts/tax % (8%, 10%)
      if (['JPY', 'KRW', 'VND'].includes(detectedCurrency) && num < 50 && !isGrandTotal) {
        return;
      }

      let score = 0;
      if (isGrandTotal) score += 120;
      else if (isGeneralTotal) score += 70;
      else if (isSubtotal) score += 30;

      if (hasCurrOnLine) score += 35;
      if (hasSeparator) score += 25; // Formatted prices like 1,280 or 14.50 are far more likely totals than raw integers
      if (relativeY >= 0.45) score += 25; // Totals live in the lower half of receipts
      if (relativeY >= 0.65) score += 15;
      // Right-most number on a line is typically the price column
      if (mIdx === matches.length - 1) score += 15;

      // Slight tie-breaker toward larger plausible amounts when scores are close
      score += Math.min(15, Math.log10(num + 1) * 3);

      const existing = candidateMap.get(num);
      if (!existing || score > existing.score) {
        candidateMap.set(num, { amount: num, score, line });
      }
    });
  });

  const sorted = [...candidateMap.values()].sort((a, b) => b.score - a.score);
  const best = sorted[0]?.amount || 0;
  const alternatives = sorted.slice(0, 3).map((x) => x.amount);

  return { amount: best, alternatives, currency: detectedCurrency, suggestedCurrency };
}

// ---------- AI online (Gemini) ----------
function describeGeminiError(status, data) {
  const msg = String(data?.error?.message || '').replace(/\s+/g, ' ').slice(0, 160);
  const base = {
    400: 'Yêu cầu không hợp lệ (kiểm tra tên model hoặc ảnh)',
    401: 'Khóa API không hợp lệ',
    403: 'Khóa bị từ chối (sai khóa, chưa bật Gemini API, hoặc giới hạn nơi sử dụng không khớp)',
    404: 'Không tìm thấy model (kiểm tra tên model trong Cài đặt)',
    429: 'Hết hạn mức hoặc gọi quá nhanh, thử lại sau',
  }[status] || (status >= 500 ? 'Máy chủ Gemini đang lỗi, thử lại sau' : `Lỗi HTTP ${status}`);
  return msg ? `${base}: ${msg}` : base;
}

async function geminiFetch(url, init, timeoutMs = 30000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'Gemini phản hồi quá lâu (quá 30 giây)' : 'Không kết nối được tới Gemini (mạng hoặc trình duyệt chặn)');
  } finally { clearTimeout(timer); }
}

/** Kiểm tra khóa + tên model mà không gửi ảnh. */
async function testGeminiKey(key, model) {
  if (!key) throw new Error('Chưa nhập khóa API');
  const res = await geminiFetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || GEMINI_MODEL)}`, {
    headers: { 'x-goog-api-key': key }
  }, 15000);
  let data = null; try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(describeGeminiError(res.status, data));
  return data?.displayName || data?.name || model;
}

function parseGeminiAnswer(text) {
  const cleaned = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let obj;
  try { obj = JSON.parse(cleaned); } catch { throw new Error('Gemini trả về dữ liệu không đọc được'); }
  let amt = obj?.amount;
  if (typeof amt === 'string') amt = parseLocaleNumber(amt.replace(/[^\d.,]/g, ''));
  amt = Number(amt);
  const cur = String(obj?.currency || '').toUpperCase().trim();
  return { amount: isFinite(amt) && amt > 0 ? amt : 0, currency: RECEIPT_CURRENCIES.includes(cur) ? cur : null };
}

async function runGemini({ base64, key, model, currency }) {
  const prompt = `This is a photo of a receipt or bill. Find the FINAL total amount the customer paid (after tax; not subtotal, not cash tendered, not change).
Reply with JSON only: {"amount": <number, plain digits with "." as decimal point and no thousands separators>, "currency": "<ISO 4217 code visible on the receipt, or null if not visible>"}.
If the receipt shows no currency, assume ${currency}. If you cannot find a total, use {"amount": 0, "currency": null}.`;
  const res = await geminiFetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || GEMINI_MODEL)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: base64 } }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 }
    })
  });
  let data = null; try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(describeGeminiError(res.status, data));
  const cand = data?.candidates?.[0];
  if (!cand) throw new Error(data?.promptFeedback?.blockReason ? `Gemini từ chối ảnh (${data.promptFeedback.blockReason})` : 'Gemini không trả về kết quả');
  const text = (cand.content?.parts || []).map((p) => p.text || '').join('');
  return parseGeminiAnswer(text);
}

// ---------- OCR offline ----------
async function runOffline(ocrCanvas, currency, onStatus) {
  if (!(await ensureTesseract())) {
    throw new Error('Chưa tải được bộ đọc chữ offline. Lần đầu cần có mạng; sau đó app dùng được khi ngoại tuyến.');
  }
  onStatus('Đang nạp bộ đọc chữ offline (Anh + Nhật)…');
  _ocrProgress = (m) => {
    const pct = Math.round((m.progress || 0) * 100);
    if (m.status === 'recognizing text') onStatus(`Đang quét hóa đơn (${pct}%)…`);
    else if (/loading/.test(m.status)) onStatus(`Đang tải dữ liệu ngôn ngữ (${pct}%)…`);
  };
  const worker = await getOfflineTesseractWorker();
  const { data } = await worker.recognize(ocrCanvas);
  return parseBestTotalFromText(data?.text || '', currency);
}

/**
 * opts: { engine: 'offline'|'ai', geminiApiKey, geminiModel, currency, autoCurrency, aiFallback, onStatus }
 * Trả về { amount, alternatives, currency, suggestedCurrency, engine, cloud, notes[] }.
 * `currency` luôn là loại tiền người dùng chọn, trừ khi bật autoCurrency và có gợi ý rõ ràng.
 */
async function scanReceiptAmountOnly(file, opts = {}) {
  const { engine = 'offline', geminiApiKey = '', geminiModel = GEMINI_MODEL, currency = 'JPY', autoCurrency = false, aiFallback = true } = opts;
  const onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : () => {};
  const notes = [];
  const pre = await preprocessReceiptInMemory(file);
  const finish = (r, label, cloud) => {
    const suggested = r.suggestedCurrency || (r.currency && r.currency !== currency ? r.currency : null);
    const applied = autoCurrency && suggested ? suggested : currency;
    let amount = r.amount;
    if (ZERO_DECIMAL.includes(applied)) amount = Math.round(amount);
    return { amount, alternatives: r.alternatives || (amount ? [amount] : []), currency: applied,
             suggestedCurrency: applied === currency ? (suggested && suggested !== currency ? suggested : null) : null,
             currencyChanged: applied !== currency, engine: label, cloud, notes };
  };
  try {
    if (engine === 'ai') {
      if (!geminiApiKey) notes.push('Chưa có khóa Gemini nên đã dùng OCR offline.');
      else if (navigator.onLine === false) notes.push('Đang ngoại tuyến nên đã dùng OCR offline.');
      else {
        try {
          onStatus('Đang gửi ảnh tới Google Gemini để đọc…');
          const r = await runGemini({ base64: pre.base64, key: geminiApiKey, model: geminiModel, currency });
          return finish({ amount: r.amount, currency: r.currency, alternatives: r.amount ? [r.amount] : [] }, 'AI · Gemini', true);
        } catch (e) {
          if (!aiFallback) throw e;
          notes.push(`AI lỗi (${e.message}). Đã dùng OCR offline.`);
        }
      }
    }
    const r = await runOffline(pre.ocrCanvas, currency, onStatus);
    return finish(r, 'OCR offline', false);
  } finally {
    // Giải phóng bộ nhớ ảnh ngay
    pre.colorCanvas.width = 0; pre.colorCanvas.height = 0;
    pre.ocrCanvas.width = 0; pre.ocrCanvas.height = 0;
  }
}
