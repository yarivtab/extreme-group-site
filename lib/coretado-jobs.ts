import { env } from "cloudflare:workers";

/**
 * Coretado → site job publishing.
 *
 * Coretado (Extreme's ATS) owns the source job, the client identity and the
 * anonymized/rewritten public version. It PUSHES only the public fields here,
 * signed with HMAC-SHA256. The site never receives the source JD, the client
 * name or contact people, and it never calls Coretado (Coretado exposes no new
 * internet-facing endpoint for this).
 *
 * Signature: hex(HMAC_SHA256(CORETADO_PUBLISH_SECRET, `${timestamp}.${rawBody}`))
 * Headers:   x-coretado-timestamp (unix seconds), x-coretado-signature
 */

export const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACTOR", "TEMPORARY", "INTERN", "OTHER"] as const;
export const WORK_MODES = ["onsite", "hybrid", "remote"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export type WorkMode = (typeof WORK_MODES)[number];

export type CoretadoSalary = {
  min: number | null;
  max: number | null;
  currency: string;
  unit: "MONTH" | "HOUR" | "YEAR";
};

export type CoretadoPublicJob = {
  /** Public job number issued by Coretado for the site. Never cd_jobs.id. */
  publicId: number;
  title: string;
  summary: string;
  description: string;
  requirements: string;
  profession: string;
  subprofession: string;
  /** City or region, at the granularity Coretado approved for publication. */
  location: string;
  areas: string[];
  employmentType: EmploymentType | null;
  workMode: WorkMode | null;
  salary: CoretadoSalary | null;
  postedAt: string;
  validThrough: string | null;
  updatedAt: string;
  /** Adam order this posting replaces, so the Adam copy is hidden while both feeds run. */
  replacesAdamOrderId: number | null;
};

export type CoretadoPushPayload =
  | { action: "upsert"; job: CoretadoPublicJob }
  | { action: "close"; publicId: number; closedAt?: string };

const MAX_CLOCK_SKEW_SECONDS = 300;
const encoder = new TextEncoder();

function secret() {
  const runtimeEnv = env as unknown as Record<string, string | undefined>;
  return (runtimeEnv.CORETADO_PUBLISH_SECRET || process.env.CORETADO_PUBLISH_SECRET || "").trim();
}

function toHex(buffer: ArrayBuffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

export async function signCoretadoBody(key: string, timestamp: string, rawBody: string) {
  const cryptoKey = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(`${timestamp}.${rawBody}`)));
}

export async function verifyCoretadoSignature(request: Request, rawBody: string, now = Date.now()) {
  const key = secret();
  if (!key) return { ok: false as const, status: 503, error: "CORETADO_PUBLISH_SECRET is not configured" };
  const timestamp = request.headers.get("x-coretado-timestamp") || "";
  const signature = (request.headers.get("x-coretado-signature") || "").toLowerCase();
  if (!/^\d{9,11}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(signature)) return { ok: false as const, status: 401, error: "Unauthorized" };
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) return { ok: false as const, status: 401, error: "Stale request" };
  const expected = await signCoretadoBody(key, timestamp, rawBody);
  if (!timingSafeEqual(expected, signature)) return { ok: false as const, status: 401, error: "Unauthorized" };
  return { ok: true as const };
}

// ── Validation ──────────────────────────────────────────────────────────────

function str(value: unknown, field: string, max: number, required = true) {
  if (value === null || value === undefined || value === "") {
    if (required) throw new Error(`${field} is required`);
    return "";
  }
  if (typeof value !== "string") throw new Error(`${field} must be a string`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new Error(`${field} is longer than ${max}`);
  return trimmed;
}

function isoDate(value: unknown, field: string, required: boolean) {
  const raw = str(value, field, 40, required);
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(raw) || Number.isNaN(Date.parse(raw))) throw new Error(`${field} must be an ISO date`);
  return raw;
}

function positiveInt(value: unknown, field: string) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) throw new Error(`${field} must be a positive integer`);
  return number;
}

/**
 * Last line of defense. Coretado's leak check is the real gate (it knows the
 * client); the site can only refuse things that are never public: contact
 * details and internal markers.
 */
export function findContactLeaks(text: string) {
  const leaks: string[] = [];
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text)) leaks.push("email");
  if (/(?:\+?972[-\s]?|0)(?:[23489]|5\d|7\d)[-\s]?\d{3}[-\s]?\d{4}\b/.test(text)) leaks.push("phone");
  if (/https?:\/\//i.test(text)) leaks.push("url");
  return leaks;
}

