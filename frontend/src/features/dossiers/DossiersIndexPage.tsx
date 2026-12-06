import { ArrowRight, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  EvidenceClassificationPill,
  FounderInitialsMonogram,
  LoadingSkeleton,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';

export function DossiersIndexPage() {
  const { startups, loadingProfile } = useWorkspace();

  if (loadingProfile) {
    return <LoadingSkeleton rows={4} />;
  }

  return (
    <div className="space-y-8">
      <header className="border-b border-rule pb-6">
        <div className="font-mono text-xs uppercase tracking-[0.18em] text-vermilion">
          Discover · Research Dossiers
        </div>
        <h1 className="mt-2 font-serif text-4xl font-medium tracking-tight text-ink sm:text-[42px]">
          Verified Startup &amp; Founder Profiles
        </h1>
        <p className="mt-2.5 max-w-2xl text-base leading-relaxed text-graphite sm:text-lg">
          Primary-source company records with dated developments, hiring verification, and links
          to each founder&apos;s research profile.
        </p>
      </header>

      {startups.length === 0 ? (
        <div className="border border-dashed border-rule bg-cardstock/50 p-10 text-center text-base text-graphite">
          No curated startups found in the database. Run backend seeding to populate curated records.
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {startups.map((startup) => (
            <article key={startup.id} className="flex flex-col justify-between border border-rule bg-paper p-6">
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-rule pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-serif text-2xl font-medium text-ink">{startup.name}</h2>
                      <EvidenceClassificationPill status={startup.review_status} />
                    </div>
                    <div className="mt-1 text-sm text-graphite">
                      {startup.sector} · {startup.stage} · {startup.city}
                    </div>
                  </div>
                  <a
                    href={startup.website_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-vermilion hover:underline"
                  >
                    Website <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                <p className="mt-4 text-base leading-relaxed text-ink/90">{startup.one_liner}</p>

                <div className="mt-4 flex flex-wrap gap-2">
                  {startup.tech_stack_tags.slice(0, 6).map((t) => (
                    <span
                      key={t}
                      className="border border-rule bg-cardstock/70 px-2.5 py-0.5 font-mono text-xs text-graphite"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 space-y-2.5 border-t border-rule pt-4">
                <div className="flex items-center justify-between text-xs font-medium text-graphite">
                  <span>Founders ({startup.founders.length})</span>
                  <span className="font-mono">{startup.signals.length} public signal(s)</span>
                </div>
                {startup.founders.map((f) => (
                  <Link
                    key={f.id}
                    to={`/founders/${f.id}`}
                    className="flex items-center justify-between border border-rule bg-cardstock/45 px-3.5 py-2.5 transition-colors hover:border-vermilion hover:bg-cardstock"
                  >
                    <div className="flex items-center gap-3">
                      <FounderInitialsMonogram name={f.full_name} size="sm" />
                      <div>
                        <div className="text-sm font-semibold text-ink">{f.full_name}</div>
                        <div className="text-xs text-graphite">{f.role}</div>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-vermilion" />
                  </Link>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
