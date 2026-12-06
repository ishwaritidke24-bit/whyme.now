import { useMemo, useState } from 'react';
import { ArrowRight, ExternalLink, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  FounderInitialsMonogram,
  LoadingSkeleton,
  ResearchStatusBadge,
  WarningChip,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';

type SortKey = 'overall' | 'why_me' | 'why_now' | 'why_them';

export function FounderMatchesPage() {
  const { activeCandidate, matches, loadingMatches, loadingProfile } = useWorkspace();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [stage, setStage] = useState('');
  const [hiringOnly, setHiringOnly] = useState(false);
  const [emailOnly, setEmailOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('overall');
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

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = matches.filter((m) => {
      if (sector && m.startup.sector !== sector) return false;
      if (stage && m.startup.stage !== stage) return false;
      if (hiringOnly && !m.startup.is_explicitly_hiring) return false;
      if (emailOnly && !m.founder.email_publicly_listed) return false;
      if (q) {
        const hay = `${m.founder.full_name} ${m.founder.role} ${m.founder.bio_summary} ${m.founder.background_tags.join(' ')} ${m.startup.name} ${m.startup.sector}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'why_me') return b.why_me_score - a.why_me_score;
      if (sortBy === 'why_now') return b.why_now_score - a.why_now_score;
      if (sortBy === 'why_them') return b.why_them_score - a.why_them_score;
      return b.overall_rank_score - a.overall_rank_score;
    });
  }, [matches, search, sector, stage, hiringOnly, emailOnly, sortBy]);

  const handleOpenLetterRoom = async (thesisId: number) => {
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

  if (loadingProfile || loadingMatches) {
    return <LoadingSkeleton rows={5} />;
  }

  if (!activeCandidate) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-rule bg-white p-10 text-center shadow-soft">
        <h1 className="font-serif text-3xl text-ink">No Profile Selected</h1>
        <p className="mt-3 text-base text-graphite">
          Upload your resume or pick a sample profile in My Profile to discover ranked Indian
          startup founders.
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

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-rule pb-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <div className="font-mono text-xs uppercase tracking-[0.18em] text-vermilion">
            Discover · Founder Matches
          </div>
          <h1 className="mt-2 font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
            People <span className="italic">worth reaching out to</span>
          </h1>
          <p className="mt-2.5 text-base leading-relaxed text-graphite sm:text-lg">
            Ranked individual founders with what makes them relevant, what you bring, and why timing
            matters right now.
          </p>
        </div>
        <div className="rounded-full border border-rule bg-white px-4 py-1.5 font-mono text-xs text-graphite">
          {filteredAndSorted.length} of {matches.length} founders
        </div>
      </header>

      {actionError && (
        <div className="rounded-2xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {actionError}
        </div>
      )}

      {/* Filter Bar */}
      <section className="space-y-3 rounded-2xl border border-rule bg-cardstock/50 p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-graphite" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search founder name, background, or startup…"
              className="w-full rounded-xl border border-rule bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={sector}
            onChange={(e) => setSector(e.target.value)}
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
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-xl border border-rule bg-white px-3 py-2 text-sm"
          >
            <option value="overall">Sort: Best Overall Match</option>
            <option value="why_me">Sort: Strongest Proof Fit</option>
            <option value="why_now">Sort: Freshest Signal</option>
            <option value="why_them">Sort: Closest Interest Fit</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1 text-sm text-ink">
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="rounded-xl border border-rule bg-white px-3 py-1.5 text-xs"
          >
            <option value="">All Stages</option>
            {stages.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={hiringOnly}
              onChange={(e) => setHiringOnly(e.target.checked)}
              className="accent-vermilion"
            />
            Verified open role listed
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={emailOnly}
              onChange={(e) => setEmailOnly(e.target.checked)}
              className="accent-vermilion"
            />
            Public email listed
          </label>
        </div>
      </section>

      {/* Editorial Founder Cards */}
      <div className="space-y-5">
        {filteredAndSorted.map((m, idx) => (
          <article
            key={m.thesis_id}
            className="rounded-3xl border border-rule bg-white p-6 shadow-soft transition-all hover:border-ink/25 sm:p-7"
          >
            <div className="flex flex-col justify-between gap-6 lg:flex-row">
              <div className="flex-1 space-y-5">
                <div className="flex items-start gap-4">
                  <FounderInitialsMonogram name={m.founder.full_name} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-cardstock font-mono text-xs font-semibold text-ink">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <Link
                        to={`/founders/${m.founder.id}`}
                        className="font-serif text-3xl text-ink hover:text-vermilion"
                      >
                        {m.founder.full_name}
                      </Link>
                      <ResearchStatusBadge status={m.research_status} />
                    </div>
                    <p className="mt-1 text-base text-graphite">
                      {m.founder.role} at{' '}
                      <strong className="font-semibold text-ink">{m.startup.name}</strong> ·{' '}
                      {m.startup.stage} · {m.startup.city}
                    </p>
                    <p className="mt-2.5 text-sm leading-relaxed text-ink/85">
                      {m.founder.bio_summary}
                    </p>
                  </div>
                </div>

                {/* Clean Three-Why Triad Columns */}
                <div className="grid gap-4 rounded-2xl border border-rule/80 bg-paper/65 p-4 text-sm sm:grid-cols-3">
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-graphite">
                      Why them
                    </div>
                    <p className="mt-1 leading-relaxed text-ink">{m.why_them_summary}</p>
                  </div>
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-evidence">
                      Why you
                    </div>
                    <p className="mt-1 leading-relaxed text-ink">{m.why_me_summary}</p>
                  </div>
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-vermilion">
                      Recent signal
                    </div>
                    <p className="mt-1 leading-relaxed text-ink">{m.why_now_summary}</p>
                    {m.primary_signal?.source_url && (
                      <a
                        href={m.primary_signal.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-vermilion hover:underline"
                      >
                        View source
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>

                {m.evidence_warnings.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {m.evidence_warnings.slice(0, 3).map((w) => (
                      <WarningChip key={w} code={w} />
                    ))}
                  </div>
                )}
              </div>

              {/* Right Column: Clean Match Score & Rounded Actions */}
              <div className="flex flex-col justify-between gap-4 border-t border-rule pt-4 lg:w-60 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div className="flex items-baseline justify-between lg:block lg:text-right">
                  <div>
                    <div className="text-xs font-medium text-graphite">Overall Match</div>
                    <div className="font-mono text-4xl font-semibold tabular-nums text-ink">
                      {m.overall_rank_score.toFixed(1)}
                    </div>
                  </div>
                  <div className="mt-2 flex gap-3 font-mono text-xs text-graphite lg:justify-end">
                    <span>Fit {Math.round(m.why_them_score)}</span>
                    <span>Proof {Math.round(m.why_me_score)}</span>
                    <span>Timing {Math.round(m.why_now_score)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 lg:flex-col">
                  <button
                    type="button"
                    disabled={draftingThesisId === m.thesis_id}
                    onClick={() => void handleOpenLetterRoom(m.thesis_id)}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-vermilion px-5 py-2.5 text-sm font-semibold text-paper shadow-sm transition-all hover:-translate-y-0.5 hover:bg-ink disabled:opacity-50"
                  >
                    {draftingThesisId === m.thesis_id ? 'Preparing…' : 'Prepare introduction'}
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <Link
                    to={`/founders/${m.founder.id}`}
                    className="inline-flex flex-1 items-center justify-center rounded-full border border-ink bg-white px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-cardstock"
                  >
                    View research
                  </Link>
                </div>
              </div>
            </div>
          </article>
        ))}

        {filteredAndSorted.length === 0 && (
          <div className="rounded-3xl border border-rule bg-cardstock/40 p-10 text-center text-base text-graphite">
            No founders match those filters right now. Try clearing one of the filters above.
          </div>
        )}
      </div>
    </div>
  );
}