export function parseCoretadoPayload(input: unknown): CoretadoPushPayload {
  if (!input || typeof input !== "object") throw new Error("Body must be a JSON object");
  const body = input as Record<string, unknown>;

  if (body.action === "close") {
    return { action: "close", publicId: positiveInt(body.publicId, "publicId"), closedAt: isoDate(body.closedAt, "closedAt", false) ?? undefined };
  }
  if (body.action !== "upsert") throw new Error("action must be upsert or close");

  const raw = body.job as Record<string, unknown> | undefined;
  if (!raw || typeof raw !== "object") throw new Error("job is required");

  const employmentType = raw.employmentType ? str(raw.employmentType, "employmentType", 20) : null;
  if (employmentType && !EMPLOYMENT_TYPES.includes(employmentType as EmploymentType)) throw new Error("employmentType is not a schema.org value");
  const workMode = raw.workMode ? str(raw.workMode, "workMode", 10) : null;
  if (workMode && !WORK_MODES.includes(workMode as WorkMode)) throw new Error("workMode must be onsite, hybrid or remote");

  let salary: CoretadoSalary | null = null;
  if (raw.salary) {
    const s = raw.salary as Record<string, unknown>;
    const min = s.min === null || s.min === undefined ? null : Number(s.min);
    const max = s.max === null || s.max === undefined ? null : Number(s.max);
    if ((min !== null && !(min > 0)) || (max !== null && !(max > 0)) || (min === null && max === null)) throw new Error("salary needs a positive min or max");
    const unit = String(s.unit || "MONTH");
    if (!["MONTH", "HOUR", "YEAR"].includes(unit)) throw new Error("salary.unit must be MONTH, HOUR or YEAR");
    salary = { min, max, currency: str(s.currency || "ILS", "salary.currency", 3), unit: unit as CoretadoSalary["unit"] };
  }

  const areas = Array.isArray(raw.areas) ? raw.areas.map((area, index) => str(area, `areas[${index}]`, 60)).slice(0, 8) : [];

  const job: CoretadoPublicJob = {
    publicId: positiveInt(raw.publicId, "job.publicId"),
    title: str(raw.title, "job.title", 110),
    summary: str(raw.summary, "job.summary", 300, false),
    description: str(raw.description, "job.description", 8000),
    requirements: str(raw.requirements, "job.requirements", 6000, false),
    profession: str(raw.profession, "job.profession", 80, false),
    subprofession: str(raw.subprofession, "job.subprofession", 80, false),
    location: str(raw.location, "job.location", 80, false),
    areas,
    employmentType: employmentType as EmploymentType | null,
    workMode: workMode as WorkMode | null,
    salary,
    postedAt: isoDate(raw.postedAt, "job.postedAt", true) as string,
    validThrough: isoDate(raw.validThrough, "job.validThrough", false),
    updatedAt: isoDate(raw.updatedAt, "job.updatedAt", true) as string,
    replacesAdamOrderId: raw.replacesAdamOrderId ? positiveInt(raw.replacesAdamOrderId, "job.replacesAdamOrderId") : null,
  };

  const leaks = findContactLeaks([job.title, job.summary, job.description, job.requirements].join("\n"));
  if (leaks.length) throw new Error(`Public text contains contact details: ${leaks.join(", ")}`);
  return { action: "upsert", job };
}

// ── Storage (D1) ────────────────────────────────────────────────────────────

const createSql = `CREATE TABLE IF NOT EXISTS coretado_jobs (
  public_id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  requirements TEXT NOT NULL DEFAULT '',
  profession TEXT NOT NULL DEFAULT '',
  subprofession TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  areas_json TEXT NOT NULL DEFAULT '[]',
  employment_type TEXT,
  work_mode TEXT,
  salary_json TEXT,
  posted_at TEXT NOT NULL,
  valid_through TEXT,
  updated_at TEXT NOT NULL,
  replaces_adam_order_id INTEGER,
  is_active INTEGER NOT NULL DEFAULT 1,
  closed_at TEXT,
  received_at TEXT NOT NULL
)`;
const createIndexSql = "CREATE INDEX IF NOT EXISTS coretado_jobs_active_idx ON coretado_jobs(is_active, posted_at)";

export async function ensureCoretadoSchema() {
  await env.DB.batch([env.DB.prepare(createSql), env.DB.prepare(createIndexSql)]);
}

export function coretadoSlug(job: Pick<CoretadoPublicJob, "title" | "location" | "publicId">) {
  const base = `${job.title} ${job.location}`
    .toLowerCase()
    .replace(/[^a-z0-9֐-׿]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72)
    .replace(/-+$/g, "");
  return `${base || "job"}-c${job.publicId}`;
}

