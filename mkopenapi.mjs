// node mkopenapi.mjs -> openapi.json + openapi-zyla.json (examples taken from the real worker output)
import fs from 'fs';
fs.copyFileSync('worker.js', 'worker.oa.mjs');
const w = (await import('./worker.oa.mjs')).default;
const ex = async (p, init) => JSON.parse(await (await w.fetch(new Request('https://x.dev' + p, init))).text());
const S = (name, desc, example, required = false) => ({ name, in: 'query', required, description: desc, schema: { type: 'string', example } });
const resp = (example) => ({ 200: { description: 'OK', content: { 'application/json': { example } } }, 400: { description: 'Bad request (missing/invalid parameter)' } });
const cnt = await ex('/countries'); cnt.countries = cnt.countries.slice(0, 3);
const batchBody = { numbers: ['06 12 34 56 78', '+49 151 23456789', '12345'], country: 'FR' };
const extractText = 'Call our Berlin office on 030 1234567 or mobile +44 7400 123456.';
const doc = {
  openapi: '3.0.0',
  info: {
    title: 'Phone Number Validator & Formatter',
    version: '1.0.0',
    description: 'Validate, format and parse phone numbers for 245 countries and territories, offline, using Google libphonenumber metadata (via libphonenumber-js). Valid/possible check, line type (mobile, fixed line, toll-free, VoIP, premium rate, ...), country detection, E.164 / international / national / RFC3966 formats, extension, find phone numbers inside free text, batch of 100. Accepts +CC, 00 prefix or national format with a default country. No carrier lookup, no SMS/HLR ping. Numbers are not stored or logged. Built with AI assistance (Claude) and reviewed/tested by the author.',
  },
  servers: [{ url: 'https://phonecheck-api.agebreak-co.workers.dev' }],
  paths: {
    '/validate': { get: { operationId: 'validatePhone', summary: 'Validate and parse a phone number', description: 'Is the number valid, which country, which line type (mobile, fixed_line, toll_free, voip, ...), and all standard formats. Give the number in international format (+372..., 00372...) or national format plus "country". URL-encode "+" as %2B (a raw + is also accepted).',
      parameters: [S('number', 'Phone number in any common notation, e.g. +37255512345, 0044 20 7946 0958, (030) 123-4567', '+37255512345', true), S('country', 'Default country for national-format numbers (ISO 3166-1 alpha-2, e.g. DE, GB/UK, FR). Optional when the number starts with + or 00.', 'EE')],
      responses: resp(await ex('/validate?number=%2B37255512345')) } },
    '/format': { get: { operationId: 'formatPhone', summary: 'Format a phone number', description: 'Return the number in one chosen format (E.164, INTERNATIONAL, NATIONAL, RFC3966) plus all formats.',
      parameters: [S('number', 'Phone number', '07400123456', true), S('country', 'Default country (ISO alpha-2) for national numbers', 'GB'), S('format', 'E.164 (default), INTERNATIONAL, NATIONAL or RFC3966', 'E.164')],
      responses: resp(await ex('/format?number=07400123456&country=GB&format=E.164')) } },
    '/extract': { get: { operationId: 'extractPhones', summary: 'Find phone numbers in text', description: 'Finds phone numbers inside free text (emails, web pages, CRM notes) and returns each with position, validity, country, type and E.164. Max 10,000 characters, 100 matches. Long texts: use POST /extract with JSON {"text": "...", "country": "DE"}.',
      parameters: [S('text', 'Text to search', extractText, true), S('country', 'Default country for numbers written in national format', 'DE')],
      responses: resp(await ex('/extract?text=' + encodeURIComponent(extractText) + '&country=DE')) } },
    '/batch': { post: { operationId: 'batchValidate', summary: 'Validate up to 100 numbers', description: 'POST JSON {"numbers": [...], "country": "FR"}. Each item is a string or {"number": "...", "country": "DE"}. Returns the /validate result for each plus valid/invalid counts.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { numbers: { type: 'array', items: { type: 'string' } }, country: { type: 'string' } }, required: ['numbers'] }, example: batchBody } } },
      responses: resp(await ex('/batch', { method: 'POST', body: JSON.stringify(batchBody) })) } },
    '/countries': { get: { operationId: 'listCountries', summary: 'Supported countries', description: 'All 245 supported countries/territories with calling code and an example mobile number.', parameters: [], responses: resp(cnt) } },
  },
};
fs.writeFileSync('openapi.json', JSON.stringify(doc, null, 2));
const z = structuredClone(doc); z.info.title = 'Phone Number Validator and Formatter API';
fs.writeFileSync('openapi-zyla.json', JSON.stringify(z, null, 2));
fs.unlinkSync('worker.oa.mjs');
console.log('ok');
