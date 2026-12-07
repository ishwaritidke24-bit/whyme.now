import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  EmailDiscoveryBadge,
  EmailVerificationBadge,
  FounderInitialsMonogram,
  LoadingSkeleton,
  ResearchStatusBadge,
  WarningChip,
  formatDiscoveryProvider,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { ContactThesis, FounderDetail, ScoreBreakdown } from '../../types/api';
import { getStartupHiringDisplay, rankRolesForCandidate } from '../../utils/hiring';

export function FounderDossierPage() {
  const { id } = useParams<{ id: string }>();
  const founderId = Number(id);
  const navigate = useNavigate();
  const { activeCandidate, activeCandidateId, matches, syntheticDemoOnly, updateFounderInMatches } =
    useWorkspace();

  const [founder, setFounder] = useState<FounderDetail | null>(null);
  const [thesis, setThesis] = useState<ContactThesis | null>(null);
  const [breakdown, setBreakdown] = useState<ScoreBreakdown | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [creatingLetter, setCreatingLetter] = useState(false);
  const [discoveringEmail, setDiscoveringEmail] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  const loadDossier = useCallback(async () => {
    if (!Number.isFinite(founderId)) {
      setError('Invalid founder ID.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const f = await api.getFounder(founderId);
      setFounder(f);

      if (activeCandidateId !== null) {
        let matchRow = matches.find((m) => m.founder.id === founderId);
        if (!matchRow) {
          const allMatches = await api.listRankedFounders(activeCandidateId);
          matchRow = allMatches.find((m) => m.founder.id === founderId);
          if (!matchRow) {
            const calc = await api.calculateMatches(activeCandidateId);
            matchRow = calc.find((m) => m.founder.id === founderId);
          }
        }
        if (matchRow) {
          const [t, sb] = await Promise.all([
            api.getThesis(matchRow.thesis_id),
            api.getScoreBreakdown(matchRow.thesis_id),
          ]);
          setThesis(t);
          setBreakdown(sb);
        }
      } else {
        setThesis(null);
        setBreakdown(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to load founder dossier.');
    } finally {
      setLoading(false);
    }
  }, [founderId, activeCandidateId, matches]);

  useEffect(() => {
    void loadDossier();
  }, [loadDossier]);

  const handleRegenerateThesis = async () => {
    if (!thesis) return;
    setRegenerating(true);
    setError(null);
    try {
      const updated = await api.regenerateThesis(thesis.id);
      const sb = await api.getScoreBreakdown(thesis.id);
      setThesis(updated);
      setBreakdown(sb);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to update research.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleOpenLetterRoom = async () => {
    if (!thesis) return;
    setCreatingLetter(true);
    setError(null);
    try {
      const letter = await api.generateLetter(thesis.id);
      navigate(`/letters/${letter.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to open Letter Room.');
    } finally {
      setCreatingLetter(false);
    }
  };

  const handleDiscoverFounderEmail = async () => {
    if (!founder) return;
    setDiscoveringEmail(true);
    setError(null);
    try {
      const res = await api.discoverFounderEmail(founder.id);
      const patch = {
        email: res.email,
        email_publicly_listed: res.email_publicly_listed,
        email_source_url: res.email_source_url,
        email_discovery_status: res.email_discovery_status,
        email_discovery_provider: res.email_discovery_provider,
        email_discovered_at: res.discovered_at,
        email_discovery_notes: res.email_discovery_notes,
        email_verification_status: res.email ? 'unknown' : founder.email_verification_status,
      };
      setFounder((prev) => (prev ? { ...prev, ...patch } : prev));
      updateFounderInMatches(founder.id, patch);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Founder email discovery failed.');
    } finally {
      setDiscoveringEmail(false);
    }
  };

  const handleVerifyFounderEmail = async () => {
    if (!founder) return;
    setVerifyingEmail(true);
    setError(null);
    try {
      const res = await api.verifyFounderEmail(founder.id, true);
      const patch = {
        email_verification_status: res.email_verification_status,
        email_verification_score: res.email_verification_score,
        email_verification_reason: res.email_verification_reason,
        email_deliverability_checked: res.email_deliverability_checked,
        email_verified_at: res.checked_at,
      };
      setFounder((prev) => (prev ? { ...prev, ...patch } : prev));
      updateFounderInMatches(founder.id, patch);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Truzelo email check failed.');
    } finally {
      setVerifyingEmail(false);
    }
  };

  if (loading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (error || !founder) {
    return (
      <div className="space-y-4">
        <Link
          to="/founders"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-graphite hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Founders
        </Link>
        <div className="rounded-2xl border border-vermilion/40 bg-vermilion/10 p-6 text-base text-vermilion">
          {error ?? 'Founder profile not found.'}
        </div>
      </div>
    );
  }

  const matchedProofs =
    (thesis?.why_me_proof_ids ?? []).map((pid) => {
      const proofObj = activeCandidate?.proofs.find((p) => p.id === pid);
      const breakdownItem = (
        breakdown?.score_breakdown?.why_me as
          | { matched_proofs?: Array<Record<string, unknown>> }
          | undefined
      )?.matched_proofs?.find((x) => Number(x.proof_id) === pid);
      return {
        pid,
        proofObj,
        score: typeof breakdownItem?.proof_score === 'number' ? breakdownItem.proof_score : null,
      };
    }) ?? [];

  const primarySignalDetails = (
    breakdown?.score_breakdown?.why_now as { primary_signal?: Record<string, unknown> } | undefined
  )?.primary_signal;

  const firstGivenName = founder.full_name
    .replace(/^(Dr\.|Mr\.|Ms\.|Mrs\.|Prof\.)\s+/i, '')
    .split(' ')[0];

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/founders"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-graphite hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Founders
        </Link>
      </div>

      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Investigative Research Profile */}
        <div className="min-w-0 space-y-7 lg:col-span-7">
          {/* Founder Masthead Card */}
          <section className="rounded-3xl border border-rule bg-white p-6 shadow-soft sm:p-8">
            <div className="flex items-start gap-4">
              <FounderInitialsMonogram name={founder.full_name} size="lg" />
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="font-serif text-3xl font-normal tracking-tight text-ink sm:text-[40px] sm:leading-tight">
                    {founder.full_name}
                  </h1>
                </div>
                <p className="mt-1 text-base text-graphite sm:text-lg">
                  {founder.role} ·{' '}
                  <strong className="font-semibold text-ink">{founder.startup.name}</strong>
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink/90 sm:text-base">
                  {founder.bio_summary}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-rule pt-3.5 text-xs text-graphite">
                  <a
                    href={founder.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
                  >
                    Founder bio source <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  {founder.linkedin_url && (
                    <a
                      href={founder.linkedin_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-ink hover:text-vermilion"
                    >
                      LinkedIn <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {founder.x_url && (
                    <a
                      href={founder.x_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-ink hover:text-vermilion"
                    >
                      X <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {founder.github_url && (
                    <a
                      href={founder.github_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-ink hover:text-vermilion"
                    >
                      GitHub <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-rule bg-paper/75 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                  <Mail className="h-4 w-4 text-vermilion" />
                  <span>Founder email discovery &amp; check</span>
                  <EmailDiscoveryBadge
                    discoveryStatus={founder.email_discovery_status}
                    email={founder.email_publicly_listed ? founder.email : null}
                    searching={discoveringEmail}
                  />
                </div>
                {!syntheticDemoOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={discoveringEmail}
                      onClick={() => void handleDiscoverFounderEmail()}
                      className="inline-flex items-center gap-1 rounded-lg border border-rule bg-white px-2.5 py-1 text-xs font-semibold text-ink hover:border-vermilion hover:text-vermilion disabled:opacity-50"
                    >
                      {discoveringEmail ? 'Searching…' : 'Find Email'}
                    </button>
                    <button
                      type="button"
                      disabled={
                        verifyingEmail || !founder.email || !founder.email_publicly_listed
                      }
                      onClick={() => void handleVerifyFounderEmail()}
                      title={
                        founder.email && founder.email_publicly_listed
                          ? 'Check this address via Truzelo'
                          : 'Discover a public email first'
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-rule bg-white px-2.5 py-1 text-xs font-semibold text-ink hover:border-vermilion hover:text-vermilion disabled:opacity-45"
                    >
                      <RefreshCw className={`h-3 w-3 ${verifyingEmail ? 'animate-spin' : ''}`} />
                      {verifyingEmail ? 'Checking…' : 'Check Email'}
                    </button>
                  </div>
                )}
              </div>

              {founder.email && founder.email_publicly_listed ? (
                <div className="mt-2.5 space-y-1.5 text-ink">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-ink">
                      {founder.email}
                    </span>
                    <EmailVerificationBadge
                      email={founder.email}
                      status={founder.email_verification_status}
                      deliverabilityChecked={founder.email_deliverability_checked}
                      score={founder.email_verification_score}
                    />
                  </div>
                  <p className="text-xs text-graphite">
                    Discovery source: {formatDiscoveryProvider(founder.email_discovery_provider)}
                    {founder.email_source_url && (
                      <>
                        {' · '}
                        <a
                          href={founder.email_source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-vermilion underline"
                        >
                          Source
                        </a>
                      </>
                    )}
                  </p>
                  {founder.email_verification_status === 'catch_all' && (
                    <p className="text-xs text-ochre">
                      Catch-all domain: accepts all addresses at SMTP; this mailbox is not individually confirmed.
                    </p>
                  )}
                  {founder.email_verification_reason && (
                    <p className="text-xs text-graphite">{founder.email_verification_reason}</p>
                  )}
                </div>
              ) : (
                <div className="mt-2 space-y-1">
                  {founder.email_discovery_notes && (
                    <p className="text-xs text-graphite">{founder.email_discovery_notes}</p>
                  )}
                  <p className="text-xs text-graphite">
                    No direct founder email is publicly listed. Click{' '}
                    <strong className="text-ink">Find Email</strong> to check public sources, or
                    use verified LinkedIn, X, GitHub, or company careers links above.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Company Intelligence */}
          <section className="rounded-3xl border border-rule bg-white p-6 shadow-soft sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-3xl text-ink">What {founder.startup.name} builds</h2>
                <p className="mt-1 text-sm text-graphite">
                  {founder.startup.sector} · {founder.startup.stage} · {founder.startup.city}
                </p>
              </div>
              <div className="flex gap-3 text-xs font-semibold">
                <a
                  href={founder.startup.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-rule px-3.5 py-1.5 text-vermilion hover:border-vermilion"
                >
                  Company site <ExternalLink className="h-3 w-3" />
                </a>
                {founder.startup.careers_url && (
                  <a
                    href={founder.startup.careers_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-rule px-3.5 py-1.5 text-ink hover:border-ink"
                  >
                    Careers <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>

              <p className="mt-3 text-sm leading-relaxed text-ink/90">
                {founder.startup.one_liner}
              </p>

              <details className="mt-4 border-t border-rule pt-3">
                <summary className="cursor-pointer text-xs font-medium text-graphite hover:text-ink">
                  View tech stack &amp; focus areas
                </summary>
                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {founder.startup.tech_stack_tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-rule bg-paper px-2.5 py-0.5 font-mono text-xs text-ink"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  {founder.startup.problem_tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {founder.startup.problem_tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-rule bg-white px-2.5 py-0.5 font-mono text-xs text-graphite"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </details>

            {(() => {
              const hiring = getStartupHiringDisplay(founder.startup);
              const rankedRoles = rankRolesForCandidate(hiring.roles, activeCandidate);
              if (hiring.status === 'open_verified' && rankedRoles.length > 0) {
                return (
                  <div className="mt-6 rounded-2xl border border-evidence/30 bg-evidence/5 p-4">
                    <div className="text-xs font-semibold uppercase tracking-wider text-evidence">
                      Verified Open Roles
                      {founder.startup.hiring_captured_at
                        ? ` · Checked ${founder.startup.hiring_captured_at}`
                        : ''}
                    </div>
                    <div className="mt-2.5 space-y-2.5">
                      {rankedRoles.map((role, idx) => (
                        <div
                          key={`${role.title}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 text-sm"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-ink">
                              {role.title}
                              {role.location ? ` · ${role.location}` : ''}
                            </span>
                            {(role.matchedSkills?.length ?? 0) > 0 && (
                              <div className="mt-0.5 text-xs text-evidence">
                                Skill match: {role.matchedSkills!.join(', ')}
                              </div>
                            )}
                          </div>
                          <a
                            href={role.applyUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-vermilion hover:underline"
                          >
                            Apply <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }
              if (hiring.status === 'general_application_invited' && hiring.generalInviteUrl) {
                return (
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rule bg-paper/75 p-4 text-sm">
                    <span className="font-semibold text-ink">Open to applications</span>
                    <a
                      href={hiring.generalInviteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-vermilion hover:underline"
                    >
                      Careers <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                );
              }
              return null;
            })()}
          </section>

          {/* Clean Public Updates List */}
          <section className="rounded-3xl border border-rule bg-white p-6 shadow-soft sm:p-8">
            <h2 className="font-serif text-2xl text-ink sm:text-3xl">
              Recent company updates ({founder.signals.length})
            </h2>

            <div className="mt-5 divide-y divide-rule">
              {founder.signals.map((sig) => (
                <article key={sig.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-graphite">
                    <span className="font-medium uppercase tracking-wider text-ink/70">
                      {sig.signal_type.replace('_', ' ')}
                    </span>
                    <span>
                      {sig.source_published_at
                        ? `Date: ${sig.source_published_at}`
                        : 'No date listed'}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-serif text-xl text-ink">{sig.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-graphite">{sig.summary}</p>
                  <div className="mt-2">
                    <a
                      href={sig.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-vermilion hover:underline"
                    >
                      Primary source <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>

        {/* Sticky Right Column: Three-Why Contact Thesis Brief */}
        <aside className="min-w-0 lg:sticky lg:top-24 lg:col-span-5">
          {thesis ? (
            <div className="warm-card-glow rounded-3xl border border-ink/15 p-6 shadow-elevated sm:p-7">
              <div className="flex items-start justify-between gap-4 border-b border-rule pb-4">
                <div>
                  <div className="font-mono text-xs uppercase tracking-wider text-vermilion">
                    Founder Profile
                  </div>
                  <h2 className="mt-1 font-serif text-3xl text-ink">
                    Why {firstGivenName} · {founder.startup.name}
                  </h2>
                  <div className="mt-2.5">
                    <ResearchStatusBadge status={thesis.research_status} />
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-medium text-graphite">Match</div>
                  <div className="font-mono text-4xl font-semibold tabular-nums text-vermilion">
                    {thesis.overall_rank_score.toFixed(1)}
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-4">
                <section className="rounded-2xl border border-rule bg-white p-4">
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-serif text-xl text-ink">1. Why this company?</h3>
                    <span className="font-mono text-xs font-semibold text-ink">
                      {Math.round(thesis.why_them_score)} / 100
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink/90">
                    {thesis.why_them_summary}
                  </p>
                </section>

                <section className="rounded-2xl border border-rule bg-white p-4">
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-serif text-xl text-ink">2. Why you?</h3>
                    <span className="font-mono text-xs font-semibold text-evidence">
                      {Math.round(thesis.why_me_score)} / 100
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink/90">
                    {thesis.why_me_summary}
                  </p>
                  {matchedProofs.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-rule pt-3">
                      {matchedProofs.map(({ pid, proofObj, score }) => (
                        <div key={pid} className="rounded-xl bg-paper p-3 text-sm">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-semibold text-ink">
                              {proofObj?.title ?? `Entry #${pid}`}
                            </span>
                            {score !== null && (
                              <span className="font-mono text-xs text-graphite">
                                {Math.round(score)} pts
                              </span>
                            )}
                          </div>
                          {proofObj?.source_location && (
                            <div className="mt-1 font-mono text-xs text-graphite">
                              Source: {proofObj.source_location}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-rule bg-white p-4">
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-serif text-xl text-ink">3. Why now?</h3>
                    <span className="font-mono text-xs font-semibold text-vermilion">
                      {Math.round(thesis.why_now_score)} / 100
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink/90">
                    {thesis.why_now_summary}
                  </p>
                  {primarySignalDetails && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-graphite">
                      <span>How recent: {String(primarySignalDetails.age_days)} days ago</span>
                      <a
                        href={String(primarySignalDetails.source_url)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
                      >
                        Source <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  )}
                </section>
              </div>

              {thesis.evidence_warnings.length > 0 && (
                <div className="mt-5 rounded-2xl border border-ochre/25 bg-ochre/5 p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-ochre">
                    Things to keep in mind
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {thesis.evidence_warnings.map((w) => (
                      <WarningChip key={w} code={w} />
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={creatingLetter}
                  onClick={() => void handleOpenLetterRoom()}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-vermilion px-5 py-3 text-sm font-semibold text-paper transition-colors hover:bg-obsidian disabled:opacity-50"
                >
                  {creatingLetter ? 'Opening draft…' : 'Review email draft'}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={regenerating}
                  onClick={() => void handleRegenerateThesis()}
                  title="Refresh match score"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rule bg-white px-4 py-3 text-sm font-semibold text-ink hover:border-ink disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${regenerating ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              <div className="mt-5 border-t border-rule pt-4">
                <button
                  type="button"
                  onClick={() => setShowBreakdown((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-medium text-graphite hover:text-ink"
                >
                  <span>View score details</span>
                  {showBreakdown ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {showBreakdown && breakdown && (
                  <pre className="mt-3 max-h-64 overflow-auto rounded-xl border border-rule bg-white p-3 font-mono text-xs text-ink">
                    {JSON.stringify(breakdown.score_breakdown, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-3xl border border-rule bg-white p-7 text-center shadow-soft">
              <h2 className="font-serif text-2xl text-ink">
                See why {founder.full_name} matches you
              </h2>
              <p className="mt-2 text-sm text-graphite">
                Upload your resume or pick a sample profile in My Profile to calculate personalized
                alignment and draft a grounded introduction.
              </p>
              <Link
                to="/identity"
                className="mt-5 inline-block rounded-full bg-vermilion px-6 py-2.5 text-sm font-semibold text-paper hover:bg-ink"
              >
                Go to My Profile
              </Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
