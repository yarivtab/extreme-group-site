# Coretado → site job publishing contract

Coretado owns the source job, the client and the anonymized, reworded public
version. It pushes **only public fields** to the site. The site never receives
the source JD, the client name or contact people, and never calls Coretado.

## Endpoint

`POST https://www.extreme.co.il/api/jobs/ingest`

Headers:

- `content-type: application/json`
- `x-coretado-timestamp`: unix seconds (rejected if more than 5 minutes off)
- `x-coretado-signature`: `hex(HMAC_SHA256(CORETADO_PUBLISH_SECRET, "<timestamp>.<raw body>"))`

The secret is set on the site as the `CORETADO_PUBLISH_SECRET` environment
variable and in Coretado under the same name.

## Publish or update

```json
{
  "action": "upsert",
  "job": {
    "publicId": 900123,
    "title": "מפתח/ת Backend בכיר/ה",
    "summary": "הצטרפות לצוות תשתיות בחברת סייבר בינלאומית במרכז.",
    "description": "פסקאות מופרדות בשורה חדשה",
    "requirements": "דרישה בכל שורה",
    "profession": "פיתוח תוכנה",
    "subprofession": "Backend",
    "location": "תל אביב",
    "areas": ["מרכז"],
    "employmentType": "FULL_TIME",
    "workMode": "hybrid",
    "salary": { "min": 30000, "max": 38000, "currency": "ILS", "unit": "MONTH" },
    "postedAt": "2026-12-09",
    "validThrough": "2027-02-01",
    "updatedAt": "2026-12-09T16:00:00Z",
    "replacesAdamOrderId": null
  }
}
```

- `publicId`: a public number issued by Coretado for the site. Not `cd_jobs.id`.
- `employmentType`: `FULL_TIME | PART_TIME | CONTRACTOR | TEMPORARY | INTERN | OTHER` or null.
- `workMode`: `onsite | hybrid | remote` or null. `remote` is published as TELECOMMUTE.
- `salary`: optional; send only when publishing it was approved.
- `updatedAt`: an older `updatedAt` never overwrites a newer one, so retries are safe.
- `replacesAdamOrderId`: while Adam still feeds the site, the Adam copy of that
  order is hidden and its old URL redirects (308) to the Coretado page.

Answers `200 {ok, slug, path}`; `401` bad signature; `422` invalid payload,
including any email, phone number or URL in the public text.

## Close

```json
{ "action": "close", "publicId": 900123 }
```

The page stays reachable with a "closed" notice, `noindex`, no JobPosting
markup, and drops out of the sitemap and the jobs list.
