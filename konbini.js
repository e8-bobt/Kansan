/* Kansan · Konbini mode (hợp nhất) + kiểm tra nguồn + nhãn nguồn dữ liệu */

// Mốc giá cửa hàng tiện lợi / chi tiêu vặt phổ biến. Tên món và mức giá chỉ là GỢI Ý để dễ hình dung, không phải bảng giá chính thức.
// Mỗi món: [giá (tiền tệ địa phương), emoji, tên, ghi chú]
const KONBINI = {
  US: { name: 'Mỹ', cur: 'USD', store: '7-Eleven · CVS · Walgreens · Trader Joe’s',
        tax: 'Giá niêm yết ở Mỹ thường chưa gồm thuế bang (sales tax khoảng 6–10%).',
        items: [[2, '💧', 'Nước suối chai lớn / nước ngọt lon', 'Kệ đồ uống lạnh'],
                [4, '☕', 'Cà phê pha sẵn / donut / snack', 'Bữa sáng nhanh'],
                [7, '🌭', 'Hotdog + nước ngọt / sandwich', 'Combo ăn nhanh ở 7-Eleven'],
                [12, '🥗', 'Hộp salad / suất ăn trưa đóng hộp', 'CVS, Trader Joe’s'],
                [18, '🍔', 'Combo burger + khoai tây', 'Ăn nhanh ngoài phố (chưa tip)'],
                [100, '💵', 'Tờ 100 USD', 'Mệnh giá lớn, ngân sách ăn chơi cả ngày']] },
  JP: { name: 'Nhật', cur: 'JPY', store: '7-Eleven · FamilyMart · Lawson',
        tax: 'Giá niêm yết ở konbini thường đã gồm thuế tiêu dùng 8–10%.',
        items: [[120, '💧', 'Nước suối 550ml / trà xanh đóng chai', 'Kệ nước, máy bán hàng tự động'],
                [160, '🍙', 'Onigiri cá hồi / cá ngừ', 'Bữa sáng gọn nhẹ'],
                [240, '🍗', 'Gà rán Famichiki / Karaage-kun', 'Quầy đồ nóng cạnh thu ngân'],
                [350, '🥪', 'Sandwich trứng / bánh ngọt', 'Kệ đồ ăn nguội'],
                [550, '🍱', 'Bento / mì ăn liền', 'Bữa trưa tiêu chuẩn'],
                [1000, '🍜', 'Combo bento + đồ uống / 1 tô ramen bình dân', 'Mức ăn ngoài cơ bản'],
                [10000, '💴', 'Tờ ¥10.000', 'Mua sắm tax-free thường tính từ ¥5.500 (đã gồm thuế)']] },
  DE: { name: 'Đức', cur: 'EUR', store: 'REWE To Go · Edeka · Lidl · DM · Späti',
        tax: 'Áp dụng chung cho Đức, Áo, Hà Lan, Bỉ. Giá đã gồm VAT; chai nhựa có tiền cọc Pfand €0,25.',
        items: [[1.5, '🥨', 'Pretzel / nước suối 1,5L', 'Quầy bánh, siêu thị'],
                [3, '☕', 'Cà phê mang đi / Currywurst', 'Quầy ăn nhanh ga tàu'],
                [5.5, '🥙', 'Döner kebab / sandwich cỡ lớn', 'Món đường phố quốc dân'],
                [15, '🍺', 'Bữa tối bình dân + bia tươi 0,5L', 'Quán bia địa phương'],
                [25, '🧴', 'Giỏ đồ dùng cá nhân tại DM', 'Drugstore phổ biến nhất Đức'],
                [100, '💶', 'Tờ 100 EUR', 'Ngân sách ăn uống, vé tham quan, đi lại 1 ngày']] },
  IT: { name: 'Ý', cur: 'EUR', store: 'Bar · Tabacchi · Carrefour Express · Coop',
        tax: 'Giá đã gồm thuế. Uống espresso đứng ở quầy bar rẻ hơn ngồi bàn.',
        items: [[1.5, '☕', 'Espresso đứng quầy bar', 'Thói quen cà phê sáng của người Ý'],
                [3.5, '🍨', 'Gelato 2 vị / chai nước + bánh ngọt', 'Quán kem, cửa hàng tiện lợi'],
                [6, '🍕', 'Pizza al taglio (cắt lát lớn)', 'Bữa trưa dạo phố'],
                [12, '🍝', 'Một phần pasta bình dân', 'Quán địa phương gần điểm tham quan'],
                [35, '🍷', 'Bữa tối 2 món + ly vang', 'Trattoria'],
                [100, '💶', 'Tờ 100 EUR', 'Ngưỡng hoàn thuế tax-free ở nhiều nước EU']] },
  ES: { name: 'Tây Ban Nha', cur: 'EUR', store: 'Mercadona · Carrefour Express · Día',
        tax: 'Giá đã gồm IVA. Nhiều quán có "menú del día" cho bữa trưa trọn gói.',
        items: [[1.5, '☕', 'Café con leche / bánh ngọt quầy bar', 'Bữa sáng bản địa'],
                [3.5, '🥤', 'Chai nước + bánh ngọt / kem', 'Cửa hàng tiện lợi'],
                [6, '🥖', 'Bocadillo', 'Bữa trưa nhanh gọn'],
                [12, '🥘', 'Menú del día (bữa trưa trọn gói)', 'Quán địa phương'],
                [35, '🍷', 'Tapas + vang', 'Tapas bar'],
                [100, '💶', 'Tờ 100 EUR', 'Mua sắm, hoàn thuế tax-free']] },
  FR: { name: 'Pháp', cur: 'EUR', store: 'Carrefour City · Monoprix · Franprix',
        tax: 'Giá đã gồm TVA. Boulangerie (tiệm bánh mì) là "konbini" thực tế của người Pháp.',
        items: [[1.5, '🥐', 'Croissant / bánh mì baguette', 'Boulangerie'],
                [3.5, '☕', 'Cà phê / nước + bánh ngọt', 'Quầy bar, cửa hàng tiện lợi'],
                [6, '🥪', 'Sandwich jambon-beurre', 'Bữa trưa nhanh gọn'],
                [14, '🍽️', 'Plat du jour bình dân', 'Quán địa phương'],
                [35, '🍷', 'Bữa tối 2 món + ly vang', 'Bistro'],
                [100, '💶', 'Tờ 100 EUR', 'Mua sắm, hoàn thuế tax-free']] },
  GB: { name: 'Anh', cur: 'GBP', store: 'Tesco Express · Sainsbury’s Local · Boots · Pret',
        tax: 'Giá đã gồm VAT. London thường đắt hơn các thành phố khác khoảng 15–20%.',
        items: [[1.5, '💧', 'Nước suối / sữa tươi / chuối lẻ', 'Tesco Express, Sainsbury’s'],
                [4, '🥪', 'Meal Deal (sandwich + snack + nước)', 'Combo tiết kiệm nhất ở siêu thị Anh'],
                [4.5, '☕', 'Flat white / cappuccino', 'Chuỗi cà phê góc phố'],
                [15, '🐟', 'Fish & chips / bữa pub bình dân', 'Món truyền thống'],
                [100, '💷', 'Tờ 100 GBP', 'Chi tiêu trọn ngày ở London']] },
  KR: { name: 'Hàn', cur: 'KRW', store: 'CU · GS25 · 7-Eleven · Olive Young',
        tax: 'Thanh toán bằng thẻ quốc tế hoặc T-money tiện ở hầu hết cửa hàng tiện lợi.',
        items: [[1200, '🍌', 'Sữa chuối Binggrae / nước suối 500ml', 'Đồ uống biểu tượng ở CU, GS25'],
                [1500, '🍙', 'Cơm nắm tam giác', 'Ăn sáng siêu nhanh'],
                [2500, '☕', 'Ice americano túi đá + ly đá', 'Combo giải nhiệt'],
                [4500, '🍜', 'Mì ly + xúc xích / trứng luộc', 'Ăn tại quầy nước nóng của cửa hàng'],
                [9000, '🍲', 'Kimbap + tteokbokki / bibimbap', 'Quán bình dân'],
                [30000, '💄', 'Giỏ mặt nạ, mỹ phẩm ở Olive Young', 'Hoàn thuế tại quầy thường từ ₩15.000'],
                [50000, '💵', 'Tờ ₩50.000', 'Mệnh giá lớn nhất']] },
  TH: { name: 'Thái', cur: 'THB', store: '7-Eleven · Tops Daily · Big C',
        tax: '7-Eleven ở Thái có mặt khắp nơi và hâm nóng đồ ăn tại chỗ.',
        items: [[15, '💧', 'Nước suối 600ml / trà sữa đóng chai', 'Kệ đồ uống 7-Eleven'],
                [32, '🥪', 'Bánh mì nướng phô mai xúc xích (toastie)', 'Nhân viên ép nóng tại chỗ'],
                [45, '🍱', 'Cơm hộp pad kra pao / cơm gà teriyaki', 'Bữa nóng giá bình dân'],
                [65, '🍜', 'Pad Thai / mì thuyền ngoài phố', 'Quán địa phương, chợ đêm'],
                [120, '🥭', 'Trà sữa + xôi xoài', 'Ăn vặt chiều'],
                [1000, '💵', 'Tờ 1.000 THB', 'Ăn uống và mua sắm vặt cả ngày']] }
};

