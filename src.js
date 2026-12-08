// Phone Number Validator & Formatter API - Cloudflare Worker (offline, no upstream calls, numbers are not stored or logged)
// Uses libphonenumber-js (MIT, (c) catamphetamine) = JS port of Google's libphonenumber metadata.
// Built with build.mjs -> worker.js (single ES module).
import { parsePhoneNumberWithError, ParseError, validatePhoneNumberLength, findPhoneNumbersInText, getCountries, getCountryCallingCode, getExampleNumber, isSupportedCountry } from 'libphonenumber-js/max';
import examples from 'libphonenumber-js/examples.mobile.json';
import { COUNTRY_NAMES } from './countries.js';

const VERSION = '1.0.0';
const META_VERSION = '__LIBVERSION__';
const json = (obj, status = 200) => new Response(JSON.stringify(obj, null, 2), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' },
});

const ENDPOINTS = ['GET /validate?number=%2B37255512345', 'GET /validate?number=030 1234567&country=DE', 'GET /format?number=07400123456&country=GB&format=E.164', 'GET /extract?text=Call 0911 234 567 or %2B44 20 7946 0958&country=DE', 'POST /batch {"numbers":[...],"country":"FR"}', 'GET /countries'];
const TYPES = { MOBILE: 'mobile', FIXED_LINE: 'fixed_line', FIXED_LINE_OR_MOBILE: 'fixed_line_or_mobile', TOLL_FREE: 'toll_free', PREMIUM_RATE: 'premium_rate', SHARED_COST: 'shared_cost', VOIP: 'voip', PERSONAL_NUMBER: 'personal_number', PAGER: 'pager', UAN: 'uan', VOICEMAIL: 'voicemail' };
const ERR = {
  INVALID_COUNTRY: 'Cannot tell the country: give the number in international format (+CC...) or pass a valid "country" (ISO 3166-1 alpha-2, e.g. DE)',
  NOT_A_NUMBER: 'Not a phone number',
  TOO_SHORT: 'Too short to be a phone number',
  TOO_LONG: 'Too long to be a phone number',
  INVALID_LENGTH: 'Invalid length for this country',
};
const name = (cc) => (cc && COUNTRY_NAMES[cc]) || null;

// Query strings turn a raw '+' into a space; restore it. Also accept 00 / 011 international prefixes without a country.
function cleanNumber(v) {
  if (v == null) return '';
  let s = String(v);
  if (/^ \d/.test(s)) s = '+' + s.slice(1);
  s = s.trim();
  return s;
}
function normCountry(c) {
  if (!c) return undefined;
  const cc = String(c).trim().toUpperCase();
  if (cc === 'UK') return 'GB';
  return cc;
}

function analyse(input, countryRaw) {
  const number = cleanNumber(input);
  const country = normCountry(countryRaw);
  const base = { input: input == null ? null : number, default_country: country || null };
  if (!number) return { ...base, valid: false, error: 'Missing "number"' };
  if (number.length > 64) return { ...base, valid: false, error: 'Number too long (max 64 characters)' };
  if (country && !isSupportedCountry(country)) return { ...base, valid: false, error: `Unsupported country "${countryRaw}" (use ISO 3166-1 alpha-2, see /countries)` };
  let n = number;
  if (!country && /^00[1-9]/.test(n.replace(/[\s().-]/g, ''))) n = '+' + n.replace(/[\s().-]/g, '').slice(2);
  let p;
  try {
    p = parsePhoneNumberWithError(n, { defaultCountry: country, extract: false });
  } catch (e) {
    if (e instanceof ParseError) return { ...base, valid: false, possible: false, error_code: e.message, error: ERR[e.message] || e.message };
    throw e;
  }
  const valid = p.isValid();
  const possible = p.isPossible();
  const lenStatus = validatePhoneNumberLength(p.number) || 'OK';
  const type = p.getType();
  const cc = p.country || null;
  const possibleCountries = p.getPossibleCountries ? p.getPossibleCountries() : [];
  const out = {
    ...base,
    valid,
    possible,
    length_check: lenStatus === 'OK' ? 'ok' : lenStatus.toLowerCase(),
    type: type ? TYPES[type] || type.toLowerCase() : (valid ? 'unknown' : null),
    is_mobile: type === 'MOBILE' ? true : type === 'FIXED_LINE_OR_MOBILE' ? null : valid ? false : null,
    country_code: cc,
    country_name: name(cc),
    calling_code: '+' + p.countryCallingCode,
    national_number: p.nationalNumber,
    extension: p.ext || null,
    is_non_geographic: !cc && valid,
    possible_countries: cc ? [cc] : possibleCountries,
    formats: {
      e164: p.number,
      international: p.formatInternational(),
      national: p.formatNational(),
      rfc3966: p.getURI(),
    },
  };
  if (!valid) {
    out.reason = !possible ? (lenStatus !== 'OK' ? `Length check failed (${lenStatus.toLowerCase()})` : 'Not a possible number for this calling code') : 'Possible length, but the digits do not match any number range allocated in this country';
  }
  return out;
}

