// node test.mjs [baseUrl]   (no arg = local worker.js)
import fs from 'fs';
const examples = JSON.parse(fs.readFileSync(new URL('./node_modules/libphonenumber-js/examples.mobile.json', import.meta.url)));
const base = process.argv[2];
let w; if (!base) { fs.copyFileSync(new URL('./worker.js', import.meta.url), new URL('./worker.test.mjs', import.meta.url)); w = (await import('./worker.test.mjs')).default; }
const call = async (p, init) => { const r = base ? await fetch(base + p, init) : await w.fetch(new Request('https://x.dev' + p, init)); return [r.status, await r.json()]; };
let pass = 0, fail = 0;
const eq = (l, g, want) => { if (JSON.stringify(g) === JSON.stringify(want)) pass++; else { fail++; console.log('FAIL', l, JSON.stringify(g), '!=', JSON.stringify(want)); } };
const v = async (n, c) => (await call('/validate?number=' + encodeURIComponent(n) + (c ? '&country=' + c : '')))[1];
// Every country's official example mobile number (Google libphonenumber metadata), international + national input
const local = !base;
for (const [cc, nat] of Object.entries(examples)) {
  if (!local && !['EE','DE','GB','FR','US','PL','IT','ES','SE','FI','LV','LT','NL','BE','IN','BR','JP'].includes(cc)) continue;
  const r = await v(nat, cc);
  eq('example ' + cc + ' valid', r.valid, true); const SHARED = { AX: 'FI', BL: 'GP', CC: 'AU', CX: 'AU', EH: 'MA', IM: 'GB', MF: 'GP', SJ: 'NO', VA: 'IT' }; // shared ranges: Google metadata resolves to main country
  eq('example ' + cc + ' country', r.country_code, SHARED[cc] || cc);
  eq('example ' + cc + ' type', ['mobile', 'fixed_line_or_mobile'].includes(r.type), true);
  if (r.formats) { const r2 = await v(r.formats.e164); eq('e164 roundtrip ' + cc, r2.valid, true); }
}
// Known cases
let r = await v('+37255512345'); eq('EE mobile', [r.valid, r.type, r.country_code, r.formats.international], [true, 'mobile', 'EE', '+372 5551 2345']);
r = (await call('/validate?number=+37255512345'))[1]; eq('raw plus', r.formats && r.formats.e164, '+37255512345');
r = await v('030 1234567', 'DE'); eq('DE fixed', [r.valid, r.type, r.formats.e164], [true, 'fixed_line', '+49301234567']);
r = await v('0044 20 7946 0958'); eq('00 prefix', [r.valid, r.country_code], [true, 'GB']);
r = await v('020 7946 0958', 'uk'); eq('uk alias', r.country_code, 'GB');
r = await v('0800 123 4567', 'GB'); eq('GB tollfree', r.type, 'toll_free');
r = await v('+33 6 12 34 56 78'); eq('FR mobile', [r.valid, r.formats.national], [true, '06 12 34 56 78']);
r = await v('+1 201 555 0123'); eq('US', [r.valid, r.country_code], [true, 'US']);
r = await v('+1 555 555 0100'); eq('US 555 invalid', [r.valid, r.possible], [false, true]);
r = await v('+44 20 7946 0958 ext. 123'); eq('ext', r.extension, '123');
r = await v('+372 123'); eq('EE too short', r.valid, false);
r = await v('abc'); eq('NaN', r.error_code, 'NOT_A_NUMBER');
r = await v('5551234'); eq('no country', r.error_code, 'INVALID_COUNTRY');
eq('missing', (await call('/validate'))[0], 400);
eq('bad country', (await call('/validate?number=1&country=ZZ'))[0], 400);
r = (await call('/format?number=07400123456&country=GB&format=E.164'))[1]; eq('format', r.formatted, '+447400123456');
eq('format bad', (await call('/format?number=1&format=XX'))[0], 400);
r = (await call('/extract?text=' + encodeURIComponent('Call 0911 234 567 or +44 20 7946 0958 today') + '&country=DE'))[1]; eq('extract', r.numbers.map((n) => n.e164), ['+49911234567', '+442079460958']);
r = (await call('/extract', { method: 'POST', body: JSON.stringify({ text: 'Tel: +372 5551 2345' }) }))[1]; eq('extract POST', r.count, 1);
r = (await call('/batch', { method: 'POST', body: JSON.stringify({ numbers: ['06 12 34 56 78', { number: '+4915123456789' }, '999'], country: 'FR' }) }))[1]; eq('batch', [r.count, r.valid, r.invalid], [3, 2, 1]);
eq('batch GET', (await call('/batch'))[0], 405);
eq('batch empty', (await call('/batch', { method: 'POST', body: '{"numbers":[]}' }))[0], 400);
eq('batch notjson', (await call('/batch', { method: 'POST', body: 'x' }))[0], 400);
eq('batch 101', (await call('/batch', { method: 'POST', body: JSON.stringify({ numbers: Array(101).fill('1') }) }))[0], 413);
r = (await call('/countries'))[1]; eq('countries', r.count > 240, true);
eq('404', (await call('/nope'))[0], 404);
eq('health', (await call('/health'))[1].ok, true);
console.log('pass', pass, 'fail', fail);
if (!base) fs.unlinkSync(new URL('./worker.test.mjs', import.meta.url));
