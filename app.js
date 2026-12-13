const $ = (id) => document.getElementById(id);

const DEFAULT_SETTINGS = {
  bank: 'vpbank',
  rateType: 'transfer',
  fromCurrency: 'USD',
  toCurrency: 'VND',
  corsProxy: '',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  ocrEngine: 'offline',     // 'offline' (mặc định, ảnh ở lại máy) | 'ai' (gửi ảnh tới Gemini)
  aiFallback: true,
  autoCurrency: false
};

let state = {
  settings: { ...DEFAULT_SETTINGS },
  customBanks: [],
  rateData: null,
  expandedKey: null, // Only one row expanded at a time ("đóng lại bấm vào 2 hiện ra...")
};

/**
 * Generates the exact benchmark ladder requested:
 * - 1, 2, 3, 4, 5, 6, 7, 8, 9
 * - 10, 20, 30, 40, 50, 60, 70, 80, 90
 * - 100, 200, 300, 400, 500, 600, 700, 800, 900
 * - 1,000, 2,000, ..., 9,000
 * - 10,000, 20,000, ..., 90,000
 * - 100,000 (100K cap)
 *
 * Sub-steps when clicking a row (step = base / 10):
 * - Row 1..9: step = 0.1 -> 1.1, 1.2, ..., 1.9
 * - Row 10..90: step = 1 -> 11, 12, ..., 19
 * - Row 100..900: step = 10 -> 110, 120, ..., 190
 * - Row 1,000..9,000: step = 100 -> 1,100, 1,200, ..., 1,900
 * - Row 10,000..90,000: step = 1,000 -> 11,000, 12,000, ..., 19,000
 * - Row 100,000: ceiling cap (no sub-steps beyond 100K)
 */
function buildBenchmarkLadder() {
  const items = [];
  const decades = [1, 10, 100, 1000, 10000];
  for (const base of decades) {
    const subStep = base / 10;
    for (let mult = 1; mult <= 9; mult++) {
      const value = base * mult;
      const children = [];
      for (let k = 1; k <= 9; k++) {
        const childVal = Number((value + k * subStep).toFixed(4));
        children.push(childVal);
      }
      items.push({
        key: String(value),
        value,
        children
      });
    }
  }
  // Final cap 100K
  items.push({
    key: '100000',
    value: 100000,
    children: []
  });
  return items;
}

const BENCHMARK_LADDER = buildBenchmarkLadder();

function formatNumber(val, currencyCode) {
  if (!isFinite(val)) return '—';
  if (currencyCode === 'VND' || currencyCode === 'JPY' || currencyCode === 'KRW' || currencyCode === 'IDR') {
    const abs = Math.abs(val);
    if (abs > 0 && abs < 1) {
      return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(val);
    }
    if (abs < 100) {
      return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(val);
    }
    return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Math.round(val));
  }
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs < 0.01) return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 }).format(val);
  if (abs < 1) return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(val);
  return new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(val);
}

function formatLadderSourceAmount(val) {
  if (val === 100000) return '100.000 (100K)';
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(val);
}

function loadStorage() {
  try {
    const savedSettings = JSON.parse(localStorage.getItem('kansan_pwa_settings') || 'null');
    if (savedSettings) {
      state.settings = { ...DEFAULT_SETTINGS, ...savedSettings };
    }
    const savedCustom = JSON.parse(localStorage.getItem('kansan_pwa_custom_banks') || '[]');
    if (Array.isArray(savedCustom)) {
      state.customBanks = savedCustom;
    }
  } catch {}
}

function saveSettings() {
  localStorage.setItem('kansan_pwa_settings', JSON.stringify(state.settings));
}

function saveCustomBanks() {
  localStorage.setItem('kansan_pwa_custom_banks', JSON.stringify(state.customBanks));
}