// Chuỗi thuần tiếng Anh (không có dấu tiếng Việt) dùng Hammersmith One, còn lại dùng Be Vietnam Pro.
const fontFor = (s) => (/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(s) ? 'font-vi' : 'font-latin');
const KB_KEY = 'kansan_pwa_konbini';
const kb = { country: 'JP', basis: 'sell', round: true, target: 'VND', mode: 'table', qty: {} };

const nf = (v, d = 0) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: d }).format(v);
const kbCur = (c, v) => (c === 'JPY' || c === 'KRW' ? nf(v, 0) : nf(v, Number.isInteger(v) ? 0 : 2));
function kbRound(v) {
  const s = v >= 200000 ? 5000 : v >= 10000 ? 1000 : 100; // khớp với cách đọc "~ N nghìn đồng"
  return Math.round(v / s) * s;
}
function kbRate(cur) {
  if (cur === 'VND') return 1;
  const r = state.rateData?.ratesVndPerUnit?.[cur];
  return r ? (kb.basis === 'sell' ? r.sell : r.buy) : 0;
}
// tiền địa phương → tiền đích (qua VND, cùng một chiều mua/bán)
function kbConvert(amount, cur, target) {
  const a = kbRate(cur), b = kbRate(target);
  return a && b ? (amount * a) / b : NaN;
}
function kbMoney(v, target) {
  if (!isFinite(v)) return '—';
  return target === 'VND' ? (kb.round ? '≈ ' + nf(kbRound(v)) : nf(Math.round(v))) : formatNumber(v, target);
}
function lazyHint(vnd) {
  if (!isFinite(vnd) || vnd < 1000) return '';
  return vnd >= 1e6 ? `~ ${(vnd / 1e6).toFixed(2).replace('.', ',')} triệu đồng` : `~ ${Math.round(vnd / 1000)} nghìn đồng`;
}
const kbQty = () => (kb.qty[kb.country] ||= {});

