import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Coretado ingest is signed, validated and never takes source fields", async () => {
  const [route, lib, example] = await Promise.all([
    read("../app/api/jobs/ingest/route.ts"),
    read("../lib/coretado-jobs.ts"),
    read("../.env.example"),
  ]);
  assert.match(route, /verifyCoretadoSignature/);
  assert.match(route, /parseCoretadoPayload/);
  assert.match(lib, /x-coretado-signature/);
  assert.match(lib, /x-coretado-timestamp/);
  assert.match(lib, /MAX_CLOCK_SKEW_SECONDS = 300/);
  assert.match(lib, /timingSafeEqual/);
  assert.match(example, /CORETADO_PUBLISH_SECRET=\n/);
  // The site schema has no place for client identity or the source JD.
  assert.doesNotMatch(lib, /company_name|client_name|hiring_manager|raw_text/);
  // Out-of-order deliveries cannot overwrite a newer version.
  assert.match(lib, /excluded\.updated_at >= coretado_jobs\.updated_at/);
});

test("job pages emit a complete JobPosting and drop it when closed", async () => {
  const [page, schema] = await Promise.all([read("../app/jobs/[slug]/page.tsx"), read("../lib/job-schema.ts")]);
  assert.match(page, /job\.isClosed \? null : buildJobPosting/);
  assert.match(page, /index: false, follow: true/);
  assert.match(page, /permanentRedirect/);
  for (const field of ["directApply", "baseSalary", "jobLocationType", "TELECOMMUTE", "validThrough", "employmentType", "hiringOrganization"]) {
    assert.match(schema, new RegExp(field));
  }
});
