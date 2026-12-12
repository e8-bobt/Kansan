/**
 * Kansan · đọc số tổng trên hóa đơn (từ pack 3, đã chỉnh).
 * - Mặc định: OCR chạy trên máy (Tesseract.js), ảnh chỉ nằm trong RAM rồi được giải phóng.
 * - Tùy chọn: Gemini Vision. KHI BẬT, ảnh bị gửi tới Google. Chỉ chạy nếu người dùng tự nhập API key.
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

async function getOfflineTesseractWorker(onProgress) {
  if (!(await ensureTesseract())) return null;
  if (!_tesseractWorkerPromise) {
    _tesseractWorkerPromise = (async () => {
      // Load English + Japanese so both Western and Japanese/Asian receipts are recognized offline
      const worker = await window.Tesseract.createWorker(['eng', 'jpn'], 1, {
        workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js',
        corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5/tesseract-core-simd-lstm.wasm.js',
        langPath: 'https://tessdata.projectnaptha.com/4.0.0',
        logger: (m) => {
          if (typeof onProgress === 'function' && m && m.status) {
            onProgress(m);
          }
        }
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

function parseBestTotalFromText(rawText, fallbackCurrency) {
  const text = String(rawText || '');
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // Detect currency hint if visible
  let detectedCurrency = fallbackCurrency;
  if (/[¥￥]|JPY|円/i.test(text)) detectedCurrency = 'JPY';
  else if (/₩|KRW|원/i.test(text)) detectedCurrency = 'KRW';
  else if (/฿|THB|บาท/i.test(text)) detectedCurrency = 'THB';
  else if (/€|EUR/i.test(text)) detectedCurrency = 'EUR';
  else if (/£|GBP/i.test(text)) detectedCurrency = 'GBP';
  else if (/USD|\$/i.test(text)) detectedCurrency = 'USD';
  else if (/₫|VND/i.test(text)) detectedCurrency = 'VND';

  // Strong positive signals for final payable total
  const grandTotalRegex = /(grand\s*total|amount\s*due|balance\s*due|total\s*due|to\s*pay|net\s*total|tổng\s*cộng|tổng\s*tiền|thanh\s*toán|合計|お買上|お会計|領収|ご請求|支払|합계|결제금액|รวมทั้งสิ้น|ยอดสุทธิ)/i;
  const generalTotalRegex = /(total|tổng|tong|小計|subtotal|summe|totale|รวม)/i;
  const currencySymbolRegex = /[¥￥$€£₩฿₫円원บาท]/;

  // Strong negative signals (change due, cash tendered, tax ID, date, phone, points, item count)
  const excludeLineRegex = /(お釣|おつり|change|お預|預り|tendered|cash\s*given|ポイント|point|tel|fax|電話|date|日時|レシート|receipt|no\.|#|伝票|レジ|担当|tax\s*id|vat\s*no|card|visa|master|auth|承認|有効期限)/i;
  const dateOrTimeRegex = /\b\d{1,4}[\/\-年]\d{1,2}[\/\-月]\d{1,4}\b|\b\d{1,2}:\d{2}\b/;

  const candidateMap = new Map(); // num -> { amount, score, line }
  const totalLines = Math.max(1, lines.length);

  lines.forEach((line, idx) => {
    const relativeY = idx / totalLines; // 0 = top, 1 = bottom
    const isGrandTotal = grandTotalRegex.test(line);
    const isGeneralTotal = generalTotalRegex.test(line);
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

  return { amount: best, alternatives, currency: detectedCurrency };
}

async function scanReceiptAmountOnly(file, geminiApiKey, fallbackCurrency = 'JPY', onStatus) {
  const { colorCanvas, ocrCanvas, base64 } = await preprocessReceiptInMemory(file);

  try {
    // Path A: User provided Gemini API Key & online -> direct browser-to-Gemini extraction
    if (geminiApiKey && navigator.onLine) {
      if (typeof onStatus === 'function') onStatus('Đang gửi ảnh tới Google Gemini để đọc…');
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
      const prompt = `Read this receipt and extract ONLY the final total amount paid and currency code.
Return valid JSON: {"amount": number, "currency": "3-letter ISO code like JPY, USD, EUR, KRW, THB, GBP, VND (default ${fallbackCurrency})"}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiApiKey },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: 'image/jpeg', data: base64 } }
            ]
          }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1
          }
        })
      });

      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const parsed = JSON.parse(rawText);
        const amt = Number(parsed.amount) || 0;
        return {
          amount: amt,
          alternatives: amt > 0 ? [amt] : [],
          currency: String(parsed.currency || fallbackCurrency).toUpperCase().trim(),
          engine: 'Gemini Vision'
        };
      }
    }

    // Path B: 100% On-device Tesseract.js WASM OCR (eng + jpn, works offline once cached)
    if (await ensureTesseract()) {
      if (typeof onStatus === 'function') {
        onStatus('Đang nạp bộ đọc chữ offline (Anh + Nhật)…');
      }
      const worker = await getOfflineTesseractWorker((m) => {
        if (typeof onStatus === 'function' && m.status === 'recognizing text') {
          const pct = Math.round((m.progress || 0) * 100);
          onStatus(`Đang quét hóa đơn (${pct}%)…`);
        }
      });

      if (worker) {
        const { data } = await worker.recognize(ocrCanvas);
        const result = parseBestTotalFromText(data?.text || '', fallbackCurrency);
        return {
          amount: result.amount,
          alternatives: result.alternatives,
          currency: result.currency,
          engine: 'OCR Offline'
        };
      }
    }

    throw new Error('Chưa tải xong gói OCR offline (hãy mở app 1 lần khi có mạng để lưu bộ đọc chữ vào máy).');
  } finally {
    // Explicitly release volatile canvas buffers from RAM immediately
    colorCanvas.width = 0;
    colorCanvas.height = 0;
    ocrCanvas.width = 0;
    ocrCanvas.height = 0;
  }
}
