# Phone Number Validator & Formatter API

[![RapidAPI](https://img.shields.io/badge/RapidAPI-Phone%20Number%20Validator-0055DA)](https://rapidapi.com/agebreak/api/phone-number-validator-formatter) ![free plan](https://img.shields.io/badge/free%20plan-100%20req%2Fmonth-brightgreen)

Small, fast HTTP API (Cloudflare Worker, single file, no upstream calls) that **validates, formats and parses phone numbers for 245 countries and territories**. It uses Google's libphonenumber metadata (through [libphonenumber-js](https://gitlab.com/catamphetamine/libphonenumber-js), MIT) - the same rules Android and Gmail use - and runs fully offline, so answers come back in milliseconds and **numbers are never stored or logged**.

Use it to clean sign-up forms, normalise CRM / e-commerce data to E.164 before sending SMS, detect mobile vs landline, or pull phone numbers out of emails and web pages.

## Endpoints

| Endpoint | What it does |
|---|---|
| `GET /validate?number=%2B37255512345` | Valid? Possible? Country, line type, calling code, national number, extension, all formats |
| `GET /validate?number=030 1234567&country=DE` | Same, for a number written in national format (pass the default country) |
| `GET /format?number=07400123456&country=GB&format=E.164` | One chosen format: `E.164`, `INTERNATIONAL`, `NATIONAL`, `RFC3966` |
| `GET /extract?text=...&country=DE` | Find all phone numbers inside free text (also `POST /extract` with `{"text": "..."}`) |
| `POST /batch` | Up to 100 numbers per call: `{"numbers": ["06 12 34 56 78", {"number": "+4915123456789"}], "country": "FR"}` |
| `GET /countries` | 245 countries/territories with calling code and example mobile number |

Input can be `+372 5551 2345`, `00372 5551 2345`, `(030) 123-4567`, `+44 20 7946 0958 ext. 123`, ... In a query string, write `+` as `%2B` (a raw `+` is accepted too). `country` takes ISO 3166-1 alpha-2 codes (`UK` works as an alias for `GB`).

Line types: `mobile`, `fixed_line`, `fixed_line_or_mobile` (countries such as the US where the number range does not tell), `toll_free`, `premium_rate`, `shared_cost`, `voip`, `personal_number`, `pager`, `uan`, `voicemail`.

## Example

```
curl "https://phonecheck-api.agebreak-co.workers.dev/validate?number=%2B37255512345"
```
```json
{
  "input": "+37255512345",
  "default_country": null,
  "valid": true,
  "possible": true,
  "length_check": "ok",
  "type": "mobile",
  "is_mobile": true,
  "country_code": "EE",
  "country_name": "Estonia",
  "calling_code": "+372",
  "national_number": "55512345",
  "extension": null,
  "is_non_geographic": false,
  "possible_countries": ["EE"],
  "formats": {
    "e164": "+37255512345",
    "international": "+372 5551 2345",
    "national": "5551 2345",
    "rfc3966": "tel:+37255512345"
  }
}
```

Invalid numbers return `valid: false` with a `reason` (or `error_code`: `INVALID_COUNTRY`, `NOT_A_NUMBER`, `TOO_SHORT`, `TOO_LONG`).

### JavaScript: normalise a sign-up form number

```js
const r = await fetch('https://phone-number-validator-formatter.p.rapidapi.com/validate?number=' +
  encodeURIComponent(form.phone) + '&country=DE', {
  headers: { 'x-rapidapi-key': process.env.RAPIDAPI_KEY, 'x-rapidapi-host': 'phone-number-validator-formatter.p.rapidapi.com' },
}).then((res) => res.json());
if (!r.valid) throw new Error('Please check your phone number');
save({ phone: r.formats.e164, mobile: r.is_mobile });
```

### Python: clean a CSV column in batches of 100

```python
import csv, requests
URL = "https://phone-number-validator-formatter.p.rapidapi.com/batch"
H = {"x-rapidapi-key": "YOUR_KEY", "x-rapidapi-host": "phone-number-validator-formatter.p.rapidapi.com"}
rows = list(csv.DictReader(open("contacts.csv")))
for i in range(0, len(rows), 100):
    chunk = rows[i:i + 100]
    res = requests.post(URL, headers=H, json={"numbers": [r["phone"] for r in chunk], "country": "GB"}).json()
    for row, out in zip(chunk, res["results"]):
        row["phone_e164"] = out.get("formats", {}).get("e164") if out["valid"] else ""
```

## Accuracy and limits

- Validation = "the number matches a range allocated by the national numbering plan" (Google libphonenumber metadata, bundled version shown on `/health`). It does **not** tell whether the line is switched on, who the carrier is today (numbers get ported) or who owns it - there is no SMS / HLR ping.
- Shared numbering plans (e.g. +44 for the UK, Isle of Man, Jersey, Guernsey; +1 for the US, Canada and the Caribbean) are resolved exactly as Google's library does; when the range is ambiguous the main country is returned and `possible_countries` lists the alternatives.
- In the US/Canada mobile and landline ranges overlap, so the type is `fixed_line_or_mobile` and `is_mobile` is `null`.
- Tests: `node test.mjs` - 1,007 checks (every country's official example number via national format and E.164 round trip, plus edge cases and error codes).

Available with free and paid plans on RapidAPI: https://rapidapi.com/agebreak/api/phone-number-validator-formatter . Demo host: https://phonecheck-api.agebreak-co.workers.dev

Build: `npm i && node build.mjs` (bundles `src.js` + libphonenumber-js into `worker.js`).

Built with AI assistance (Claude) and reviewed/tested by Pajaron OU. License: Apache-2.0 (bundled libphonenumber-js: MIT).
