import { useMemo, useState } from 'react';
import { ArrowUpRight, ExternalLink, Mail, Search } from 'lucide-react';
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
  const [statusFilter, setStatusFilter] = useState('');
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
      if (statusFilter && m.research_status !== statusFilter) return false;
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
  }, [matches, search, sector, stage, statusFilter, hiringOnly, emailOnly, sortBy]);

  const handleOpenLetterRoom = async (thesisId: number) => {
    setActionError(null);
    setDraftingThesisId(thesisId);
    try {
      const letter = await api.generateLetter(thesisId);
      navigate(`/letters/${letter.id}`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : 'Failed to generate draft.');
    } finally {
      setDraftingThesisId(null);
    }
  };

  if (loadingProfile || loadingMatches) {
    return <LoadingSkeleton rows={5} />;
  }

  if (!activeCandidate) {
    return (
      <div className="border border-rule bg-cardstock p-8 text-center">
        <h1 className="font-serif text-2xl font-medium">No Active Candidate Selected</h1>
        <p className="mt-2 text-sm text-graphite">
          Onboard your CV or load synthetic test candidates in Identity Lab to rank individual
          Indian startup founders.
        </p>
        <Link
          to="/identity"
          className="mt-4 inline-block border border-vermilion bg-vermilion px-4 py-2 font-mono text-xs uppercase tracking-wider text-paper"
        >
          Open Identity Lab
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-rule pb-4 md:flex-row md:items-end md:justify-between">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-widest text-vermilion">
            03 · Ranked Founder Matches
          </span>
          <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight">
            People Discovery &amp; Relevance Ranking
          </h1>
          <p className="mt-1 text-sm text-graphite">
            Every result ranks a specific founder with their individual background, Three-Why
            explanation, dated timing signal, and honest contact route.
          </p>
        </div>
        <div className="font-mono text-xs text-graphite">
          Showing {filteredAndSorted.length} of {matches.length} curated founders
        </div>
      </div>

      {actionError && (
        <div className="border border-vermilion bg-vermilion/10 px-4 py-2 text-sm text-vermilion">
          {actionError}
        </div>
      )}

      {/* Filter & Sort Controls */}
      <section
        aria-label="Founder Filters and Sorting"
        className="space-y-3 border border-rule bg-cardstock p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-graphite" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search founder name, background, or startup…"
              className="w-full border border-rule bg-paper py-1.5 pl-8 pr-3 text-sm"
            />
          </div>

          <select
            aria-label="Filter founder sector"
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
          >
            <option value="">All Sectors</option>
            {sectors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter founder stage"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
          >
            <option value="">All Stages</option>
            {stages.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort founder matches"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
          >
            <option value="overall">Sort: Overall Rank</option>
            <option value="why_me">Sort: Why Me (Proof)</option>
            <option value="why_now">Sort: Why Now (Signal)</option>
            <option value="why_them">Sort: Why Them (Goals)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-ink">
          <select
            aria-label="Filter founder research status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="border border-rule bg-paper px-2.5 py-1 text-xs"
          >
            <option value="">All Readiness States</option>
            <option value="thesis_supported">Thesis Supported</option>
            <option value="incomplete_evidence">Incomplete Evidence</option>
            <option value="signal_stale_warning">Stale Signal</option>
            <option value="discoverable">Discoverable</option>
          </select>

          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={hiringOnly}
              onChange={(e) => setHiringOnly(e.target.checked)}
              className="accent-vermilion"
            />
            <span>Explicitly hiring (with listed role)</span>
          </label>

          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={emailOnly}
              onChange={(e) => setEmailOnly(e.target.checked)}
              className="accent-vermilion"
            />
            <span>Public email listed</span>
          </label>
        </div>
      </section>

      {/* Editorial Ranked People List */}
      {filteredAndSorted.length === 0 ? (
        <div className="border border-dashed border-rule bg-cardstock/40 p-8 text-center text-sm text-graphite">
          No founders match your active filter combination.
        </div>
      ) : (
        <div className="divide-y divide-rule border border-rule bg-paper">
          {filteredAndSorted.map((match, idx) => {
            const { founder, startup, primary_signal } = match;
            const contactRoutes: string[] = [];
            if (founder.email && founder.founder_ownership_confirmed) {
              contactRoutes.push(`Confirmed email (${founder.email})`);
            } else if (founder.email && founder.email_publicly_listed) {
              contactRoutes.push(`Listed email (${founder.email}, owner unconfirmed)`);
            }
            if (founder.linkedin_url) contactRoutes.push('LinkedIn');
            if (founder.x_url) contactRoutes.push('X / Twitter');
            if (founder.github_url) contactRoutes.push('GitHub');

            return (
              <article
                key={match.thesis_id}
                className="grid gap-5 p-5 transition-colors hover:bg-cardstock/40 lg:grid-cols-12"
              >
                {/* Left Identity & Background (7 cols) */}
                <div className="flex gap-4 lg:col-span-7">
                  <div className="flex flex-col items-center gap-2">
                    <span className="font-mono text-xs font-semibold tabular-nums text-vermilion">
                      #{idx + 1}
                    </span>
                    <FounderInitialsMonogram name={founder.full_name} size="md" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <Link
                        to={`/founders/${founder.id}`}
                        className="font-serif text-2xl font-medium text-ink hover:text-vermilion hover:underline"
                      >
                        {founder.full_name}
                      </Link>
                      <span className="text-sm text-graphite">
                        {founder.role} · <strong>{startup.name}</strong>
                      </span>
                    </div>

                    <div className="mt-0.5 font-mono text-[11px] text-graphite">
                      {startup.sector} · {startup.stage} · {startup.city}
                    </div>

                    <p className="mt-2 text-sm text-ink/90">{founder.bio_summary}</p>

                    {founder.background_tags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {founder.background_tags.map((tag) => (
                          <span
                            key={tag}
                            className="border border-rule bg-cardstock px-1.5 py-0.5 font-mono text-[10px] text-graphite"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-3 space-y-1 border-t border-rule/70 pt-2.5 text-xs">
                      <p className="text-ink">
                        <strong className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                          Relevance:{' '}
                        </strong>
                        {match.why_me_summary}
                      </p>
                      <p className="text-graphite">
                        <strong className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                          Signal:{' '}
                        </strong>
                        {primary_signal
                          ? `${primary_signal.title} (${primary_signal.source_published_at ?? 'undated'})`
                          : match.why_now_summary}
                      </p>
                      <p className="flex flex-wrap items-center gap-1.5 text-graphite">
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Contact routes:{' '}
                          {contactRoutes.length > 0
                            ? contactRoutes.join(' · ')
                            : 'No direct email listed — check company website/careers'}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Right Three-Why Scores & Actions (5 cols) */}
                <div className="flex flex-col justify-between gap-4 border-t border-rule pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <ResearchStatusBadge status={match.research_status} />
                      <div className="text-right">
                        <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                          Overall Rank
                        </div>
                        <div className="font-mono text-2xl font-semibold tabular-nums text-ink">
                          {match.overall_rank_score.toFixed(1)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 border border-rule bg-cardstock p-2.5 text-center">
                      <div>
                        <div className="font-mono text-[10px] uppercase text-graphite">
                          Why Them
                        </div>
                        <div className="font-mono text-sm font-semibold tabular-nums">
                          {match.why_them_score.toFixed(1)}
                        </div>
                      </div>
                      <div className="border-x border-rule">
                        <div className="font-mono text-[10px] uppercase text-graphite">Why Me</div>
                        <div className="font-mono text-sm font-semibold tabular-nums">
                          {match.why_me_score.toFixed(1)}
                        </div>
                      </div>
                      <div>
                        <div className="font-mono text-[10px] uppercase text-graphite">Why Now</div>
                        <div className="font-mono text-sm font-semibold tabular-nums">
                          {match.why_now_score.toFixed(1)}
                        </div>
                      </div>
                    </div>

                    {match.evidence_warnings.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {match.evidence_warnings.map((w) => (
                          <WarningChip key={w} code={w} />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Link
                      to={`/founders/${founder.id}`}
                      className="inline-flex items-center gap-1 border border-ink px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-ink hover:bg-ink hover:text-paper"
                    >
                      Open Dossier
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      disabled={draftingThesisId === match.thesis_id}
                      onClick={() => void handleOpenLetterRoom(match.thesis_id)}
                      className="inline-flex items-center gap-1 border border-vermilion bg-vermilion px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-paper hover:opacity-90 disabled:opacity-50"
                    >
                      {draftingThesisId === match.thesis_id ? 'Drafting…' : 'Draft Letter →'}
                    </button>
                    <a
                      href={founder.source_url}
                      target="_blank"
                      rel="noreferrer"
                      title="Open founder primary source"
                      className="inline-flex items-center gap-1 p-1.5 text-xs text-graphite hover:text-vermilion"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
