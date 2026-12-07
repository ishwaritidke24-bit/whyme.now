import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ExternalLink, Search, SlidersHorizontal } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  EmailActionabilityBadge,
  EmailDiscoveryBadge,
  EmailVerificationBadge,
  LoadingSkeleton,
  ResearchStatusBadge,
  formatDiscoveryProvider,
} from '../../components/EditorialBadges';
import { LiveDiscoveryPanel } from '../../components/LiveDiscoveryPanel';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { RankedFounderMatch } from '../../types/api';
import { getStartupHiringDisplay, rankRolesForCandidate } from '../../utils/hiring';

type SortKey = 'overall' | 'why_me' | 'why_now' | 'why_them';

function shortMatchReason(match: RankedFounderMatch): string {
  const me = match.why_me_summary?.trim() ?? '';
  if (me && !/^no matching/i.test(me)) {
    return me;
  }
  return match.why_them_summary?.trim() || 'Matches your startup interests.';
}

export function FounderMatchesPage() {
  const {
    activeCandidate,
    matches,
    loadingMatches,
    loadingProfile,
    syntheticDemoOnly,
    updateFounderInMatches,
  } = useWorkspace();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [stage, setStage] = useState('');
  const [hiringOnly, setHiringOnly] = useState(false);
  const [emailOnly, setEmailOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('overall');
  const [showFilters, setShowFilters] = useState(false);
  const [selectedThesisIds, setSelectedThesisIds] = useState<number[]>([]);
  const [batchGenerating, setBatchGenerating] = useState(false);
  const [draftingThesisId, setDraftingThesisId] = useState<number | null>(null);
  const [discoveringFounderId, setDiscoveringFounderId] = useState<number | null>(null);
  const [verifyingFounderId, setVerifyingFounderId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedThesisIds([]);
    setActionError(null);
  }, [activeCandidate?.id]);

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
        const hay = `${m.founder.full_name} ${m.founder.role} ${m.startup.name} ${m.startup.sector}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'why_me') return b.why_me_score - a.why_me_score;
      if (sortBy === 'why_now') return b.why_now_score - a.why_now_score;
      if (sortBy === 'why_them') return b.why_them_score - a.why_them_score;
      return 0;
    });
  }, [matches, search, sector, stage, hiringOnly, emailOnly, sortBy]);

  const handleOpenLetterRoom = async (thesisId: number) => {
    setActionError(null);
    setDraftingThesisId(thesisId);
    try {
      const letter = await api.generateLetter(thesisId);
      navigate(`/letters/${letter.id}`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : 'Could not open email draft.');
    } finally {
      setDraftingThesisId(null);
    }
  };

  const handleToggleSelect = (thesisId: number) => {
    setSelectedThesisIds((prev) =>
      prev.includes(thesisId) ? prev.filter((id) => id !== thesisId) : [...prev, thesisId],
    );
  };

  const handleBatchGenerate = async () => {
    if (!activeCandidate || selectedThesisIds.length === 0) return;
    setActionError(null);
    setBatchGenerating(true);
    try {
      const created = await api.generateBatchLetters(activeCandidate.id, selectedThesisIds);
      if (created[0]) {
        navigate(`/letters/${created[0].id}`);
      } else {
        navigate('/letters');
      }
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : 'Could not generate selected drafts.');
    } finally {
      setBatchGenerating(false);
    }
  };

  const handleFindFounderEmail = async (founderId: number) => {
    setActionError(null);
    setDiscoveringFounderId(founderId);
    try {
      const res = await api.discoverFounderEmail(founderId);
      updateFounderInMatches(founderId, {
        email: res.email,
        email_publicly_listed: res.email_publicly_listed,
        email_source_url: res.email_source_url,
        email_discovery_status: res.email_discovery_status,
        email_discovery_provider: res.email_discovery_provider,
        email_discovered_at: res.discovered_at,
        email_discovery_notes: res.email_discovery_notes,
        email_verification_status: res.email ? 'unknown' : undefined,
      });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : 'Founder email discovery failed.');
    } finally {
      setDiscoveringFounderId(null);
    }
  };

  const handleCheckFounderEmail = async (founderId: number) => {
    setActionError(null);
    setVerifyingFounderId(founderId);
    try {
      const res = await api.verifyFounderEmail(founderId, true);
      updateFounderInMatches(founderId, {
        email_verification_status: res.email_verification_status,
        email_verification_score: res.email_verification_score,
        email_verification_reason: res.email_verification_reason,
        email_deliverability_checked: res.email_deliverability_checked,
        email_verified_at: res.checked_at,
      });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : 'Truzelo email verification failed.');
    } finally {
      setVerifyingFounderId(null);
    }
  };

  if (loadingProfile || loadingMatches) {
    return <LoadingSkeleton rows={5} />;
  }

  if (!activeCandidate) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rule bg-white p-10 text-center shadow-soft">
        <h1 className="font-serif text-3xl text-ink">Add your profile first</h1>
        <p className="mt-2.5 text-sm text-graphite sm:text-base">
          Upload your resume in My Profile to see founders matched to your background.
        </p>
        <Link
          to="/identity?start=upload"
          className="mt-6 inline-block rounded-lg bg-vermilion px-6 py-2.5 text-sm font-semibold text-paper hover:bg-obsidian"
        >
          Upload resume
        </Link>
      </div>
    );
  }

  const activeFilterCount =
    (sector ? 1 : 0) + (stage ? 1 : 0) + (hiringOnly ? 1 : 0) + (emailOnly ? 1 : 0);

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      <header className="flex flex-col gap-3 border-b border-rule pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-vermilion">
            Discover
          </div>
          <h1 className="mt-1.5 font-serif text-4xl font-normal tracking-tight text-ink sm:text-[44px]">
            Founders to contact
          </h1>
          <p className="mt-1.5 text-sm text-graphite sm:text-base">
            Ordered by your skills, goals, and recent company news.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {selectedThesisIds.length > 0 && (
            <button
              type="button"
              disabled={batchGenerating}
              onClick={() => void handleBatchGenerate()}
              className="rounded-lg bg-vermilion px-3.5 py-2 text-xs font-semibold text-paper hover:bg-obsidian disabled:opacity-50"
            >
              {batchGenerating
                ? 'Generating…'
                : `Draft ${selectedThesisIds.length} personalised email${selectedThesisIds.length === 1 ? '' : 's'}`}
            </button>
          )}
          <span className="font-mono text-xs text-graphite">
            {filteredAndSorted.length} founder{filteredAndSorted.length === 1 ? '' : 's'}
          </span>
        </div>
      </header>

      <LiveDiscoveryPanel />

      {actionError && (
        <div className="rounded-xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {actionError}
        </div>
      )}

      {/* Simple Search + Progressive Filters */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-graphite" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search founder or startup…"
              className="w-full rounded-xl border border-rule bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-xl border border-rule bg-white px-3.5 py-2 text-sm"
          >
            <option value="overall">Sort: Best overall</option>
            <option value="why_me">Sort: Best project fit</option>
            <option value="why_now">Sort: Most recent news</option>
            <option value="why_them">Sort: Shared interests</option>
          </select>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              showFilters || activeFilterCount > 0
                ? 'border-ink bg-obsidian text-paper'
                : 'border-rule bg-white text-ink hover:border-ink/40'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
        </div>

        {showFilters && (
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-rule bg-cardstock/45 p-4 text-xs">
            <select
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="rounded-lg border border-rule bg-white px-3 py-1.5 text-xs"
            >
              <option value="">All industries</option>
              {sectors.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              className="rounded-lg border border-rule bg-white px-3 py-1.5 text-xs"
            >
              <option value="">All stages</option>
              {stages.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-ink">
              <input
                type="checkbox"
                checked={hiringOnly}
                onChange={(e) => setHiringOnly(e.target.checked)}
                className="accent-vermilion"
              />
              Has open role listed
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-ink">
              <input
                type="checkbox"
                checked={emailOnly}
                onChange={(e) => setEmailOnly(e.target.checked)}
                className="accent-vermilion"
              />
              Public email available
            </label>
          </div>
        )}
      </section>

      {/* Clean Scannable Founder List */}
      <div className="divide-y divide-rule overflow-hidden rounded-2xl border border-rule bg-white shadow-soft">
        {filteredAndSorted.map((m, idx) => (
          <article
            key={m.thesis_id}
            className="flex flex-col justify-between gap-4 p-5 transition-colors hover:bg-paper/60 sm:flex-row sm:items-center sm:p-6"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <input
                  type="checkbox"
                  aria-label={`Select ${m.founder.full_name} at ${m.startup.name}`}
                  checked={selectedThesisIds.includes(m.thesis_id)}
                  onChange={() => handleToggleSelect(m.thesis_id)}
                  className="h-4 w-4 accent-vermilion"
                />
                <span className="font-mono text-xs font-bold text-vermilion">
                  #{idx + 1}
                </span>
                <Link
                  to={`/founders/${m.founder.id}`}
                  className="font-serif text-2xl text-ink hover:text-vermilion"
                >
                  {m.founder.full_name}
                </Link>
                <span className="text-sm text-graphite">
                  {m.founder.role} · <strong className="font-medium text-ink">{m.startup.name}</strong>
                </span>
                {m.startup.discovery_source === 'live_web_discovery' && (
                  <span className="rounded bg-vermilion/10 px-2 py-0.5 text-[11px] font-semibold text-vermilion">
                    Live Discovery
                  </span>
                )}
                <ResearchStatusBadge status={m.research_status} />
                <EmailActionabilityBadge
                  founder={m.founder}
                  labelOverride={m.email_actionability_label}
                />
                <EmailDiscoveryBadge
                  discoveryStatus={m.founder.email_discovery_status}
                  email={m.founder.email_publicly_listed ? m.founder.email : null}
                  searching={discoveringFounderId === m.founder.id}
                />
                <EmailVerificationBadge
                  email={m.founder.email_publicly_listed ? m.founder.email : null}
                  status={m.founder.email_verification_status}
                  deliverabilityChecked={m.founder.email_deliverability_checked}
                  score={m.founder.email_verification_score}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-graphite">
                {m.founder.email && m.founder.email_publicly_listed ? (
                  <>
                    <span className="font-mono font-medium text-ink">{m.founder.email}</span>
                    <span>· {formatDiscoveryProvider(m.founder.email_discovery_provider)}</span>
                    {m.founder.email_source_url && (
                      <a
                        href={m.founder.email_source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-vermilion hover:underline"
                      >
                        Source
                      </a>
                    )}
                  </>
                ) : (
                  <span>
                    {m.founder.email_discovery_status === 'not_found'
                      ? 'No public email found on checked sources'
                      : 'Email not searched yet'}
                  </span>
                )}
              </div>

              <p className="text-sm leading-relaxed text-ink/90">
                {shortMatchReason(m)}
              </p>

              {m.primary_signal && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-graphite">
                  <span>
                    Recent update
                    {m.primary_signal.source_published_at
                      ? ` (${m.primary_signal.source_published_at})`
                      : ''}
                    : {m.primary_signal.title}
                  </span>
                  {m.primary_signal.source_url && (
                    <a
                      href={m.primary_signal.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
                    >
                      Source <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              {(() => {
                const hiring = getStartupHiringDisplay(m.startup);
                const rankedRoles = rankRolesForCandidate(hiring.roles, activeCandidate);
                if (hiring.status === 'open_verified' && rankedRoles[0]) {
                  const topRole = rankedRoles[0];
                  return (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-evidence">
                      <span className="font-medium">
                        {topRole.title} · {topRole.location}
                      </span>
                      <a
                        href={topRole.applyUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
                      >
                        Apply <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  );
                }
                if (hiring.status === 'general_application_invited' && hiring.generalInviteUrl) {
                  return (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-graphite">
                      <span>Open to applications</span>
                      <a
                        href={hiring.generalInviteUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
                      >
                        Careers <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  );
                }
                return null;
              })()}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-4 border-t border-rule pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
              <div className="text-left sm:text-right">
                <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                  Match
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-ink">
                  {m.overall_rank_score.toFixed(1)}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {!syntheticDemoOnly && (
                  <>
                    <button
                      type="button"
                      disabled={discoveringFounderId === m.founder.id}
                      onClick={() => void handleFindFounderEmail(m.founder.id)}
                      className="rounded-lg border border-rule bg-white px-2.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-vermilion hover:text-vermilion disabled:opacity-50"
                    >
                      {discoveringFounderId === m.founder.id ? 'Searching…' : 'Find Email'}
                    </button>
                    <button
                      type="button"
                      disabled={
                        verifyingFounderId === m.founder.id ||
                        !m.founder.email ||
                        !m.founder.email_publicly_listed
                      }
                      onClick={() => void handleCheckFounderEmail(m.founder.id)}
                      title={
                        m.founder.email && m.founder.email_publicly_listed
                          ? 'Verify discovered email via Truzelo'
                          : 'Find email first'
                      }
                      className="rounded-lg border border-rule bg-white px-2.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-vermilion hover:text-vermilion disabled:opacity-45"
                    >
                      {verifyingFounderId === m.founder.id ? 'Checking…' : 'Check Email'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={draftingThesisId === m.thesis_id}
                  onClick={() => void handleOpenLetterRoom(m.thesis_id)}
                  className="rounded-lg border border-rule bg-paper px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink disabled:opacity-50"
                >
                  {draftingThesisId === m.thesis_id ? 'Opening…' : 'Review email'}
                </button>
                <Link
                  to={`/founders/${m.founder.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-paper transition-colors hover:bg-vermilion"
                >
                  View founder
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </article>
        ))}

        {filteredAndSorted.length === 0 && (
          <div className="p-10 text-center text-sm text-graphite">
            No founders match your filters right now.
          </div>
        )}
      </div>
    </div>
  );
}