function lineData(i) {
  const c = KONBINI[kb.country], [price] = c.items[i];
  const q = Number(kbQty()[i] || 0), n = q || 1;
  const local = Number((price * n).toFixed(2)), conv = kbConvert(local, c.cur, kb.target);
  return { q, local, conv, price,
    priceHtml: q > 1 ? `${kbCur(c.cur, local)}<i>${c.cur} (${q} × ${kbCur(c.cur, price)})</i>` : `${kbCur(c.cur, price)}<i>${c.cur}</i>`,
    convHtml: `${kbMoney(conv, kb.target)}<i>${kb.target}</i>`,
    hint: kb.target === 'VND' ? lazyHint(conv) : '' };
}

function renderTotal() {
  const c = KONBINI[kb.country];
  let n = 0, kinds = 0, local = 0;
  c.items.forEach(([p], i) => { const q = Number(kbQty()[i] || 0); if (q) { n += q; kinds++; local += p * q; } });
  local = Number(local.toFixed(2));
  const conv = kbConvert(local, c.cur, kb.target);
  $('kbTotalCount').textContent = n ? `Đã chọn ${n} món (${kinds} loại)` : 'Chưa chọn món nào · kéo thanh trượt hoặc bấm +';
  $('kbTotalLocal').textContent = `${kbCur(c.cur, local)} ${c.cur}`;
  $('kbTotalConv').textContent = `${kbMoney(conv, kb.target)} ${kb.target}`;
  $('kbTotalHint').textContent = kb.target === 'VND' ? lazyHint(conv) : '';
  $('kbReset').disabled = !n;
  $('kbTotal').classList.toggle('has', n > 0);
}