function showToast(msg) {
  const el = $('copyToast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 1600);
}

function populateBankSelectors() {
  const selectors = [$('quickBank'), $('settingsBank')];
  for (const sel of selectors) {
    if (!sel) continue;
    [...sel.options].forEach((opt) => {
      if (opt.dataset.custom === '1') opt.remove();
    });
    for (const [id, cfg] of Object.entries(BANKS)) {
      if (![...sel.options].some((o) => o.value === id)) sel.add(new Option(cfg.name, id), sel.options[sel.options.length - 1]);
    }
    for (const item of state.customBanks) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.name;
      opt.dataset.custom = '1';
      sel.appendChild(opt);
    }
    sel.value = state.settings.bank;
  }
  if ($('quickRateType')) $('quickRateType').value = state.settings.rateType;
  if ($('settingsRateType')) $('settingsRateType').value = state.settings.rateType;
}

function fillSettingsFields() {
  $('corsProxyInput').value = state.settings.corsProxy || '';
  $('geminiApiKeyInput').value = state.settings.geminiApiKey || '';
  $('geminiModelInput').value = state.settings.geminiModel || '';
  $('aiFallbackChk').checked = state.settings.aiFallback !== false;
  $('autoCurrencyChk').checked = !!state.settings.autoCurrency;
  window._settingsEngine = state.settings.ocrEngine === 'ai' ? 'ai' : 'offline';
  $('geminiTestStatus').textContent = '';
  renderOcrEngineUi();
}

function populateCurrencySelectors() {
  const availableCodes = new Set(['VND', 'USD', 'EUR', 'JPY', 'GBP', 'CNY', 'KRW', 'THB', 'SGD', 'AUD', 'CAD', 'CHF', 'HKD', 'TWD']);
  if (state.rateData?.ratesVndPerUnit) {
    Object.keys(state.rateData.ratesVndPerUnit).forEach((c) => {
      if (CURRENCY_META[c]) availableCodes.add(c);
    });
  }

  const ordered = ['USD', 'VND', 'EUR', 'JPY', 'GBP', 'CNY', 'KRW', 'THB', 'SGD', 'AUD', 'CAD', 'CHF', 'HKD', 'TWD']
    .filter((c) => availableCodes.has(c));

  const fromSel = $('fromCurrency');
  const toSel = $('toCurrency');
  fromSel.innerHTML = '';
  toSel.innerHTML = '';

  for (const code of ordered) {
    const meta = CURRENCY_META[code] || { name: code };
    const label = meta.symbol && meta.symbol !== code ? `${code} · ${meta.symbol}` : code; // ngắn để không bị cắt trên điện thoại
    fromSel.add(new Option(label, code));
    toSel.add(new Option(label, code));
  }

  if (!ordered.includes(state.settings.fromCurrency)) state.settings.fromCurrency = 'USD';
  if (!ordered.includes(state.settings.toCurrency)) state.settings.toCurrency = 'VND';

  fromSel.value = state.settings.fromCurrency;
  toSel.value = state.settings.toCurrency;
  updateUnitLabels();
}

function updateUnitLabels() {
  const { fromCurrency, toCurrency } = state.settings;
  $('calcFromTag').textContent = fromCurrency;
  $('calcToTag').textContent = toCurrency;
  $('colLeftHeader').innerHTML = `Đơn vị gốc (<span class="font-latin">${fromCurrency}</span>)`;
  $('colRightHeader').innerHTML = `Quy đổi (<span class="font-latin">${toCurrency}</span>)`;

  if (state.rateData?.ratesVndPerUnit) {
    const oneUnit = convertAmount(1, fromCurrency, toCurrency, state.rateData.ratesVndPerUnit);
    $('unitRateBadge').textContent = `1 ${fromCurrency} = ${formatNumber(oneUnit, toCurrency)} ${toCurrency}`;
  }
}

function recalculateCustomInputs(source = 'from') {
  if (!state.rateData?.ratesVndPerUnit) return;
  const { fromCurrency, toCurrency } = state.settings;
  if (source === 'from') {
    const raw = parseViField($('customFromInput').value);
    if (isNaN(raw) || $('customFromInput').value === '') {
      $('customToInput').value = '';
      return;
    }
    const converted = convertAmount(raw, fromCurrency, toCurrency, state.rateData.ratesVndPerUnit);
    $('customToInput').value = formatNumber(converted, toCurrency);
  } else {
    const raw = parseViField($('customToInput').value);
    if (isNaN(raw) || $('customToInput').value === '') {
      $('customFromInput').value = '';
      return;
    }
    const reversed = convertAmount(raw, toCurrency, fromCurrency, state.rateData.ratesVndPerUnit);
    $('customFromInput').value = formatNumber(reversed, fromCurrency);
  }
}

