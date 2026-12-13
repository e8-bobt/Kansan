/* Kansan · Recap: cộng dồn chi tiêu chuyến đi và ước tính dư nợ thẻ (chưa gồm phí giao dịch) */
const TRIP_KEY = 'kansan_trip_tally_v2';
const trip = { entries: [], currency: 'JPY', basis: 'sell' };   // basis riêng của Recap, không dùng chung với Konbini

const tripRates = () => state.rateData?.ratesVndPerUnit || FALLBACK_VND_RATES;
function tripRate(cur, basis = trip.basis) {
  if (cur === 'VND') return 1;
  const r = tripRates()[cur];
  return r ? (r[basis] || 0) : 0;
}
function tripSourceLabel() {
  const d = state.rateData;
  if (!d) return '';
  const type = state.settings.rateType === 'cash' ? 'tiền mặt' : 'chuyển khoản';
  return `${d.bankName || ''} · ${type} · ${trip.basis === 'sell' ? 'bán ra' : 'mua vào'}`;
}
function saveTrip() { try { localStorage.setItem(TRIP_KEY, JSON.stringify(trip)); } catch {} }
const tripFmt = (v, c) => formatNumber(v, c);
const tripVnd = (v) => `${formatNumber(Math.round(v), 'VND')} ₫`;

function tripPreview() {
  const amt = parseViField($('tallyAmountInput').value) || 0;
  $('tallyLiveVnd').textContent = `≈ ${tripVnd(amt * tripRate($('tallyCurrencySelect').value))}`;
  $('tallyWarnSlot').innerHTML = warnBadge([$('tallyCurrencySelect').value]);
}