function paintRow(i) {
  const card = document.querySelector(`.kb-item[data-idx="${i}"]`); if (!card) return;
  const d = lineData(i);
  card.classList.toggle('selected', d.q > 0);
  card.querySelector('.kb-price').innerHTML = d.priceHtml;
  card.querySelector('.kb-conv-val').innerHTML = d.convHtml;
  card.querySelector('.kb-conv-hint').textContent = d.hint;
  card.querySelector('.kb-slider').value = d.q;
  card.querySelector('.kb-qty').textContent = `×${d.q}`;
  card.querySelector('.kb-conv').dataset.copy = `${kbCur(KONBINI[kb.country].cur, d.local)} ${KONBINI[kb.country].cur} = ${kbMoney(d.conv, kb.target).replace('≈ ', '')} ${kb.target}`;
}

function setQty(i, q) {
  kbQty()[i] = Math.max(0, Math.min(20, Number(q) || 0));
  paintRow(i); renderTotal(); saveKb();
}

function renderKonbini() {
  if (!document.getElementById('viewKonbini')) return;
  const c = KONBINI[kb.country], rate = kbRate(c.cur);
  const avail = ['VND', 'USD', 'EUR', 'JPY', 'GBP', 'KRW', 'THB', 'CNY', 'SGD'].filter((x) => x === 'VND' || state.rateData?.ratesVndPerUnit?.[x]);
  if (!avail.includes(kb.target)) kb.target = 'VND';
  $('kbTarget').innerHTML = avail.map((x) => `<option value="${x}">${x}</option>`).join('');
  $('kbTarget').value = kb.target;

  $('kbChips').innerHTML = Object.entries(KONBINI).map(([k, v]) =>
    `<button type="button" class="kb-chip ${k === kb.country ? 'on' : ''}" data-country="${k}" aria-pressed="${k === kb.country}">
       <span class="font-latin">${k}</span><small class="font-vi">${v.name}</small></button>`).join('');
  const unit = c.cur === 'JPY' || c.cur === 'KRW' ? 100 : 1;
  $('kbContext').innerHTML = `<div class="font-vi"><strong class="font-latin">${c.store}</strong><span>${c.tax}</span></div>
    <div class="kb-ctx-rate font-latin">${rate ? `${unit} ${c.cur} ≈ ${kbMoney(kbConvert(unit, c.cur, kb.target), kb.target)} ${kb.target}` : '…'} ${warnBadge([c.cur, kb.target])}</div>`;
  document.querySelectorAll('#kbBasis button').forEach((b) => b.classList.toggle('on', b.dataset.basis === kb.basis));
  $('kbRound').checked = kb.round;
  $('kbUnit').textContent = c.cur;

  $('kbItems').innerHTML = c.items.map(([, emoji, name, note], i) => {
    const d = lineData(i);
    return `<div class="kb-item ${d.q ? 'selected' : ''}" data-idx="${i}">
      <div class="kb-top">
        <span class="kb-emoji" aria-hidden="true">${emoji}</span>
        <div class="kb-text"><div class="kb-price font-latin">${d.priceHtml}</div><div class="kb-name ${fontFor(name)}">${escapeHtml(name)}</div><div class="kb-note ${fontFor(note)}">${escapeHtml(note)}</div></div>
        <button type="button" class="kb-conv" data-copy="" title="Bấm để sao chép"><div class="kb-conv-val font-latin">${d.convHtml}</div><div class="kb-conv-hint font-vi">${d.hint}</div></button>
      </div>
      <div class="kb-ctl">
        <button type="button" class="kb-step" data-i="${i}" data-d="-1" aria-label="Giảm">−</button>
        <input class="kb-slider" type="range" min="0" max="20" step="1" value="${d.q}" data-i="${i}" aria-label="Số lượng ${escapeHtml(name)}">
        <button type="button" class="kb-step" data-i="${i}" data-d="1" aria-label="Tăng">+</button>
        <span class="kb-qty font-latin">×${d.q}</span>
      </div></div>`;
  }).join('');
  c.items.forEach((_, i) => paintRow(i));

  const sell = state.rateData?.ratesVndPerUnit?.[c.cur]?.sell;
  $('kbBudget').innerHTML = [500000, 1000000, 2000000, 5000000, 10000000].map((m) =>
    `<div class="kb-bud"><span class="font-latin">${nf(m)}<i>VND</i></span><span class="font-latin">${sell ? kbCur(c.cur, Math.round((m / sell) * 100) / 100) : '—'}<i>${c.cur}</i></span></div>`).join('');
  renderTotal(); kbQuick();
}