const FORMATS = { 'E.164': 'e164', E164: 'e164', INTERNATIONAL: 'international', NATIONAL: 'national', RFC3966: 'rfc3966' };
function hFormat(q) {
  const f = (q('format') || 'E.164').toUpperCase();
  if (!FORMATS[f]) return json({ error: '"format" must be one of E.164, INTERNATIONAL, NATIONAL, RFC3966' }, 400);
  const r = analyse(q('number'), q('country'));
  if (!r.formats) return json(r, 400);
  return json({ input: r.input, valid: r.valid, format: f === 'E164' ? 'E.164' : f, formatted: r.formats[FORMATS[f]], country_code: r.country_code, formats: r.formats });
}

function extract(text, countryRaw) {
  const country = normCountry(countryRaw);
  if (typeof text !== 'string' || !text.trim()) return [{ error: 'Missing "text"' }, 400];
  if (text.length > 10000) return [{ error: '"text" too long (max 10,000 characters)' }, 413];
  if (country && !isSupportedCountry(country)) return [{ error: `Unsupported country "${countryRaw}"` }, 400];
  const found = findPhoneNumbersInText(text, { defaultCountry: country, v2: true });
  const numbers = found.slice(0, 100).map((m) => {
    const p = m.number;
    const t = p.getType();
    return {
      raw: text.slice(m.startsAt, m.endsAt), start: m.startsAt, end: m.endsAt,
      valid: p.isValid(), e164: p.number, international: p.formatInternational(), national: p.formatNational(),
      country_code: p.country || null, country_name: name(p.country), type: t ? TYPES[t] || t.toLowerCase() : null,
    };
  });
  return [{ default_country: country || null, count: numbers.length, numbers }, 200];
}

function countries() {
  const list = getCountries().map((cc) => {
    const ex = getExampleNumber(cc, examples);
    return { code: cc, name: name(cc), calling_code: '+' + getCountryCallingCode(cc), example_mobile: ex ? ex.formatInternational() : null };
  }).sort((a, b) => (a.name || a.code).localeCompare(b.name || b.code));
  return json({ count: list.length, metadata: `libphonenumber-js ${META_VERSION}`, countries: list });
}

async function readJson(request) {
  const len = +(request.headers.get('content-length') || 0);
  if (len > 200000) return [null, json({ error: 'Body too large (max 200 KB)' }, 413)];
  const t = await request.text();
  if (t.length > 200000) return [null, json({ error: 'Body too large (max 200 KB)' }, 413)];
  try { return [JSON.parse(t), null]; } catch { return [null, json({ error: 'Body must be JSON' }, 400)]; }
}

export default {
  async fetch(request, env = {}) {
    const PROXY_SECRET = env.RAPIDAPI_PROXY_SECRET || '';
    const u = new URL(request.url);
    const path = u.pathname.replace(/\/+$/, '') || '/';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' } });
    if (path === '/health' || path === '/') return json({ ok: true, service: 'Phone Number Validator & Formatter API', version: VERSION, metadata: `libphonenumber-js ${META_VERSION}`, endpoints: ENDPOINTS });
    if (PROXY_SECRET && request.headers.get('x-rapidapi-proxy-secret') !== PROXY_SECRET) return json({ error: 'Forbidden: use the API through RapidAPI' }, 403);
    const q = (k) => u.searchParams.get(k);
    try {
      if (path === '/batch' || (path === '/extract' && request.method === 'POST')) {
        if (request.method !== 'POST') return json({ error: 'Use POST with a JSON body', example: { numbers: ['+4930123456', '06 12 34 56 78'], country: 'FR' } }, 405);
        const [body, err] = await readJson(request);
        if (err) return err;
        if (path === '/extract') { const [r, s] = extract(body && body.text, body && body.country); return json(r, s); }
        const nums = body && body.numbers;
        if (!Array.isArray(nums) || !nums.length) return json({ error: '"numbers" must be a non-empty array' }, 400);
        if (nums.length > 100) return json({ error: 'Max 100 numbers per batch' }, 413);
        const results = nums.map((x) => (x && typeof x === 'object') ? analyse(x.number, x.country || body.country) : analyse(x, body.country));
        const valid = results.filter((r) => r.valid).length;
        return json({ count: results.length, valid, invalid: results.length - valid, results });
      }
      if (request.method !== 'GET') return json({ error: 'Only GET is supported on this endpoint', endpoints: ENDPOINTS }, 405);
      switch (path) {
        case '/validate': {
          const r = analyse(q('number'), q('country'));
          return json(r, r.error && !('possible' in r) ? 400 : 200);
        }
        case '/format': return hFormat(q);
        case '/extract': { const [r, s] = extract(q('text'), q('country')); return json(r, s); }
        case '/countries': return countries();
        default: return json({ error: 'Not found', endpoints: ENDPOINTS }, 404);
      }
    } catch (e) {
      return json({ error: 'Internal error', detail: String((e && e.message) || e) }, 500);
    }
  },
};