function renderParallelTable() {
  const container = $('rateRows');
  if (!state.rateData?.ratesVndPerUnit) {
    container.innerHTML = '';
    return;
  }

  const { fromCurrency, toCurrency } = state.settings;
  const rates = state.rateData.ratesVndPerUnit;

  const html = BENCHMARK_LADDER.map((item) => {
    const isExpanded = state.expandedKey === item.key;
    const hasChildren = item.children.length > 0;
    const mainConverted = convertAmount(item.value, fromCurrency, toCurrency, rates);
    const mainFormatted = formatNumber(mainConverted, toCurrency);

    const subRowsHtml = hasChildren
      ? `<div class="sub-rows">
          ${item.children
            .map((childVal) => {
              const childConv = convertAmount(childVal, fromCurrency, toCurrency, rates);
              const childConvFmt = formatNumber(childConv, toCurrency);
              const childSrcFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(childVal);
              return `<div class="sub-row" data-copy="${childSrcFmt} ${fromCurrency} = ${childConvFmt} ${toCurrency}" title="Bấm để sao chép">
                <div class="sub-left">${childSrcFmt} <span class="unit-sub">${fromCurrency}</span></div>
                <div class="sub-right">${childConvFmt} <span class="unit-sub">${toCurrency}</span></div>
              </div>`;
            })
            .join('')}
        </div>`
      : '';

    return `<div class="row-group ${isExpanded ? 'expanded' : ''}" data-key="${item.key}">
      <div class="rate-row ${isExpanded ? 'active' : ''} ${hasChildren ? '' : 'no-expand'}" role="button" tabindex="0" aria-expanded="${isExpanded}">
        <div class="col-left">
          <span class="chevron" aria-hidden="true">▸</span>
          <span>${formatLadderSourceAmount(item.value)} <span class="unit-sub">${fromCurrency}</span></span>
        </div>
        <div class="col-right">
          ${mainFormatted} <span class="unit-sub">${toCurrency}</span>
        </div>
      </div>
      ${subRowsHtml}
    </div>`;
  }).join('');

  container.innerHTML = html;
}

function toggleRowExpand(key) {
  const item = BENCHMARK_LADDER.find((x) => x.key === key);
  if (!item || !item.children.length) return;
  // Close previously expanded row automatically and open the clicked one (or collapse if clicking the same row)
  state.expandedKey = state.expandedKey === key ? null : key;
  renderParallelTable();
}

function renderCustomSourcesList() {
  const list = $('customSourcesList');
  list.innerHTML = '';
  if (!state.customBanks.length) {
    list.innerHTML = '<div class="note">Chưa có nguồn ngân hàng tùy chỉnh nào.</div>';
    return;
  }
  for (const item of state.customBanks) {
    const row = document.createElement('div');
    row.className = 'source-item';
    row.innerHTML = `<div><strong class="font-latin">${escapeHtml(item.name)}</strong><small class="font-latin">${escapeHtml(item.url)}</small></div>`;
    const btn = document.createElement('button');
    btn.className = 'danger';
    btn.textContent = 'Xóa';
    btn.addEventListener('click', () => {
      state.customBanks = state.customBanks.filter((x) => x.id !== item.id);
      saveCustomBanks();
      if (state.settings.bank === item.id) {
        state.settings.bank = 'vpbank';
        saveSettings();
      }
      populateBankSelectors();
      renderCustomSourcesList();
      refreshRates(true);
    });
    row.appendChild(btn);
    list.appendChild(row);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function refreshRates(force = false) {
  $('statusText').className = '';
  $('statusText').textContent = 'Đang tải tỷ giá…';
  $('refreshBtn').disabled = true;

  try {
    const data = await fetchBankOrReferenceRates({
      bank: state.settings.bank,
      rateType: state.settings.rateType,
      customBanks: state.customBanks,
      corsProxy: state.settings.corsProxy,
      force
    });

    state.rateData = data;
    populateCurrencySelectors();
    updateUnitLabels();
    recalculateCustomInputs('from');
    renderParallelTable();
    if (typeof onRatesUpdated === 'function') onRatesUpdated(data);

    const timeStr = new Date(data.fetchedAt).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit'
    });
    $('updatedText').textContent = `Cập nhật: ${timeStr}`;
    $('statusText').textContent = data.note || `${data.bankName} · ${data.cached ? 'Từ bộ nhớ đệm' : 'Đã cập nhật trực tiếp'}`;
  } catch (err) {
    $('statusText').className = 'error';
    $('statusText').textContent = err.message || 'Không lấy được tỷ giá.';
  } finally {
    $('refreshBtn').disabled = false;
  }
}