function kbQuick() {
  const c = KONBINI[kb.country], v = parseViField($('kbPrice').value);
  const out = isFinite(v) ? kbConvert(v, c.cur, kb.target) : NaN;
  $('kbOut').textContent = isFinite(out) ? `${kbMoney(out, kb.target)} ${kb.target}` : '—';
}

function setMode(m) {
  if (m === 'recap') m = 'tally';
  kb.mode = ['konbini', 'tally'].includes(m) ? m : 'table';
  $('viewTable').hidden = kb.mode !== 'table';
  $('viewKonbini').hidden = kb.mode !== 'konbini';
  $('viewTally').hidden = kb.mode !== 'tally';
  document.querySelectorAll('.mode-tab').forEach((b) => {
    const on = b.dataset.mode === kb.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on);
  });
  saveKb();
  if (kb.mode === 'konbini') renderKonbini();
  if (kb.mode === 'tally' && typeof renderTally === 'function') renderTally();
}

function saveKb() {
  try { localStorage.setItem(KB_KEY, JSON.stringify(kb)); } catch {}
}

// Cảnh báo "!" chỉ hiện khi loại tiền đang xem KHÔNG lấy được tỷ giá trực tiếp từ ngân hàng.
function rateNonDirect(cur) {
  if (!cur || cur === 'VND') return false;
  const d = state.rateData;
  if (!d || d.source === 'market') return false;          // người dùng tự chọn nguồn tham chiếu: không cần cảnh báo
  return d.source !== 'bank' || (d.filled || []).includes(cur);
}
function rateWarnText(codes) {
  const d = state.rateData;
  const list = [...new Set(codes)].filter(rateNonDirect);
  if (!list.length) return '';
  const names = list.join(', ');
  if (d.source === 'offline') return `Đang ngoại tuyến: tỷ giá ${names} chỉ là số ước tính.`;
  if (d.source === 'market-fallback') return `Chưa đọc được tỷ giá ngân hàng: ${names} đang dùng tỷ giá tham chiếu.`;
  return `Ngân hàng không niêm yết ${names}: đang dùng tỷ giá tham chiếu.`;
}
function warnBadge(codes) {
  const t = escapeHtml(rateWarnText(codes));
  return t ? `<button type="button" class="rate-warn" data-warn="${t}" title="${t}" aria-label="${t}">!</button>` : '';
}
function renderRateWarn() {
  const el = $('rateWarn');
  if (!el) return;
  const t = rateWarnText([$('fromCurrency')?.value, $('toCurrency')?.value]);
  el.hidden = !t; el.dataset.warn = t; el.title = t; el.setAttribute('aria-label', t || 'Lưu ý về tỷ giá');
}

