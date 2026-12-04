export const productionSiteUrl = "https://www.extreme.co.il";
export const previewSiteUrl = "https://extreme-group-smart-tech.yarivtabac.chatgpt.site";

// Absolute URLs in robots.txt, sitemap.xml and structured data must point at the
// public domain, otherwise search engines are sent to the preview host.
export function configuredSiteUrl() {
  return (process.env.SITE_URL || productionSiteUrl).replace(/\/$/, "");
}

export function isPublicProductionHost(host: string) {
  const hostname = host.split(":")[0].toLowerCase();
  return hostname === "extreme.co.il" || hostname === "www.extreme.co.il";
}

export function jsonLd(data: unknown) {
  return { __html: JSON.stringify(data).replace(/</g, "\\u003c") };
}

const employmentTypes: [RegExp, string][] = [
  [/חלקית|part[\s-]?time/i, "PART_TIME"],
  [/מלאה|full[\s-]?time|5 ימים/i, "FULL_TIME"],
  [/פרילנס|freelance|פרויקט|contract|קבלן/i, "CONTRACTOR"],
  [/זמני|temporary/i, "TEMPORARY"],
  [/סטודנט|התמחות|intern/i, "INTERN"],
];

// Google only accepts its own enum values for JobPosting.employmentType.
export function schemaEmploymentTypes(scope: string) {
  return [...new Set(employmentTypes.filter(([pattern]) => pattern.test(scope)).map(([, type]) => type))];
}

// "19.07.2026" -> "2026-07-19"; ISO strings pass through.
export function isoDate(value?: string | null) {
  if (!value) return undefined;
  const match = value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (match) return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value : undefined;
}

// Next.js replaces (does not merge) openGraph/twitter when a page sets them, so
// every page builds its full social metadata here to keep og:title in sync.
export function pageMetadata({ title, description, path, absoluteTitle = false }: { title: string; description: string; path: string; absoluteTitle?: boolean }) {
  const socialTitle = absoluteTitle ? title : `${title} | Extreme Group`;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { title: socialTitle, description, url: path, siteName: "Extreme Group", locale: "he_IL", type: "website" as const, images: [{ url: "/og.png", width: 1536, height: 1024 }] },
    twitter: { card: "summary_large_image" as const, title: socialTitle, description, images: ["/og.png"] },
  };
}
