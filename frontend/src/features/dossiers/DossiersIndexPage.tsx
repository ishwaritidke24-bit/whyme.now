import { ArrowRight, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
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
    <div className="mx-auto max-w-[1040px] space-y-6">
      <header className="border-b border-rule pb-5">
        <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-vermilion">
          Discover · Companies
        </div>
        <h1 className="mt-1.5 font-serif text-4xl font-normal tracking-tight text-ink sm:text-[44px]">
          Startups &amp; founders directory
        </h1>
        <p className="mt-1.5 text-sm text-graphite sm:text-base">
          Select any founder below to see why they match your work and how to reach out.
        </p>
      </header>

      {startups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-rule bg-cardstock/50 p-10 text-center text-sm text-graphite">
          No startups indexed yet.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {startups.map((startup) => (
            <article
              key={startup.id}
              className="flex flex-col justify-between rounded-2xl border border-rule bg-white p-6 transition-colors hover:border-ink/25"
            >
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-rule pb-3.5">
                  <div>
                    <h2 className="font-serif text-2xl text-ink">{startup.name}</h2>
                    <div className="mt-0.5 text-xs text-graphite">
                      {startup.sector} · {startup.stage} · {startup.city}
                    </div>
                  </div>
                  <a
                    href={startup.website_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-rule px-2.5 py-1 text-xs font-medium text-vermilion hover:border-vermilion"
                  >
                    Website <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                <p className="mt-3.5 text-sm leading-relaxed text-ink/90">{startup.one_liner}</p>
              </div>

              <div className="mt-5 space-y-2 border-t border-rule pt-4">
                {startup.founders.map((f) => (
                  <Link
                    key={f.id}
                    to={`/founders/${f.id}`}
                    className="flex items-center justify-between rounded-xl border border-rule bg-paper/65 px-3.5 py-2.5 transition-colors hover:border-vermilion hover:bg-white"
                  >
                    <div className="flex items-center gap-3">
                      <FounderInitialsMonogram name={f.full_name} size="sm" />
                      <div>
                        <div className="text-sm font-semibold text-ink">{f.full_name}</div>
                        <div className="text-xs text-graphite">{f.role}</div>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-vermilion">
                      View founder
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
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