const PROBE_TEXT = {
  network: 'Không đọc được. Chưa có proxy hoặc trình duyệt bị chặn (CORS).',
  parse: 'Tải được trang nhưng không thấy bảng tỷ giá (trang dựng bằng JavaScript, cần địa chỉ API).',
  'HTTP 403': 'Bị từ chối: tên miền chưa có trong ALLOW của Worker, hoặc ngân hàng chặn máy chủ Cloudflare.',
  'HTTP 502': 'Proxy chạy nhưng Worker không kết nối được tới trang ngân hàng.'
};
function probeRow(id, title, cls, text, link) {
  let el = document.querySelector(`#probe-${id}`);
  if (!el) { $('checkResults').insertAdjacentHTML('beforeend', `<div class="probe" id="probe-${id}"><strong class="font-latin"></strong><span></span></div>`); el = document.querySelector(`#probe-${id}`); }
  el.className = 'probe ' + cls;
  el.querySelector('strong').textContent = title;
  el.querySelector('strong').className = 'font-latin';
  const span = el.querySelector('span');
  span.textContent = text;
  if (link) {
    const a = document.createElement('a');
    a.href = link; a.target = '_blank'; a.rel = 'noopener'; a.className = 'font-latin'; a.textContent = link; a.style.wordBreak = 'break-all';
    span.append(document.createElement('br'), 'Mở thử trực tiếp: ', a);
  }
}
async function runProbe() {
  const btn = $('checkSourcesBtn');
  btn.disabled = true;
  $('checkResults').innerHTML = '';
  // Dùng đúng địa chỉ đang gõ trong ô CORS Proxy, kể cả khi chưa bấm "Lưu thay đổi".
  const typed = ($('corsProxyInput')?.value || '').trim();
  const proxy = typed;
  if (proxy) {
    probeRow('proxy', 'CORS Proxy', '', 'Đang gọi thử…');
    const p = await pingProxy(proxy);
    if (!p.ok) {
      const why = p.invalid
        ? 'Địa chỉ proxy không hợp lệ. Cần dạng https://…workers.dev/?url='
        : p.reachable
          ? 'Máy chủ có trả lời nhưng thiếu header CORS: Worker đang chạy sai mã (thường là mã mẫu “Hello World”) hoặc chưa Deploy bản proxy/worker.js. Mở Edit code, xóa hết, dán lại toàn bộ proxy/worker.js, bấm Deploy.'
          : 'Không kết nối được tới địa chỉ này: sai tên miền (NXDOMAIN), DNS/nhà mạng chặn, hoặc tiện ích chặn quảng cáo. Mở thử đường dẫn bên dưới trên trình duyệt; nếu không mở được thì đổi mạng hoặc đổi DNS sang 1.1.1.1.';
      probeRow('proxy', 'CORS Proxy', 'fail', why, p.url);
      btn.disabled = false;
      return;
    }
    const unsaved = proxy !== (state.settings.corsProxy || '');
    probeRow('proxy', 'CORS Proxy', 'ok', `Proxy phản hồi (HTTP ${p.status}).` + (unsaved ? ' Địa chỉ này CHƯA LƯU: bấm “Lưu thay đổi” để app dùng khi tải tỷ giá.' : ''));
  } else {
    probeRow('proxy', 'CORS Proxy', 'fail', 'Chưa nhập địa chỉ proxy, các ngân hàng sẽ bị trình duyệt chặn.');
  }
  for (const id of Object.keys(BANKS)) {
    probeRow(id, BANKS[id].name, '', 'Đang kiểm tra…');
    const r = await probeBank(id, proxy);
    probeRow(id, BANKS[id].name, r.ok ? 'ok' : 'fail', r.ok
      ? `Lấy được ${r.count} loại tiền (${r.kind === 'api' ? 'API' : 'trang'}) · USD ${r.has.USD ? '✓' : '✗'} JPY ${r.has.JPY ? '✓' : '✗'} EUR ${r.has.EUR ? '✓' : '✗'}`
      : (PROBE_TEXT[r.reason] || `Lỗi ${r.reason}`));
  }
  btn.disabled = false;
}

document.addEventListener('DOMContentLoaded', () => {
  try { Object.assign(kb, JSON.parse(localStorage.getItem(KB_KEY) || '{}')); } catch {}
  if (!KONBINI[kb.country]) kb.country = 'JP';
  setMode(new URLSearchParams(location.search).get('mode') || kb.mode);

  $('kbChips').addEventListener('click', (e) => { const b = e.target.closest('[data-country]'); if (b) { kb.country = b.dataset.country; saveKb(); renderKonbini(); } });
  $('kbBasis').addEventListener('click', (e) => { const b = e.target.closest('[data-basis]'); if (b) { kb.basis = b.dataset.basis; saveKb(); renderKonbini(); } });
  $('kbRound').addEventListener('change', (e) => { kb.round = e.target.checked; saveKb(); renderKonbini(); });
  $('kbTarget').addEventListener('change', (e) => { kb.target = e.target.value; saveKb(); renderKonbini(); });
  $('kbPrice').addEventListener('input', kbQuick);
  $('kbItems').addEventListener('input', (e) => { if (e.target.classList.contains('kb-slider')) setQty(+e.target.dataset.i, e.target.value); });
  $('kbItems').addEventListener('click', (e) => {
    const s = e.target.closest('.kb-step');
    if (s) return setQty(+s.dataset.i, Number(kbQty()[s.dataset.i] || 0) + Number(s.dataset.d));
    const c = e.target.closest('.kb-conv');
    if (c && c.dataset.copy && navigator.clipboard) navigator.clipboard.writeText(c.dataset.copy).then(() => showToast(`Đã sao chép: ${c.dataset.copy}`));
  });
  $('kbReset').addEventListener('click', () => { kb.qty[kb.country] = {}; saveKb(); renderKonbini(); showToast('Đã đặt lại số lượng về 0'); });
  document.querySelectorAll('.mode-tab').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('checkSourcesBtn').addEventListener('click', runProbe);
  ['fromCurrency', 'toCurrency'].forEach((id) => $(id).addEventListener('change', renderRateWarn));
  document.addEventListener('click', (e) => { const w = e.target.closest('.rate-warn'); if (w && w.dataset.warn) showToast(w.dataset.warn); });
});