function swapCurrencies() {
  const prevFrom = state.settings.fromCurrency;
  state.settings.fromCurrency = state.settings.toCurrency;
  state.settings.toCurrency = prevFrom;
  saveSettings();

  $('fromCurrency').value = state.settings.fromCurrency;
  $('toCurrency').value = state.settings.toCurrency;
  updateUnitLabels();
  recalculateCustomInputs('from');
  renderParallelTable();
}

function initEvents() {
  // Currency pair selectors
  $('fromCurrency').addEventListener('change', (e) => {
    state.settings.fromCurrency = e.target.value;
    saveSettings();
    updateUnitLabels();
    recalculateCustomInputs('from');
    renderParallelTable();
  });

  $('toCurrency').addEventListener('change', (e) => {
    state.settings.toCurrency = e.target.value;
    saveSettings();
    updateUnitLabels();
    recalculateCustomInputs('from');
    renderParallelTable();
  });

  $('tableSwapBtn').addEventListener('click', swapCurrencies);
  $('calcSwapBtn').addEventListener('click', swapCurrencies);

  // Custom amount inputs (two-way live calculation)
  // Ô số tự nhập là type=text: tự chèn dấu "." ngăn nghìn và "," thập phân khi gõ (xem formatNumField trong rates.js).
  document.querySelectorAll('input[data-num]').forEach((el) => {
    el.addEventListener('beforeinput', () => {
      if (el.value !== el._last) el._dotDec = false;       // giá trị do mã ghi vào, không phải do gõ
      el._prev = el.value;
    });
    el.addEventListener('input', (e) => {
      const r = formatNumField(el.value, el.selectionStart, e.data, e.inputType, el._prev || '', !!el._dotDec);
      el._dotDec = r.dotDec;
      if (r.text !== el.value) { el.value = r.text; try { el.setSelectionRange(r.caret, r.caret); } catch {} }
      el._last = el.value;
    });
  });
  $('customFromInput').addEventListener('input', () => recalculateCustomInputs('from'));
  $('customToInput').addEventListener('input', () => recalculateCustomInputs('to'));

  // Quick bank & rateType selectors
  $('quickBank').addEventListener('change', (e) => {
    state.settings.bank = e.target.value;
    saveSettings();
    populateBankSelectors();
    refreshRates(false);
  });

  $('quickRateType').addEventListener('change', (e) => {
    state.settings.rateType = e.target.value;
    saveSettings();
    populateBankSelectors();
    refreshRates(false);
  });

  $('refreshBtn').addEventListener('click', () => refreshRates(true));

  // Table row click (accordion expand/collapse) & sub-row click-to-copy
  $('rateRows').addEventListener('click', (e) => {
    const subRow = e.target.closest('.sub-row');
    if (subRow) {
      const text = subRow.dataset.copy;
      if (text && navigator.clipboard) {
        navigator.clipboard.writeText(text).then(() => showToast(`Đã sao chép: ${text}`));
      }
      return;
    }

    const row = e.target.closest('.rate-row');
    if (row) {
      const group = row.closest('.row-group');
      if (group?.dataset.key) {
        toggleRowExpand(group.dataset.key);
      }
    }
  });

  $('rateRows').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const row = e.target.closest('.rate-row');
      if (row) {
        e.preventDefault();
        const group = row.closest('.row-group');
        if (group?.dataset.key) toggleRowExpand(group.dataset.key);
      }
    }
  });

  // Settings modal
  $('openSettingsBtn').addEventListener('click', () => {
    populateBankSelectors();
    fillSettingsFields();
    renderCustomSourcesList();
    $('settingsModal').classList.add('open');
  });

  $('closeSettingsBtn').addEventListener('click', () => {
    $('settingsModal').classList.remove('open');
  });

  $('settingsModal').addEventListener('click', (e) => {
    if (e.target === $('settingsModal')) {
      $('settingsModal').classList.remove('open');
    }
  });

  $('saveSettingsBtn').addEventListener('click', () => {
    state.settings.bank = $('settingsBank').value;
    state.settings.rateType = $('settingsRateType').value;
    state.settings.corsProxy = $('corsProxyInput').value.trim();
    state.settings.geminiApiKey = $('geminiApiKeyInput').value.trim();
    state.settings.geminiModel = $('geminiModelInput').value.trim() || DEFAULT_SETTINGS.geminiModel;
    state.settings.ocrEngine = window._settingsEngine === 'ai' ? 'ai' : 'offline';
    state.settings.aiFallback = $('aiFallbackChk').checked;
    state.settings.autoCurrency = $('autoCurrencyChk').checked;
    saveSettings();
    populateBankSelectors();
    renderOcrEngineUi();
    $('settingsSavedStatus').textContent = 'Đã lưu thay đổi';
    setTimeout(() => {
      $('settingsSavedStatus').textContent = '';
    }, 1800);
    refreshRates(true);
  });

  $('settingsOcrEngine').addEventListener('click', (e) => {
    const b = e.target.closest('[data-engine]'); if (!b) return;
    window._settingsEngine = b.dataset.engine; renderOcrEngineUi();
  });
  $('testGeminiBtn').addEventListener('click', async () => {
    const out = $('geminiTestStatus'), btn = $('testGeminiBtn');
    btn.disabled = true; out.className = 'font-vi'; out.textContent = 'Đang kiểm tra…';
    try {
      const name = await testGeminiKey($('geminiApiKeyInput').value.trim(), $('geminiModelInput').value.trim() || DEFAULT_SETTINGS.geminiModel);
      out.className = 'font-vi ok'; out.textContent = `Khóa hợp lệ, model sẵn sàng: ${name}`;
    } catch (err) { out.className = 'font-vi fail'; out.textContent = err.message; }
    btn.disabled = false;
  });

  $('addSourceBtn').addEventListener('click', () => {
    const name = $('sourceNameInput').value.trim();
    const rawUrl = $('sourceUrlInput').value.trim();
    $('addSourceStatus').textContent = '';

    if (!name || !rawUrl) {
      $('addSourceStatus').textContent = 'Vui lòng nhập tên ngân hàng và địa chỉ HTTPS.';
      return;
    }
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      $('addSourceStatus').textContent = 'Địa chỉ website không hợp lệ.';
      return;
    }
    if (parsed.protocol !== 'https:') {
      $('addSourceStatus').textContent = 'Chỉ hỗ trợ địa chỉ HTTPS.';
      return;
    }

    const id = 'custom_' + Date.now().toString(36);
    let api = '';
    const rawApi = $('sourceApiInput').value.trim();
    if (rawApi) {
      try { const u = new URL(rawApi); if (u.protocol !== 'https:') throw 0; api = u.href; } catch { $('addSourceStatus').textContent = 'Địa chỉ API phải là HTTPS hợp lệ.'; return; }
    }
    state.customBanks.push({ id, name, url: parsed.href, api });
    saveCustomBanks();

    state.settings.bank = id;
    saveSettings();

    $('sourceNameInput').value = '';
    $('sourceUrlInput').value = '';
    $('sourceApiInput').value = '';
    populateBankSelectors();
    renderCustomSourcesList();
    $('addSourceStatus').textContent = 'Đã thêm nguồn mới.';
    refreshRates(true);
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', () => {
  loadStorage();
  populateBankSelectors();
  populateCurrencySelectors();
  initEvents();
  registerServiceWorker();
  refreshRates(false);
});
