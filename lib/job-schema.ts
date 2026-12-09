import type { StoredAdamJob } from "./adam-db";

function blocks(value: string) {
  return value.split(/\n{2,}|\r?\n/).map((item) => item.trim()).filter(Boolean);
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** schema.org employmentType: Coretado sends the enum; Adam's Hebrew scope text is mapped. */
export function employmentTypesFor(job: StoredAdamJob) {
  if (job.employmentType) return [job.employmentType];
  const scope = job.jobScope;
  const types = new Set<string>();
  if (/מלאה|full/i.test(scope)) types.add("FULL_TIME");
  if (/חלקית|part/i.test(scope)) types.add("PART_TIME");
  if (/פרילנס|קבלן|freelance|contract/i.test(scope)) types.add("CONTRACTOR");
  if (/זמנית|temp/i.test(scope)) types.add("TEMPORARY");
  if (/סטודנט|התמחות|intern/i.test(scope)) types.add("INTERN");
  return [...types];
}

export function buildJobPosting(job: StoredAdamJob, siteUrl: string) {
  const location = job.location || job.areas[0] || "";
  const description = [
    ...blocks(job.descriptionText).map((item) => `<p>${escapeHtml(item)}</p>`),
    ...(job.requirementsText ? [`<p><strong>דרישות התפקיד</strong></p><ul>${blocks(job.requirementsText).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`] : []),
  ].join("");
  const employmentType = employmentTypesFor(job);
  const remote = job.workMode === "remote";
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: description || `<p>${escapeHtml(job.title)}</p>`,
    url: `${siteUrl}/jobs/${job.slug}`,
    identifier: { "@type": "PropertyValue", name: "Extreme Group", value: String(job.id) },
    ...(job.publishedAt ? { datePosted: job.publishedAt } : {}),
    ...(job.closesAt ? { validThrough: `${job.closesAt}T23:59:59+02:00` } : {}),
    ...(employmentType.length ? { employmentType: employmentType.length === 1 ? employmentType[0] : employmentType } : {}),
    ...(job.profession ? { occupationalCategory: job.profession } : {}),
    directApply: true,
    hiringOrganization: { "@type": "Organization", name: "Extreme Group", sameAs: "https://www.extreme.co.il", logo: `${siteUrl}/extreme-logo.png` },
    ...(remote
      ? { jobLocationType: "TELECOMMUTE", applicantLocationRequirements: { "@type": "Country", name: "Israel" } }
      : { jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", ...(location ? { addressLocality: location } : {}), addressCountry: "IL" } } }),
    ...(job.salary ? {
      baseSalary: {
        "@type": "MonetaryAmount",
        currency: job.salary.currency,
        value: {
          "@type": "QuantitativeValue",
          ...(job.salary.min !== null ? { minValue: job.salary.min } : {}),
          ...(job.salary.max !== null ? { maxValue: job.salary.max } : {}),
          ...(job.salary.min !== null && job.salary.max === null ? { value: job.salary.min } : {}),
          unitText: job.salary.unit,
        },
      },
    } : {}),
  };
}
