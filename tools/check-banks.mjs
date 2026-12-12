// node tools/check-banks.mjs                       -> kiểm tra 3 ngân hàng cài sẵn
// node tools/check-banks.mjs <trang> [api-json]    -> kiểm tra một nguồn tự thêm
// node tools/check-banks.mjs --proxy https://ten.workers.dev/?url=   -> đi qua proxy của bạn
import { createRequire } from 'node:module';
const { BANKS, probeBank } = createRequire(import.meta.url)('../rates.js');
const args = process.argv.slice(2);
const pi = args.indexOf('--proxy');
const proxy = pi >= 0 ? args.splice(pi, 2)[1] : '';
if (args[0]) BANKS.custom = { name: 'Tự thêm', page: args[0], api: args[1] || '' };
const ids = args[0] ? ['custom'] : Object.keys(BANKS);
for (const id of ids) {
  const r = await probeBank(id, proxy);
  console.log(id.padEnd(8), r.ok ? `OK   ${r.count} tiền · ${r.kind} · USD ${r.sample?.buyTransfer}/${r.sample?.sellTransfer}` : `FAIL ${r.reason}`, `(${r.ms}ms)`);
}
