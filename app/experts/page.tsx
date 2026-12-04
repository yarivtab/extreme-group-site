import type { Metadata } from "next";
import { pageMetadata } from "../seo";
import Link from "next/link";
import { Footer, Header } from "../components";
import { readAdamJobs } from "../../lib/adam-db";
import { JobsExplorer, type PublicJobCard } from "./JobsExplorer";

export const metadata: Metadata = pageMetadata({
  title: "משרות הייטק פתוחות — AI, Data, פיתוח, DevOps וסייבר",
  description: "משרות הייטק פתוחות בחברות מובילות: AI, Data, פיתוח תוכנה, DevOps, ענן וסייבר. התאמה אישית וליווי מקצועי של Extreme עד ההזדמנות הבאה שלכם.",
  path: "/experts",
});

const reasons = [
  { number: "01", title: "מגוון פרויקטים", text: "גישה להזדמנויות בחברות מובילות, בצוותים טכנולוגיים ובפרויקטים שמשפיעים באמת — מתפקידי ליבה ועד אתגרי AI ו־Data." },
  { number: "02", title: "התאמה מקסימלית לתפקיד", text: "אנחנו מסתכלים מעבר למילות מפתח: ניסיון, יכולות, סביבת עבודה, שאיפות והצעד המקצועי הנכון עבורכם." },
  { number: "03", title: "קלות העסקה", text: "תהליך פשוט, ליווי ברור ופחות התעסקות מסביב — כדי שתוכלו להתמקד בעבודה, בצוות ובהתקדמות המקצועית." },
];

function daysSincePublished(value: string | null) {
  if (!value) return 0;
  const published = new Date(`${value}T00:00:00Z`).getTime();
  return Math.max(0, Math.floor((Date.now() - published) / 86_400_000));
}

function workArrangement(description: string): PublicJobCard["workArrangement"] {
  if (/לא\s+היבריד|ללא\s+היבריד|עבודה\s+(?:רק\s+)?מהמשרד|עבודה\s+באתר|on[ -]?site|פרונטלי/i.test(description)) return "לא היברידי";
  if (/היבריד|עבודה\s+מהבית|יומ(?:יים|ים|י)\s+מהבית|יום\s+מהבית|עבודה\s+מרחוק|remote/i.test(description)) return "היברידי";
  return "מודל עבודה לא צוין";
}

export const dynamic = "force-dynamic";

export default async function ExpertsPage() {
  const jobs = await readAdamJobs();
  const publicJobs: PublicJobCard[] = jobs.map((job) => ({
    slug: job.slug,
    title: job.title,
    profession: job.profession,
    subprofession: job.subprofession,
    location: job.location,
    areas: job.areas,
    jobScope: job.jobScope,
    publicSummary: job.publicSummary,
    descriptionText: job.descriptionText,
    daysOpen: daysSincePublished(job.publishedAt),
    workArrangement: workArrangement(job.descriptionText),
  }));
  return <main className="experts-page">
    <Header />

    <section className="experts-hero">
      <div className="shell experts-hero-grid">
        <div className="experts-hero-copy">
          <div className="bilingual-head bilingual-head-hero"><h1>ההזדמנות הבאה שלכם,<br /><em>בהתאמה טובה יותר.</em></h1><p className="kicker">EXTREME EXPERTS</p></div>
          <p>משרות ופרויקטים לאנשים של טכנולוגיה. בחרו תפקיד פתוח או העלו קורות חיים פעם אחת — ואנחנו נחפש את החיבור הנכון עבורכם.</p>
        </div>
        <aside className="experts-resume-card">
          <span>PROFILE / ONE TIME</span>
          <h2>קורות חיים אחד.<br />יותר מהזדמנות אחת.</h2>
          <p>נכיר את הניסיון והכיוון שלכם ונוכל להציע התאמות גם למשרות שאינן מופיעות כרגע באתר.</p>
          <Link className="button primary" href="/intake?track=career">העלאת קורות חיים <span>←</span></Link>
          <small>PDF, DOC או DOCX · מתחילים בכמה דקות</small>
        </aside>
      </div>
    </section>

    <section className="experts-openings shell" id="roles" aria-labelledby="experts-jobs-title">
      <div className="experts-section-head"><div className="bilingual-head"><h2 id="experts-jobs-title">מצאו את התפקיד הבא.</h2><p className="kicker">OPEN OPPORTUNITIES</p></div><p>חפשו לפי תחום או מיקום והיכנסו לפרטים המלאים של כל משרה.</p></div>
      {publicJobs.length ? <JobsExplorer jobs={publicJobs} /> : <div className="experts-empty"><h3>אין כרגע משרות פעילות להצגה.</h3><p>אפשר להעלות קורות חיים ואנחנו נחפש את החיבור הנכון עבורכם.</p></div>}
    </section>

    <section className="experts-why" aria-labelledby="experts-why-title">
      <div className="shell">
        <div className="experts-why-head bilingual-head"><h2 id="experts-why-title">למה מומחים בוחרים לעבוד עם Extreme?</h2><p className="kicker">WHY EXTREME</p></div>
        <div className="experts-reasons">{reasons.map((reason) => <article key={reason.number}><span>{reason.number}</span><h3>{reason.title}</h3><p>{reason.text}</p></article>)}</div>
        <div className="experts-final-line"><p>לא מצאתם כרגע את המשרה המדויקת?</p><Link href="/intake?track=career">העלו קורות חיים ונכיר <span>←</span></Link></div>
      </div>
    </section>

    <Footer />
  </main>;
}
