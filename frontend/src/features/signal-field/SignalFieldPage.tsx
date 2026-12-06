import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, HelpCircle, RefreshCw, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  LoadingSkeleton,
  ResearchStatusBadge,
  WarningChip,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import { SignalFieldPlot, type PlottedStartupPoint } from './SignalFieldPlot';

export function SignalFieldPage() {
  const {
    activeCandidate,
    matches,
    loadingMatches,
    loadingProfile,
    recalculateMatches,
  } = useWorkspace();

  const [sectorFilter, setSectorFilter] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStartupId, setSelectedStartupId] = useState<number | null>(null);
  const [showScoreGuide, setShowScoreGuide] = useState(false);

  const sectors = useMemo(
    () => Array.from(new Set(matches.map((m) => m.startup.sector))).sort(),
    [matches],
  );
  const stages = useMemo(
    () => Array.from(new Set(matches.map((m) => m.startup.stage))).sort(),
    [matches],
  );
  const cities = useMemo(
    () => Array.from(new Set(matches.map((m) => m.startup.city))).sort(),
    [matches],
  );

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (sectorFilter && m.startup.sector !== sectorFilter) return false;
      if (stageFilter && m.startup.stage !== stageFilter) return false;
      if (cityFilter && m.startup.city !== cityFilter) return false;
      if (q) {
        const hay = `${m.founder.full_name} ${m.founder.role} ${m.startup.name} ${m.startup.sector} ${m.why_them_summary} ${m.why_me_summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matches, sectorFilter, stageFilter, cityFilter, searchQuery]);

  const selectedStartupMatches = useMemo(() => {
    if (selectedStartupId === null) return [];
    return filteredMatches.filter((m) => m.startup.id === selectedStartupId);
  }, [filteredMatches, selectedStartupId]);

  useEffect(() => {
    if (selectedStartupId === null && filteredMatches.length > 0) {
      setSelectedStartupId(filteredMatches[0].startup.id);
    }
  }, [filteredMatches, selectedStartupId]);

  if (loadingProfile) {
    return <LoadingSkeleton rows={5} />;
  }

  if (!activeCandidate) {
    return (
      <div className="mx-auto max-w-xl border border-rule bg-cardstock/50 p-10 text-center">
        <h1 className="font-serif text-3xl font-medium text-ink">
          Start with your background first
        </h1>
        <p className="mt-3 text-base leading-relaxed text-graphite">
          Upload your resume or pick a sample profile in My Profile so we can rank Indian startups
          and founders around your real work.
        </p>
        <Link
          to="/identity"
          className="mt-6 inline-block bg-vermilion px-6 py-3 text-sm font-medium text-paper hover:bg-ink"
        >
          Go to My Profile
        </Link>
      </div>
    );
  }

  const primaryPreview = selectedStartupMatches[0];

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-col gap-4 border-b border-rule pb-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <div className="font-mono text-xs uppercase tracking-[0.18em] text-vermilion">
            Discover · Signal Field
          </div>
          <h1 className="mt-2 font-serif text-4xl font-medium tracking-tight text-ink sm:text-[42px]">
            Find founders worth knowing
          </h1>
          <p className="mt-2.5 text-base leading-relaxed text-graphite sm:text-lg">
            Explore startups where your experience could matter, and see which opportunities have a
            timely reason to reach out.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowScoreGuide((v) => !v)}
            aria-expanded={showScoreGuide}
            className="inline-flex items-center gap-1.5 border border-rule bg-paper px-3.5 py-2 text-xs font-medium text-ink hover:border-ink"
          >
            <HelpCircle className="h-4 w-4 text-vermilion" />
            How scores work
          </button>

          <button
            type="button"
            onClick={() => void recalculateMatches(activeCandidate.id)}
            disabled={loadingMatches}
            className="inline-flex items-center gap-1.5 border border-ink bg-cardstock px-4 py-2 text-xs font-medium text-ink hover:bg-ink hover:text-paper disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingMatches ? 'animate-spin' : ''}`} />
            {loadingMatches ? 'Updating…' : 'Refresh matches'}
          </button>
        </div>
      </header>

      {/* Explanatory Score Tooltip / Guide */}
      {showScoreGuide && (
        <section
          aria-label="Score explanation"
          className="grid gap-5 border border-ink/20 bg-cardstock/65 p-5 sm:grid-cols-3 sm:p-6"
        >
          <div>
            <div className="text-sm font-semibold text-ink">
              Vertical Axis · How well you could contribute
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-graphite">
              Combines how closely a startup&apos;s work aligns with your goals (Why Them) and how
              well your shipped projects or work roles match their stack (Why Me).
            </p>
          </div>
          <div>
            <div className="text-sm font-semibold text-ink">
              Horizontal Axis · Signal freshness
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-graphite">
              Reflects how recently the company shared a dated product launch, release, hiring role,
              or funding update (Why Now). Undated updates never inflate freshness.
            </p>
          </div>
          <div>
            <div className="text-sm font-semibold text-ink">
              Overall Match (0–100)
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-graphite">
              Weights your concrete project fit highest, followed by shared interest and timely news,
              evaluated reproducibly against reference date{' '}
              <span className="font-mono text-xs">{matches[0]?.reference_date ?? '2026-12-05'}</span>.
            </p>
          </div>
        </section>
      )}

      {/* Calm Filter Bar */}
      <section
        aria-label="Filter opportunities"
        className="grid gap-3 border border-rule bg-cardstock/45 p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-graphite" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search startup, founder, or skill…"
            className="w-full border border-rule bg-paper py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={sectorFilter}
          onChange={(e) => setSectorFilter(e.target.value)}
          className="border border-rule bg-paper px-3 py-2 text-sm"
        >
          <option value="">All Sectors</option>
          {sectors.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="border border-rule bg-paper px-3 py-2 text-sm"
        >
          <option value="">All Stages</option>
          {stages.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="border border-rule bg-paper px-3 py-2 text-sm"
        >
          <option value="">All Cities</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </section>

      {/* Main Two-Column Map + Selected Startup Preview */}
      {loadingMatches ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <SignalFieldPlot
              matches={filteredMatches}
              selectedStartupId={selectedStartupId}
              onSelectStartup={(pt: PlottedStartupPoint) => setSelectedStartupId(pt.startupId)}
            />
          </div>

          <aside className="flex flex-col justify-between border border-rule bg-cardstock/45 p-6 lg:col-span-4">
            {primaryPreview ? (
              <div className="space-y-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-graphite">Selected Opportunity</div>
                      <h2 className="mt-1 font-serif text-2xl font-medium text-ink">
                        {primaryPreview.startup.name}
                      </h2>
                      <p className="mt-0.5 text-sm text-graphite">
                        {primaryPreview.startup.sector} · {primaryPreview.startup.stage} ·{' '}
                        {primaryPreview.startup.city}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-2xl font-semibold tabular-nums text-vermilion">
                        {primaryPreview.overall_rank_score.toFixed(1)}
                      </div>
                      <div className="text-xs text-graphite">Match score</div>
                    </div>
                  </div>
                  <div className="mt-3">
                    <ResearchStatusBadge status={primaryPreview.research_status} />
                  </div>
                </div>

                <div className="space-y-4 border-t border-rule pt-4 text-sm leading-relaxed">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-graphite">
                      Why them
                    </div>
                    <p className="mt-1 text-ink">{primaryPreview.why_them_summary}</p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-graphite">
                      Your proof
                    </div>
                    <p className="mt-1 text-ink">{primaryPreview.why_me_summary}</p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-graphite">
                      Why now
                    </div>
                    <p className="mt-1 text-ink">{primaryPreview.why_now_summary}</p>
                  </div>
                </div>

                {primaryPreview.evidence_warnings.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-t border-rule pt-3">
                    {primaryPreview.evidence_warnings.slice(0, 2).map((w) => (
                      <WarningChip key={w} code={w} />
                    ))}
                  </div>
                )}

                <div className="space-y-2 border-t border-rule pt-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-graphite">
                    Founders to know
                  </div>
                  {selectedStartupMatches.map((m) => (
                    <Link
                      key={m.founder.id}
                      to={`/founders/${m.founder.id}`}
                      className="flex items-center justify-between border border-rule bg-paper px-3.5 py-2.5 text-sm transition-colors hover:border-vermilion"
                    >
                      <div>
                        <span className="font-medium text-ink">{m.founder.full_name}</span>
                        <span className="ml-2 text-xs text-graphite">{m.founder.role}</span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-vermilion">
                        View research
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-graphite">
                Select any company circle on the map to inspect its founders and reasons to reach
                out.
              </p>
            )}
          </aside>
        </div>
      )}

      {/* Ranked Founder Matches Immediately Accessible Below */}
      <section className="space-y-4 border-t border-rule pt-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-medium text-ink sm:text-[28px]">
              Ranked founder matches ({filteredMatches.length})
            </h2>
            <p className="mt-1 text-sm text-graphite sm:text-base">
              Ordered by your project relevance, shared direction, and latest dated company signals.
            </p>
          </div>
          <Link
            to="/founders"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-vermilion hover:underline"
          >
            Open detailed founder list
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="divide-y divide-rule border border-rule bg-paper">
          {filteredMatches.map((m, idx) => (
            <div
              key={m.thesis_id}
              className="flex flex-col justify-between gap-4 p-5 transition-colors hover:bg-cardstock/35 md:flex-row md:items-center"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="font-mono text-xs text-graphite">#{idx + 1}</span>
                  <Link
                    to={`/founders/${m.founder.id}`}
                    className="font-serif text-xl font-medium text-ink hover:text-vermilion"
                  >
                    {m.founder.full_name}
                  </Link>
                  <span className="text-sm text-graphite">
                    {m.founder.role} · <strong className="font-medium text-ink">{m.startup.name}</strong>
                  </span>
                  <span className="text-xs text-graphite">
                    {m.startup.stage} · {m.startup.city}
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-ink/90">{m.why_me_summary}</p>
                <p className="text-xs text-graphite">{m.why_now_summary}</p>
              </div>

              <div className="flex shrink-0 items-center gap-5">
                <div className="text-right">
                  <div className="font-mono text-xl font-semibold tabular-nums text-ink">
                    {m.overall_rank_score.toFixed(1)}
                  </div>
                  <div className="font-mono text-xs text-graphite">
                    {Math.round(m.why_them_score)} / {Math.round(m.why_me_score)} /{' '}
                    {Math.round(m.why_now_score)}
                  </div>
                </div>

                <Link
                  to={`/founders/${m.founder.id}`}
                  className="border border-ink bg-paper px-4 py-2 text-sm font-medium text-ink hover:bg-ink hover:text-paper"
                >
                  View research
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
