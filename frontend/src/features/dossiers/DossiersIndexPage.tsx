import { ArrowUpRight, ExternalLink } from 'lucide-react';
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
    <div className="space-y-6">
      <div className="border-b border-rule pb-4">
        <span className="font-mono text-[11px] uppercase tracking-widest text-vermilion">
          04 · Research Dossiers Index
        </span>
        <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight">
          Curated Indian Startups &amp; Founder Sources
        </h1>
        <p className="mt-1 text-sm text-graphite">
          Primary-source company records with dated signals, explicit hiring verification, and
          founder-level dossier links. Select any founder to open their full dossier and Three-Why
          audit.
        </p>
      </div>

      {startups.length === 0 ? (
        <div className="border border-dashed border-rule bg-cardstock/50 p-8 text-center text-sm text-graphite">
          No curated startups found in the database. Run backend seeding to populate curated records.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {startups.map((startup) => (
            <article key={startup.id} className="border border-rule bg-paper p-5">
              <div className="flex items-start justify-between gap-3 border-b border-rule pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif text-2xl font-medium">{startup.name}</h2>
                    <EvidenceClassificationPill status={startup.review_status} />
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-graphite">
                    {startup.sector} · {startup.stage} · {startup.city}
                  </div>
                </div>
                <a
                  href={startup.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-xs text-vermilion hover:underline"
                >
                  Site <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <p className="mt-3 text-sm text-ink/90">{startup.one_liner}</p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {startup.tech_stack_tags.slice(0, 6).map((t) => (
                  <span
                    key={t}
                    className="border border-rule bg-cardstock px-1.5 py-0.5 font-mono text-[10px] text-graphite"
                  >
                    {t}
                  </span>
                ))}
              </div>

              <div className="mt-4 space-y-2 border-t border-rule pt-3">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-graphite">
                  <span>Founders ({startup.founders.length})</span>
                  <span>{startup.signals.length} Sourced Signal(s)</span>
                </div>
                {startup.founders.map((f) => (
                  <Link
                    key={f.id}
                    to={`/founders/${f.id}`}
                    className="flex items-center justify-between border border-rule bg-cardstock/60 px-3 py-2 text-sm transition-colors hover:border-vermilion"
                  >
                    <div className="flex items-center gap-2.5">
                      <FounderInitialsMonogram name={f.full_name} size="sm" />
                      <div>
                        <div className="font-medium text-ink">{f.full_name}</div>
                        <div className="text-xs text-graphite">{f.role}</div>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-vermilion" />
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
