import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Crosshair,
  FileEdit,
  HelpCircle,
  RefreshCw,
  Search,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  LoadingSkeleton,
  ResearchStatusBadge,
  WarningChip,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { ResearchStatus } from '../../types/api';
import { SignalFieldPlot, type PlottedStartupPoint } from './SignalFieldPlot';

type FocusFilter = 'all' | 'priority' | 'older' | 'hiring';

function ScoreMeter({
  label,
  score,
  tone = 'ink',
}: {
  label: string;
  score: number;
  tone?: 'evidence' | 'vermilion' | 'ink';
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const barColor =
    tone === 'evidence' ? 'bg-evidence' : tone === 'vermilion' ? 'bg-vermilion' : 'bg-ink';

  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold text-ink">{label}</span>
        <span className="font-mono font-semibold text-ink">{Math.round(clamped)} / 100</span>
      </div>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-cardstock">
        <div
          className={`h-full rounded-full ${barColor} transition-all duration-300`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export function SignalFieldPage() {
  const {
    activeCandidate,
    matches,
    loadingMatches,
    loadingProfile,
    recalculateMatches,
  } = useWorkspace();
  const navigate = useNavigate();

  const [focusFilter, setFocusFilter] = useState<FocusFilter>('all');
  const [sectorFilter, setSectorFilter] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStartupId, setSelectedStartupId] = useState<number | null>(null);
  const [showScoreGuide, setShowScoreGuide] = useState(false);
  const [listOnlySelected, setListOnlySelected] = useState(false);
  const [draftingThesisId, setDraftingThesisId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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

  const focusCounts = useMemo(() => {
    const seenAll = new Set<number>();
    const seenPriority = new Set<number>();
    const seenOlder = new Set<number>();
    const seenHiring = new Set<number>();
    for (const m of matches) {
      seenAll.add(m.startup.id);
      if (m.research_status === 'thesis_supported') seenPriority.add(m.startup.id);
      if (m.research_status === 'signal_stale_warning') seenOlder.add(m.startup.id);
      if (m.startup.is_explicitly_hiring) seenHiring.add(m.startup.id);
    }
    return {
      all: seenAll.size,
      priority: seenPriority.size,
      older: seenOlder.size,
      hiring: seenHiring.size,
    };
  }, [matches]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (focusFilter === 'priority' && m.research_status !== 'thesis_supported') return false;
      if (focusFilter === 'older' && m.research_status !== 'signal_stale_warning') return false;
      if (focusFilter === 'hiring' && !m.startup.is_explicitly_hiring) return false;
      if (sectorFilter && m.startup.sector !== sectorFilter) return false;
      if (stageFilter && m.startup.stage !== stageFilter) return false;
      if (cityFilter && m.startup.city !== cityFilter) return false;
      if (q) {
        const hay = `${m.founder.full_name} ${m.founder.role} ${m.startup.name} ${m.startup.sector} ${m.why_them_summary} ${m.why_me_summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matches, focusFilter, sectorFilter, stageFilter, cityFilter, searchQuery]);

  const selectedStartupMatches = useMemo(() => {
    if (selectedStartupId === null) return [];
    return filteredMatches.filter((m) => m.startup.id === selectedStartupId);
  }, [filteredMatches, selectedStartupId]);

  useEffect(() => {
    if (
      filteredMatches.length > 0 &&
      (selectedStartupId === null || !filteredMatches.some((m) => m.startup.id === selectedStartupId))
    ) {
      setSelectedStartupId(filteredMatches[0].startup.id);
    }
  }, [filteredMatches, selectedStartupId]);

  const displayedListMatches = useMemo(() => {
    if (listOnlySelected && selectedStartupId !== null) {
      return filteredMatches.filter((m) => m.startup.id === selectedStartupId);
    }
    return filteredMatches;
  }, [filteredMatches, listOnlySelected, selectedStartupId]);

  const handlePrepareIntro = async (thesisId: number) => {
    setActionError(null);
    setDraftingThesisId(thesisId);
    try {
      const letter = await api.generateLetter(thesisId);
      navigate(`/letters/${letter.id}`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : 'Failed to prepare introduction.');
    } finally {
      setDraftingThesisId(null);
    }
  };

  if (loadingProfile) {
    return <LoadingSkeleton rows={5} />;
  }

  if (!activeCandidate) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-rule bg-white p-10 text-center shadow-soft">
        <h1 className="font-serif text-3xl text-ink">Start with your background first</h1>
        <p className="mt-3 text-base leading-relaxed text-graphite">
          Upload your resume or pick a sample profile in My Profile so we can plot Indian startups
          and founders around your real work.
        </p>
        <Link
          to="/identity"
          className="mt-6 inline-block rounded-full bg-vermilion px-7 py-3 text-sm font-semibold text-paper hover:bg-ink"
        >
          Go to My Profile
        </Link>
      </div>
    );
  }

  const primaryPreview = selectedStartupMatches[0];
  const highlightedStatus: ResearchStatus | null =
    focusFilter === 'priority'
      ? 'thesis_supported'
      : focusFilter === 'older'
        ? 'signal_stale_warning'
        : null;

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-col gap-4 border-b border-rule pb-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <div className="font-mono text-xs uppercase tracking-[0.18em] text-vermilion">
            Discover · Signal Field
          </div>
          <h1 className="mt-2 font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
            Find founders <span className="italic">worth knowing</span>
          </h1>
          <p className="mt-2.5 text-base leading-relaxed text-graphite sm:text-lg">
            Every node places an Indian startup by how well your background helps{' '}
            <strong className="font-semibold text-ink">(vertical)</strong> and how timely their
            public news is <strong className="font-semibold text-ink">(horizontal)</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowScoreGuide((v) => !v)}
            aria-expanded={showScoreGuide}
            className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-white px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink"
          >
            <HelpCircle className="h-4 w-4 text-vermilion" />
            How scores work
          </button>

          <button
            type="button"
            onClick={() => void recalculateMatches(activeCandidate.id)}
            disabled={loadingMatches}
            className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-white px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-ink hover:text-paper disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingMatches ? 'animate-spin' : ''}`} />
            {loadingMatches ? 'Updating…' : 'Refresh matches'}
          </button>
        </div>
      </header>

      {actionError && (
        <div className="rounded-2xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {actionError}
        </div>
      )}

      {/* Score Explanation Drawer */}
      {showScoreGuide && (
        <section
          aria-label="Score explanation"
          className="animate-rise grid gap-5 rounded-3xl border border-ink/15 bg-cardstock/70 p-6 sm:grid-cols-3"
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
            <div className="text-sm font-semibold text-ink">Overall Match (0–100)</div>
            <p className="mt-1.5 text-sm leading-relaxed text-graphite">
              Weights your concrete project fit highest, followed by shared interest and timely news,
              evaluated reproducibly against{' '}
              <span className="font-mono text-xs">{matches[0]?.reference_date ?? '2026-12-05'}</span>.
            </p>
          </div>
        </section>
      )}

      {/* Quick Focus Pills + Search/Select Strip */}
      <section aria-label="Filter opportunities" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', `All startups (${focusCounts.all})`],
                ['priority', `Priority · Best fit & timely (${focusCounts.priority})`],
                ['older', `Strong fit · Older news (${focusCounts.older})`],
                ['hiring', `Verified open role (${focusCounts.hiring})`],
              ] as Array<[FocusFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFocusFilter(key)}
                className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-all ${
                  focusFilter === key
                    ? 'border-vermilion bg-vermilion text-paper shadow-sm'
                    : 'border-rule bg-white text-ink hover:border-ink/40'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {(sectorFilter || stageFilter || cityFilter || searchQuery || focusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setFocusFilter('all');
                setSectorFilter('');
                setStageFilter('');
                setCityFilter('');
                setSearchQuery('');
              }}
              className="text-xs font-semibold text-vermilion underline underline-offset-4 hover:text-ink"
            >
              Reset all filters
            </button>
          )}
        </div>

        <div className="grid gap-3 rounded-2xl border border-rule bg-cardstock/50 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-graphite" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search startup, founder, or skill…"
              className="w-full rounded-xl border border-rule bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="rounded-xl border border-rule bg-white px-3 py-2 text-sm"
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
            className="rounded-xl border border-rule bg-white px-3 py-2 text-sm"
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
            className="rounded-xl border border-rule bg-white px-3 py-2 text-sm"
          >
            <option value="">All Cities</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Main Two-Column Radar + Sticky Opportunity Brief */}
      {loadingMatches ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="min-w-0 lg:col-span-8">
            <SignalFieldPlot
              matches={filteredMatches}
              selectedStartupId={selectedStartupId}
              onSelectStartup={(pt: PlottedStartupPoint) => setSelectedStartupId(pt.startupId)}
              highlightedStatus={highlightedStatus}
            />
          </div>

          <aside className="warm-card-glow flex min-w-0 flex-col justify-between rounded-3xl border border-rule p-6 shadow-soft lg:sticky lg:top-24 lg:col-span-4">
            {primaryPreview ? (
              <div className="space-y-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-[11px] uppercase tracking-wider text-graphite">
                        Selected Opportunity
                      </div>
                      <h2 className="mt-1 font-serif text-3xl text-ink">
                        {primaryPreview.startup.name}
                      </h2>
                      <p className="mt-0.5 text-sm text-graphite">
                        {primaryPreview.startup.sector} · {primaryPreview.startup.stage} ·{' '}
                        {primaryPreview.startup.city}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-3xl font-semibold tabular-nums text-vermilion">
                        {primaryPreview.overall_rank_score.toFixed(1)}
                      </div>
                      <div className="text-xs text-graphite">Match</div>
                    </div>
                  </div>
                  <div className="mt-3">
                    <ResearchStatusBadge status={primaryPreview.research_status} />
                  </div>
                </div>

                {/* Visual Three-Why Meter Bars */}
                <div className="space-y-4 border-t border-rule pt-4">
                  <div className="space-y-1.5">
                    <ScoreMeter
                      label="1. Interest alignment (Why them)"
                      score={primaryPreview.why_them_score}
                      tone="ink"
                    />
                    <p className="text-xs leading-relaxed text-graphite">
                      {primaryPreview.why_them_summary}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <ScoreMeter
                      label="2. Your matching work (Why you)"
                      score={primaryPreview.why_me_score}
                      tone="evidence"
                    />
                    <p className="text-xs leading-relaxed text-graphite">
                      {primaryPreview.why_me_summary}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <ScoreMeter
                      label="3. Recent signal freshness (Why now)"
                      score={primaryPreview.why_now_score}
                      tone="vermilion"
                    />
                    <p className="text-xs leading-relaxed text-graphite">
                      {primaryPreview.why_now_summary}
                    </p>
                  </div>
                </div>

                {primaryPreview.evidence_warnings.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-t border-rule pt-3">
                    {primaryPreview.evidence_warnings.slice(0, 2).map((w) => (
                      <WarningChip key={w} code={w} />
                    ))}
                  </div>
                )}

                <div className="space-y-2.5 border-t border-rule pt-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-graphite">
                    Founders to reach out to
                  </div>
                  {selectedStartupMatches.map((m) => (
                    <div
                      key={m.founder.id}
                      className="space-y-2.5 rounded-2xl border border-rule bg-paper/70 p-3.5 text-sm"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-ink">{m.founder.full_name}</span>
                        <span className="text-xs text-graphite">{m.founder.role}</span>
                      </div>
                      <div className="flex gap-2">
                        <Link
                          to={`/founders/${m.founder.id}`}
                          className="flex-1 rounded-full border border-ink bg-white py-1.5 text-center text-xs font-semibold text-ink hover:bg-cardstock"
                        >
                          View research
                        </Link>
                        <button
                          type="button"
                          disabled={draftingThesisId === m.thesis_id}
                          onClick={() => void handlePrepareIntro(m.thesis_id)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-vermilion py-1.5 text-xs font-semibold text-paper hover:bg-ink disabled:opacity-50"
                        >
                          <FileEdit className="h-3 w-3" />
                          {draftingThesisId === m.thesis_id ? 'Opening…' : 'Draft intro'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-graphite">
                Select any company node on the Signal Field to inspect founders and scores.
              </p>
            )}
          </aside>
        </div>
      )}

      {/* Synchronized Ranked Founder Matches */}
      <section className="space-y-4 pt-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-3xl text-ink">
              Ranked founder matches ({displayedListMatches.length})
            </h2>
            <p className="mt-1 text-sm text-graphite sm:text-base">
              Ordered by your project fit, shared goals, and timely company momentum.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {selectedStartupId !== null && (
              <button
                type="button"
                onClick={() => setListOnlySelected((v) => !v)}
                className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors ${
                  listOnlySelected
                    ? 'border-ink bg-ink text-paper'
                    : 'border-rule bg-white text-graphite hover:border-ink hover:text-ink'
                }`}
              >
                {listOnlySelected
                  ? `Showing ${primaryPreview?.startup.name ?? 'selected'} only (Show all)`
                  : 'Filter list to selected company'}
              </button>
            )}
            <Link
              to="/founders"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-vermilion hover:underline"
            >
              Open detailed founder cards
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        <div className="space-y-3">
          {displayedListMatches.map((m, idx) => {
            const isRowSelected = m.startup.id === selectedStartupId;
            return (
              <div
                key={m.thesis_id}
                className={`flex flex-col justify-between gap-4 rounded-2xl border p-5 transition-all md:flex-row md:items-center ${
                  isRowSelected
                    ? 'border-vermilion/60 bg-white shadow-soft'
                    : 'border-rule bg-white/80 hover:border-ink/30 hover:bg-white'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-cardstock font-mono text-xs font-semibold text-ink">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <Link
                      to={`/founders/${m.founder.id}`}
                      className="font-serif text-2xl text-ink hover:text-vermilion"
                    >
                      {m.founder.full_name}
                    </Link>
                    <span className="text-sm text-graphite">
                      {m.founder.role} ·{' '}
                      <strong className="font-semibold text-ink">{m.startup.name}</strong>
                    </span>
                    <span className="text-xs text-graphite">
                      {m.startup.stage} · {m.startup.city}
                    </span>
                    {isRowSelected && (
                      <span className="rounded-full bg-vermilion/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-vermilion">
                        Selected on map
                      </span>
                    )}
                  </div>

                  <p className="text-sm leading-relaxed text-ink/90">{m.why_me_summary}</p>
                  <p className="text-xs text-graphite">{m.why_now_summary}</p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  <div className="mr-2 text-right">
                    <div className="font-mono text-2xl font-semibold tabular-nums text-ink">
                      {m.overall_rank_score.toFixed(1)}
                    </div>
                    <div className="font-mono text-xs text-graphite">
                      {Math.round(m.why_them_score)} / {Math.round(m.why_me_score)} /{' '}
                      {Math.round(m.why_now_score)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedStartupId(m.startup.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                      isRowSelected
                        ? 'border-vermilion/40 bg-vermilion/10 text-vermilion'
                        : 'border-rule bg-paper text-graphite hover:border-ink hover:text-ink'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    {isRowSelected ? 'Pinned' : 'Locate on map'}
                  </button>

                  <Link
                    to={`/founders/${m.founder.id}`}
                    className="rounded-full border border-ink bg-white px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-ink hover:text-paper"
                  >
                    View research
                  </Link>
                </div>
              </div>
            );
          })}

          {displayedListMatches.length === 0 && (
            <div className="rounded-2xl border border-rule bg-cardstock/40 p-8 text-center text-sm text-graphite">
              No startups match those filters right now. Try clicking &ldquo;Reset all filters&rdquo;
              above.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