function renderTally() {
  if (!$('viewTally')) return;
  document.querySelectorAll('#tripBasis button').forEach((b) => b.classList.toggle('on', b.dataset.basis === trip.basis));
  tripPreview();
  $('tallyCount').textContent = String(trip.entries.length);
  $('tallyList').innerHTML = trip.entries.length
    ? trip.entries.map((e, i) => `<div class="tally-row" data-id="${e.id}">
        <div class="tally-row-left"><span class="tally-idx font-latin">#${trip.entries.length - i}</span>
          <div><div class="tally-row-amount font-latin">${tripFmt(e.amount, e.currency)} ${e.currency}</div><div class="tally-row-time font-vi">${escapeHtml(e.t)}</div></div></div>
        <div class="tally-row-right"><span class="tally-row-vnd font-latin">${tripVnd(e.amount * tripRate(e.currency))}</span>
          <button type="button" class="danger icon-btn tally-del-btn" title="Xóa dòng này" aria-label="Xóa">✕</button></div></div>`).join('')
    : '<div class="tally-empty font-vi">Chưa có khoản chi nào. Nhập số tiền hoặc chụp hóa đơn ở trên để bắt đầu cộng dồn.</div>';

  const now = trip.entries.reduce((s, e) => s + e.amount * tripRate(e.currency), 0);
  const atEntry = trip.entries.reduce((s, e) => s + (e.vnd || 0), 0);
  $('tallyGrandTotalVnd').textContent = tripVnd(now);
  $('tallyAtEntry').textContent = trip.entries.length ? `Theo tỷ giá lúc nhập: ${tripVnd(atEntry)}` : '';
  $('tallyRateSource').innerHTML = escapeHtml(tripSourceLabel()).replace(/^([^·(]+)/, '<span class="font-latin">$1</span>');
  $('tallyWarnSum').innerHTML = warnBadge(trip.entries.map((e) => e.currency));
  const by = {};
  trip.entries.forEach((e) => { by[e.currency] = (by[e.currency] || 0) + e.amount; });
  $('tallyCurrencyBreakdown').textContent = Object.entries(by).map(([c, v]) => `${tripFmt(v, c)} ${c}`).join(' + ') || '0';
}

function addEntry(amount, currency) {
  const n = typeof amount === 'number' ? amount : parseViField(amount);
  if (!n || n <= 0) { showToast('Nhập số tiền lớn hơn 0 để cộng'); $('tallyAmountInput').focus(); return; }
  const d = new Date();
  trip.entries.unshift({
    id: 't_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    amount: n, currency, vnd: Math.round(n * tripRate(currency)), basis: trip.basis, bank: state.rateData?.bankName || '',
    t: d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    iso: d.toISOString()
  });
  trip.currency = currency;
  saveTrip();
  $('tallyAmountInput').value = '';
  $('tallyOcrCandidates').hidden = true;
  renderTally();
  showToast(`Đã cộng +${tripFmt(n, currency)} ${currency}`);
}

function ocrChips(list, cur, selected, suggested) {
  const box = $('tallyOcrCandidates');
  const vals = (list || []).filter((n) => n > 0);
  const parts = [];
  if (vals.length > 1) {
    parts.push('<span class="ocr-chip-label font-vi">Chọn nhanh số trên bill:</span>' +
      vals.map((v) => `<button type="button" class="ocr-chip ${v === selected ? 'active' : ''}" data-val="${v}">${tripFmt(v, cur)} ${cur}</button>`).join(''));
  }
  if (suggested) {
    parts.push(`<span class="ocr-chip-label font-vi">Hóa đơn có vẻ là <span class="font-latin">${suggested}</span>:</span><button type="button" class="ocr-chip" data-cur="${suggested}">Đổi sang ${suggested}</button>`);
  }
  box.hidden = !parts.length;
  box.innerHTML = parts.join('');
}

function ocrOptions() {
  const st = state.settings;
  return { engine: st.ocrEngine === 'ai' ? 'ai' : 'offline', geminiApiKey: st.geminiApiKey || '', geminiModel: st.geminiModel || GEMINI_MODEL,
           currency: $('tallyCurrencySelect').value || trip.currency, autoCurrency: !!st.autoCurrency, aiFallback: st.aiFallback !== false };
}

function renderOcrEngineUi() {
  const st = state.settings, ai = st.ocrEngine === 'ai';
  document.querySelectorAll('#ocrEngineSeg button, #settingsOcrEngine button').forEach((b) => {
    const pending = b.closest('#settingsOcrEngine') ? (window._settingsEngine || (ai ? 'ai' : 'offline')) : (ai ? 'ai' : 'offline');
    b.classList.toggle('on', b.dataset.engine === pending);
  });
  const hint = $('ocrEngineHint');
  if (hint) {
    hint.textContent = ai
      ? (st.geminiApiKey ? 'Ảnh sẽ được gửi tới Google Gemini.' : 'Chưa có khóa API, sẽ dùng offline.')
      : 'Ảnh chỉ xử lý trên máy.';
    hint.className = 'ocr-engine-hint font-vi' + (ai ? ' cloud' : '');
  }
}

async function scanPhoto(file) {
  if (!file) return;
  const st = $('tallyScanStatus'), btn = $('tallyScanBtn');
  $('tallyOcrCandidates').hidden = true;
  btn.disabled = true;
  st.textContent = 'Đang xử lý ảnh…';
  try {
    const opts = ocrOptions();
    const res = await scanReceiptAmountOnly(file, { ...opts, onStatus: (m) => { st.textContent = m; } });
    // Loại tiền chỉ đổi khi người dùng bật "tự đổi loại tiền" (mặc định tắt) và hóa đơn có dấu hiệu rõ ràng
    if (res.currencyChanged) {
      const sel = $('tallyCurrencySelect');
      if (![...sel.options].some((o) => o.value === res.currency)) sel.add(new Option(res.currency, res.currency));
      sel.value = res.currency; trip.currency = res.currency; saveTrip();
    }
    const where = res.cloud ? 'Ảnh đã được gửi tới Google Gemini để đọc.' : 'Ảnh chỉ xử lý trên máy và đã giải phóng khỏi RAM.';
    const notes = res.notes.length ? ` ${res.notes.join(' ')}` : '';
    if (res.amount > 0) {
      $('tallyAmountInput').value = numToField(res.amount); tripPreview();
      ocrChips(res.alternatives, res.currency, res.amount, res.suggestedCurrency);
      st.textContent = `Đã đọc ${tripFmt(res.amount, res.currency)} ${res.currency} (${res.engine}). Hãy đối chiếu với hóa đơn. ${where}${notes}`;
    } else {
      ocrChips([], res.currency, 0, res.suggestedCurrency);
      st.textContent = `Không thấy rõ số tổng (${res.engine}). Hãy nhập tay. ${where}${notes}`;
    }
  } catch (err) {
    st.textContent = err.message || 'Không quét được hóa đơn.';
  } finally {
    btn.disabled = false;
    $('tallyPhotoInput').value = '';
  }
}

function tripCsv() {
  if (!trip.entries.length) return showToast('Chưa có dữ liệu để xuất CSV');
  const rows = [['STT', 'Thoi_gian', 'So_tien_goc', 'Loai_tien_te', 'VND_luc_nhap', 'VND_theo_ty_gia_hien_tai', 'Nguon_luc_nhap']];
  let a = 0, b = 0;
  [...trip.entries].reverse().forEach((e, i) => {
    const cur = Math.round(e.amount * tripRate(e.currency));
    a += e.vnd || 0; b += cur;
    rows.push([i + 1, `"${e.t}"`, e.amount, e.currency, e.vnd || 0, cur, `"${(e.bank || '').replace(/"/g, '')} ${e.basis === 'sell' ? 'ban ra' : 'mua vao'}"`]);
  });
  rows.push(['', 'TONG_CONG_VND', '', '', a, b, '']);
  const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((r) => r.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' }));
  const el = document.createElement('a');
  el.href = url; el.download = `Kansan-Recap-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Đã tải file CSV tổng kết chuyến đi');
}

function tripCopy() {
  if (!trip.entries.length) return showToast('Chưa có khoản chi nào để sao chép');
  const lines = ['KANSAN · RECAP', `Tỷ giá: ${tripSourceLabel()} (chưa gồm phí giao dịch)`];
  let sum = 0;
  [...trip.entries].reverse().forEach((e, i) => {
    const v = e.amount * tripRate(e.currency); sum += v;
    lines.push(`${i + 1}. ${tripFmt(e.amount, e.currency)} ${e.currency} ≈ ${tripVnd(v)} (${e.t})`);
  });
  lines.push(`Tổng ước tính: ${tripVnd(sum)}`);
  if (navigator.clipboard) navigator.clipboard.writeText(lines.join('\n')).then(() => showToast('Đã sao chép bảng tổng kết'));
}

function onRatesUpdated(d) {
  renderKonbini(); renderRateWarn(); renderTally(); renderOcrEngineUi();
}

document.addEventListener('DOMContentLoaded', () => {
  try { Object.assign(trip, JSON.parse(localStorage.getItem(TRIP_KEY) || '{}')); } catch {}
  if (!Array.isArray(trip.entries)) trip.entries = [];
  if (trip.basis !== 'buy') trip.basis = 'sell';
  renderTally();
  $('tallyScanBtn').addEventListener('click', () => $('tallyPhotoInput').click());
  $('tallyPhotoInput').addEventListener('change', (e) => scanPhoto(e.target.files[0]));
  $('tallyAmountInput').addEventListener('input', tripPreview);
  $('tallyAmountInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addEntry($('tallyAmountInput').value, $('tallyCurrencySelect').value); });
  { const sel = $('tallyCurrencySelect');
    if (![...sel.options].some((o) => o.value === trip.currency)) sel.add(new Option(trip.currency, trip.currency));
    sel.value = trip.currency; }
  $('tallyCurrencySelect').addEventListener('change', () => { trip.currency = $('tallyCurrencySelect').value; saveTrip(); tripPreview(); });
  $('ocrEngineSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-engine]'); if (!b) return;
    state.settings.ocrEngine = b.dataset.engine; saveSettings(); renderOcrEngineUi();
    if (b.dataset.engine === 'ai' && !state.settings.geminiApiKey) showToast('Chưa có khóa Gemini: mở Cài đặt → Đọc hóa đơn để nhập');
  });
  $('ocrSettingsLink').addEventListener('click', () => $('openSettingsBtn').click());
  renderOcrEngineUi();
  $('tallyAddBtn').addEventListener('click', () => addEntry($('tallyAmountInput').value, $('tallyCurrencySelect').value));
  $('tallyOcrCandidates').addEventListener('click', (e) => {
    const b = e.target.closest('.ocr-chip'); if (!b) return;
    if (b.dataset.cur) {
      const sel = $('tallyCurrencySelect');
      if (![...sel.options].some((o) => o.value === b.dataset.cur)) sel.add(new Option(b.dataset.cur, b.dataset.cur));
      sel.value = b.dataset.cur; trip.currency = sel.value; saveTrip(); tripPreview(); b.remove();
      return;
    }
    $('tallyAmountInput').value = numToField(Number(b.dataset.val)); tripPreview();
    $('tallyOcrCandidates').querySelectorAll('.ocr-chip').forEach((x) => x.classList.toggle('active', x === b));
  });
  $('tallyList').addEventListener('click', (e) => {
    const del = e.target.closest('.tally-del-btn'), row = e.target.closest('.tally-row');
    if (del && row) { trip.entries = trip.entries.filter((x) => x.id !== row.dataset.id); saveTrip(); renderTally(); }
  });
  $('tripBasis').addEventListener('click', (e) => { const b = e.target.closest('[data-basis]'); if (b) { trip.basis = b.dataset.basis === 'buy' ? 'buy' : 'sell'; saveTrip(); renderTally(); } });
  $('tallyExportCsvBtn').addEventListener('click', tripCsv);
  $('tallyCopyBtn').addEventListener('click', tripCopy);
  $('tallyResetBtn').addEventListener('click', () => {
    if (!trip.entries.length) return;
    if (confirm('Xóa toàn bộ danh sách chi tiêu chuyến đi? Hãy xuất CSV trước nếu cần.')) { trip.entries = []; saveTrip(); renderTally(); showToast('Đã xóa Recap'); }
  });
});
