import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Crosshair,
  ExternalLink,
  FileEdit,
  HelpCircle,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  LoadingSkeleton,
  ResearchStatusBadge,
  WarningChip,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { RankedFounderMatch, ResearchStatus } from '../../types/api';
import { getStartupHiringDisplay } from '../../utils/hiring';
import { SignalFieldPlot, type PlottedStartupPoint } from './SignalFieldPlot';

function buildRelevanceNote(match: RankedFounderMatch): string {
  const me = match.why_me_summary?.trim() ?? '';
  if (me && !/^no matching/i.test(me)) {
    return me;
  }
  return match.why_them_summary?.trim() || 'Matches your selected startup interests.';
}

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
  const [pinnedThesisId, setPinnedThesisId] = useState<number | null>(null);
  const [showScoreGuide, setShowScoreGuide] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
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
      selectedStartupId !== null &&
      !filteredMatches.some((m) => m.startup.id === selectedStartupId)
    ) {
      setSelectedStartupId(null);
      setPinnedThesisId(null);
      setListOnlySelected(false);
    }
  }, [filteredMatches, selectedStartupId]);

  const handleTogglePinRow = (match: RankedFounderMatch) => {
    if (pinnedThesisId === match.thesis_id) {
      setPinnedThesisId(null);
      setSelectedStartupId(null);
      setListOnlySelected(false);
      return;
    }
    setPinnedThesisId(match.thesis_id);
    setSelectedStartupId(match.startup.id);
  };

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
            Discover
          </div>
          <h1 className="mt-2 font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
            Find founders <span className="italic">worth knowing</span>
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-graphite sm:text-base">
            Compare startups by how well your skills match and how recent their company news is.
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
              Horizontal Axis · How recent is this?
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-graphite">
              Shows how recently the company shared a dated product launch, role, or announcement.
              Older updates score lower automatically.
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

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-graphite" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search startup, founder, or skill…"
              className="w-full rounded-xl border border-rule bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMoreFilters((v) => !v)}
            aria-expanded={showMoreFilters}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              showMoreFilters || sectorFilter || stageFilter || cityFilter
                ? 'border-ink bg-obsidian text-paper'
                : 'border-rule bg-white text-ink hover:border-ink/40'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            More filters
          </button>
        </div>

        {(showMoreFilters || sectorFilter || stageFilter || cityFilter) && (
          <div className="grid gap-3 rounded-2xl border border-rule bg-cardstock/50 p-3.5 sm:grid-cols-3">
            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="rounded-xl border border-rule bg-white px-3 py-2 text-sm"
            >
              <option value="">All industries</option>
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
              <option value="">All stages</option>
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
              <option value="">All cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        )}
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
              onSelectStartup={(pt: PlottedStartupPoint) => {
                setSelectedStartupId((cur) => {
                  const next = cur === pt.startupId ? null : pt.startupId;
                  if (next === null) {
                    setListOnlySelected(false);
                  }
                  return next;
                });
                setPinnedThesisId(null);
              }}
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
                      label="1. Why this company?"
                      score={primaryPreview.why_them_score}
                      tone="ink"
                    />
                    <p className="text-xs leading-relaxed text-graphite">
                      {primaryPreview.why_them_summary}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <ScoreMeter
                      label="2. Why you?"
                      score={primaryPreview.why_me_score}
                      tone="evidence"
                    />
                    <p className="text-xs leading-relaxed text-graphite">
                      {primaryPreview.why_me_summary}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <ScoreMeter
                      label="3. How recent is this?"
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

                {(() => {
                  const hiring = getStartupHiringDisplay(primaryPreview.startup);
                  if (hiring.status === 'open_verified' && hiring.roles.length > 0) {
                    return (
                      <div className="space-y-1.5 border-t border-rule pt-3">
                        <div className="text-xs font-semibold uppercase tracking-wider text-evidence">
                          Verified openings
                        </div>
                        {hiring.roles.slice(0, 2).map((role, idx) => (
                          <div
                            key={`${role.title}-${idx}`}
                            className="flex items-baseline justify-between gap-2 text-xs"
                          >
                            <span className="truncate font-medium text-ink">
                              {role.title} · <span className="text-graphite">{role.location}</span>
                            </span>
                            <a
                              href={role.applyUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 font-semibold text-vermilion hover:underline"
                            >
                              Apply <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        ))}
                      </div>
                    );
                  }
                  if (hiring.status === 'general_application_invited' && hiring.generalInviteUrl) {
                    return (
                      <div className="flex items-center justify-between gap-2 border-t border-rule pt-3 text-xs">
                        <span className="font-medium text-ink">Open to applications</span>
                        <a
                          href={hiring.generalInviteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-semibold text-vermilion hover:underline"
                        >
                          Careers <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    );
                  }
                  return null;
                })()}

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
                          className="flex-1 rounded-lg border border-ink/25 bg-white py-1.5 text-center text-xs font-semibold text-ink hover:border-ink"
                        >
                          View founder
                        </Link>
                        <button
                          type="button"
                          disabled={draftingThesisId === m.thesis_id}
                          onClick={() => void handlePrepareIntro(m.thesis_id)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-vermilion py-1.5 text-xs font-semibold text-paper hover:bg-obsidian disabled:opacity-50"
                        >
                          <FileEdit className="h-3 w-3" />
                          {draftingThesisId === m.thesis_id ? 'Opening…' : 'Review email'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2 py-2">
                <div className="font-mono text-[11px] uppercase tracking-wider text-graphite">
                  No startup selected
                </div>
                <p className="text-sm leading-relaxed text-graphite">
                  Click any dot on the Signal Field chart, or press{' '}
                  <strong className="font-semibold text-ink">Pin</strong> on a row below, to inspect
                  match scores and founders.
                </p>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Synchronized Ranked Founder Matches Table */}
      <section className="space-y-4 pt-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-3xl text-ink">
              Ranked founder matches ({displayedListMatches.length})
            </h2>
            <p className="mt-1 text-sm text-graphite">
              Ordered from #1 down by your skills, goals, and recent company activity.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {selectedStartupId !== null && (
              <button
                type="button"
                onClick={() => setListOnlySelected((v) => !v)}
                className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  listOnlySelected
                    ? 'border-ink bg-obsidian text-paper'
                    : 'border-rule bg-white text-graphite hover:border-ink hover:text-ink'
                }`}
              >
                {listOnlySelected
                  ? `Showing ${primaryPreview?.startup.name ?? 'selected'} only (Show all)`
                  : 'Show selected company only'}
              </button>
            )}
            <Link
              to="/founders"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-vermilion hover:underline sm:text-sm"
            >
              Open detailed cards
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {displayedListMatches.length === 0 ? (
          <div className="rounded-2xl border border-rule bg-cardstock/40 p-8 text-center text-sm text-graphite">
            No startups match those filters right now. Try clicking &ldquo;Reset all filters&rdquo;
            above.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-rule bg-white shadow-soft">
            {/* Desktop Clean Ranked Table */}
            <table className="hidden w-full border-collapse text-left md:table">
              <thead>
                <tr className="border-b border-rule bg-cardstock/45 font-mono text-[11px] uppercase tracking-[0.1em] text-graphite">
                  <th scope="col" className="w-16 px-4 py-3 text-center">
                    Rank
                  </th>
                  <th scope="col" className="w-[21%] px-4 py-3">
                    Founder
                  </th>
                  <th scope="col" className="w-[22%] px-4 py-3">
                    Role &amp; Company
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Why relevant to you
                  </th>
                  <th scope="col" className="w-20 px-4 py-3 text-right">
                    Match
                  </th>
                  <th scope="col" className="w-40 px-4 py-3 text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule text-sm">
                {displayedListMatches.map((m, idx) => {
                  const rank = idx + 1;
                  const isRowPinned = pinnedThesisId === m.thesis_id;
                  return (
                    <tr
                      key={m.thesis_id}
                      onClick={() => handleTogglePinRow(m)}
                      className={`cursor-pointer transition-colors ${
                        isRowPinned ? 'bg-vermilion/[0.04]' : 'hover:bg-paper/80'
                      }`}
                    >
                      {/* Explicit Numeric Rank Column */}
                      <td className="px-4 py-4 text-center align-top">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                            rank === 1
                              ? 'bg-obsidian text-paper'
                              : rank <= 3
                                ? 'bg-vermilion/15 text-vermilion'
                                : 'bg-cardstock text-ink'
                          }`}
                        >
                          {rank}
                        </span>
                      </td>

                      {/* Founder Name */}
                      <td className="px-4 py-4 align-top">
                        <Link
                          to={`/founders/${m.founder.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-semibold text-ink hover:text-vermilion hover:underline underline-offset-4"
                        >
                          {m.founder.full_name}
                        </Link>
                        {isRowPinned && (
                          <div className="mt-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-vermilion">
                            Pinned on map
                          </div>
                        )}
                      </td>

                      {/* Role & Company */}
                      <td className="px-4 py-4 align-top">
                        <div className="font-medium text-ink">{m.startup.name}</div>
                        <div className="mt-0.5 text-xs text-graphite">
                          {m.founder.role} · {m.startup.city}
                        </div>
                        {(() => {
                          const hiring = getStartupHiringDisplay(m.startup);
                          if (hiring.status === 'open_verified' && hiring.roles[0]) {
                            const r = hiring.roles[0];
                            return (
                              <div className="mt-1.5 text-xs text-evidence">
                                <span className="font-medium">
                                  {r.title} · {r.location}
                                </span>{' '}
                                <a
                                  href={r.applyUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-0.5 font-semibold text-vermilion hover:underline"
                                >
                                  Apply <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              </div>
                            );
                          }
                          if (hiring.status === 'general_application_invited' && hiring.generalInviteUrl) {
                            return (
                              <div className="mt-1.5 text-xs text-graphite">
                                <span>Open to applications</span>{' '}
                                <a
                                  href={hiring.generalInviteUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-0.5 font-semibold text-vermilion hover:underline"
                                >
                                  Careers <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              </div>
                            );
                          }
                          return null;
                        })()}
                      </td>

                      {/* Concise Relevance Reason */}
                      <td className="px-4 py-4 align-top">
                        <p className="line-clamp-2 text-sm leading-snug text-ink/90">
                          {buildRelevanceNote(m)}
                        </p>
                        {m.primary_signal?.source_published_at && (
                          <p className="mt-1 truncate text-xs text-graphite">
                            Update ({m.primary_signal.source_published_at}): {m.primary_signal.title}
                          </p>
                        )}
                      </td>

                      {/* Single Clear Match Score */}
                      <td className="px-4 py-4 text-right align-top">
                        <span className="font-mono text-base font-semibold tabular-nums text-ink">
                          {m.overall_rank_score.toFixed(1)}
                        </span>
                      </td>

                      {/* Compact Actions */}
                      <td
                        className="px-4 py-4 text-right align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleTogglePinRow(m)}
                            title={isRowPinned ? 'Unpin from chart' : 'Pin company on chart above'}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              isRowPinned
                                ? 'border-vermilion/40 bg-vermilion/10 text-vermilion'
                                : 'border-rule bg-paper text-graphite hover:border-ink hover:text-ink'
                            }`}
                          >
                            <Crosshair className="h-3 w-3" />
                            {isRowPinned ? 'Pinned' : 'Pin'}
                          </button>

                          <Link
                            to={`/founders/${m.founder.id}`}
                            className="rounded-lg border border-ink/25 bg-white px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-ink hover:bg-obsidian hover:text-paper"
                          >
                            View founder
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Mobile Clean Ranked Rows (< 768px) */}
            <div className="divide-y divide-rule md:hidden">
              {displayedListMatches.map((m, idx) => {
                const rank = idx + 1;
                const isRowPinned = pinnedThesisId === m.thesis_id;
                return (
                  <div
                    key={m.thesis_id}
                    className={`flex gap-3 p-4 ${isRowPinned ? 'bg-vermilion/[0.04]' : ''}`}
                  >
                    <div className="flex flex-col items-center pt-0.5">
                      <span className="font-mono text-[9px] uppercase tracking-wider text-graphite">
                        Rank
                      </span>
                      <span
                        className={`mt-1 inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                          rank === 1
                            ? 'bg-obsidian text-paper'
                            : rank <= 3
                              ? 'bg-vermilion/15 text-vermilion'
                              : 'bg-cardstock text-ink'
                        }`}
                      >
                        {rank}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <Link
                          to={`/founders/${m.founder.id}`}
                          className="truncate font-semibold text-ink hover:text-vermilion"
                        >
                          {m.founder.full_name}
                        </Link>
                        <span className="shrink-0 font-mono text-sm font-semibold text-ink">
                          {m.overall_rank_score.toFixed(1)}
                        </span>
                      </div>
                      <div className="text-xs text-graphite">
                        <strong className="font-medium text-ink">{m.startup.name}</strong> ·{' '}
                        {m.founder.role}
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-ink/85">
                        {buildRelevanceNote(m)}
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleTogglePinRow(m)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                            isRowPinned
                              ? 'border-vermilion/40 bg-vermilion/10 text-vermilion'
                              : 'border-rule bg-paper text-graphite'
                          }`}
                        >
                          <Crosshair className="h-3 w-3" />
                          {isRowPinned ? 'Pinned' : 'Pin'}
                        </button>
                        <Link
                          to={`/founders/${m.founder.id}`}
                          className="rounded-lg border border-ink/25 bg-white px-3 py-1 text-xs font-semibold text-ink"
                        >
                          View founder
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