export async function upsertCoretadoJob(job: CoretadoPublicJob) {
  await ensureCoretadoSchema();
  const slug = coretadoSlug(job);
  // Ignore out-of-order deliveries: an older updatedAt never overwrites a newer one.
  await env.DB.prepare(`INSERT INTO coretado_jobs (
    public_id, slug, title, summary, description, requirements, profession, subprofession,
    location, areas_json, employment_type, work_mode, salary_json, posted_at, valid_through,
    updated_at, replaces_adam_order_id, is_active, closed_at, received_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?)
  ON CONFLICT(public_id) DO UPDATE SET
    slug = excluded.slug, title = excluded.title, summary = excluded.summary,
    description = excluded.description, requirements = excluded.requirements,
    profession = excluded.profession, subprofession = excluded.subprofession,
    location = excluded.location, areas_json = excluded.areas_json,
    employment_type = excluded.employment_type, work_mode = excluded.work_mode,
    salary_json = excluded.salary_json, posted_at = excluded.posted_at,
    valid_through = excluded.valid_through, updated_at = excluded.updated_at,
    replaces_adam_order_id = excluded.replaces_adam_order_id,
    is_active = 1, closed_at = NULL, received_at = excluded.received_at
  WHERE excluded.updated_at >= coretado_jobs.updated_at`).bind(
    job.publicId, slug, job.title, job.summary, job.description, job.requirements, job.profession,
    job.subprofession, job.location, JSON.stringify(job.areas), job.employmentType, job.workMode,
    job.salary ? JSON.stringify(job.salary) : null, job.postedAt, job.validThrough, job.updatedAt,
    job.replacesAdamOrderId, new Date().toISOString(),
  ).run();
  return { slug };
}

export async function closeCoretadoJob(publicId: number, closedAt?: string) {
  await ensureCoretadoSchema();
  const result = await env.DB.prepare("UPDATE coretado_jobs SET is_active = 0, closed_at = ? WHERE public_id = ?")
    .bind(closedAt || new Date().toISOString(), publicId).run();
  return { found: (result.meta?.changes ?? 0) > 0 };
}

export type StoredCoretadoJob = CoretadoPublicJob & { slug: string; isActive: boolean; closedAt: string | null };

function rowToJob(row: Record<string, unknown>): StoredCoretadoJob {
  return {
    publicId: Number(row.public_id),
    slug: String(row.slug),
    title: String(row.title),
    summary: String(row.summary || ""),
    description: String(row.description || ""),
    requirements: String(row.requirements || ""),
    profession: String(row.profession || ""),
    subprofession: String(row.subprofession || ""),
    location: String(row.location || ""),
    areas: JSON.parse(String(row.areas_json || "[]")) as string[],
    employmentType: (row.employment_type as EmploymentType | null) || null,
    workMode: (row.work_mode as WorkMode | null) || null,
    salary: row.salary_json ? JSON.parse(String(row.salary_json)) as CoretadoSalary : null,
    postedAt: String(row.posted_at),
    validThrough: row.valid_through ? String(row.valid_through) : null,
    updatedAt: String(row.updated_at),
    replacesAdamOrderId: row.replaces_adam_order_id ? Number(row.replaces_adam_order_id) : null,
    isActive: Number(row.is_active) === 1,
    closedAt: row.closed_at ? String(row.closed_at) : null,
  };
}

/** Active, not past validThrough. */
export async function readCoretadoJobs() {
  await ensureCoretadoSchema();
  const today = new Date().toISOString().slice(0, 10);
  const result = await env.DB.prepare(`SELECT * FROM coretado_jobs
    WHERE is_active = 1 AND (valid_through IS NULL OR substr(valid_through, 1, 10) >= ?)
    ORDER BY posted_at DESC, public_id DESC`).bind(today).all();
  return result.results.map((row) => rowToJob(row as Record<string, unknown>));
}

/** Includes closed jobs, so the page can answer "this job was filled" instead of a bare 404. */
export async function readCoretadoJobBySlug(slug: string) {
  await ensureCoretadoSchema();
  const row = await env.DB.prepare("SELECT * FROM coretado_jobs WHERE slug = ? LIMIT 1").bind(slug).first();
  return row ? rowToJob(row as Record<string, unknown>) : null;
}

/** The Coretado posting that replaced an Adam order, for redirecting old Adam URLs. */
export async function readCoretadoReplacementSlug(adamOrderId: number) {
  await ensureCoretadoSchema();
  const row = await env.DB.prepare("SELECT slug FROM coretado_jobs WHERE replaces_adam_order_id = ? AND is_active = 1 LIMIT 1")
    .bind(adamOrderId).first();
  return row ? String((row as Record<string, unknown>).slug) : null;
}
