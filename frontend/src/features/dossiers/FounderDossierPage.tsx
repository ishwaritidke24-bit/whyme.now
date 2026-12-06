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
  EvidenceClassificationPill,
  FounderInitialsMonogram,
  LoadingSkeleton,
  ResearchStatusBadge,
  WarningChip,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { ContactThesis, FounderDetail, ScoreBreakdown } from '../../types/api';

export function FounderDossierPage() {
  const { id } = useParams<{ id: string }>();
  const founderId = Number(id);
  const navigate = useNavigate();
  const { activeCandidate, activeCandidateId, matches } = useWorkspace();

  const [founder, setFounder] = useState<FounderDetail | null>(null);
  const [thesis, setThesis] = useState<ContactThesis | null>(null);
  const [breakdown, setBreakdown] = useState<ScoreBreakdown | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [creatingLetter, setCreatingLetter] = useState(false);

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
          <ArrowLeft className="h-4 w-4" /> Back to Founder Matches
        </Link>
        <div className="rounded-2xl border border-vermilion/40 bg-vermilion/10 p-6 text-base text-vermilion">
          {error ?? 'Founder research profile not found.'}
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
          <ArrowLeft className="h-4 w-4" /> Back to Founder Matches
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
                  <h1 className="font-serif text-3xl font-normal tracking-tight text-ink sm:text-[42px] sm:leading-tight">
                    {founder.full_name}
                  </h1>
                  <EvidenceClassificationPill status={founder.evidence_status} />
                </div>
                <p className="mt-1.5 text-lg text-graphite">
                  {founder.role} ·{' '}
                  <strong className="font-semibold text-ink">{founder.startup.name}</strong>
                </p>
                <p className="mt-4 text-base leading-relaxed text-ink/90">{founder.bio_summary}</p>

                {founder.background_tags.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {founder.background_tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-rule bg-paper px-3 py-0.5 font-mono text-xs text-graphite"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-rule pt-4 text-xs text-graphite">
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
                  <span className="font-mono">Captured {founder.captured_at}</span>
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-rule bg-paper/75 p-4 text-sm">
              <div className="flex items-center gap-2 font-semibold text-ink">
                <Mail className="h-4 w-4 text-vermilion" />
                How to reach them
              </div>
              {founder.email && founder.email_publicly_listed ? (
                <div className="mt-1.5 space-y-1 text-ink">
                  <p>
                    Publicly listed address:{' '}
                    <span className="font-mono text-xs">{founder.email}</span>
                  </p>
                  <p className="text-xs text-graphite">
                    Ownership verified: {founder.founder_ownership_confirmed ? 'Yes' : 'Not confirmed'}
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
                </div>
              ) : (
                <p className="mt-1.5 text-sm text-graphite">
                  No direct founder email is publicly listed. We never guess personal emails — use
                  verified LinkedIn, X, GitHub, or company careers links above.
                </p>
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

            <p className="mt-4 text-base leading-relaxed text-ink/90">
              {founder.startup.one_liner}
            </p>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-graphite">
                  Core technologies
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {founder.startup.tech_stack_tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-rule bg-paper px-3 py-0.5 font-mono text-xs text-ink"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-graphite">
                  Key focus areas
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {founder.startup.problem_tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-rule bg-white px-3 py-0.5 font-mono text-xs text-graphite"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {founder.startup.is_explicitly_hiring && (
              <div className="mt-6 rounded-2xl border border-evidence/30 bg-evidence/5 p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-evidence">
                  Verified Open Role
                  {founder.startup.hiring_captured_at
                    ? ` · Checked ${founder.startup.hiring_captured_at}`
                    : ''}
                </div>
                <div className="mt-2 space-y-2">
                  {founder.startup.hiring_role_records.length > 0
                    ? founder.startup.hiring_role_records.map((role, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 text-sm"
                        >
                          <span className="font-semibold text-ink">
                            {role.title}
                            {role.location ? ` (${role.location})` : ''}
                          </span>
                          <a
                            href={role.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-evidence hover:underline"
                          >
                            View listing <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      ))
                    : founder.startup.listed_hiring_roles.map((r) => (
                        <div key={r} className="text-sm font-semibold text-ink">
                          {r}
                        </div>
                      ))}
                </div>
              </div>
            )}
          </section>

          {/* Connected Vertical Timeline of Recent Public Developments */}
          <section className="rounded-3xl border border-rule bg-white p-6 shadow-soft sm:p-8">
            <h2 className="font-serif text-3xl text-ink">
              Recent public developments ({founder.signals.length})
            </h2>
            <p className="mt-1 text-sm text-graphite">
              Only updates with a verified publication date count toward your timing score.
            </p>

            <div className="relative mt-6 space-y-5 pl-7 before:absolute before:bottom-3 before:left-2.5 before:top-2 before:w-px before:bg-rule">
              {founder.signals.map((sig) => (
                <article
                  key={sig.id}
                  className="relative rounded-2xl border border-rule bg-paper/55 p-5"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[22px] top-6 h-3 w-3 rounded-full border-2 ${
                      sig.source_published_at
                        ? 'border-vermilion bg-paper'
                        : 'border-graphite bg-cardstock'
                    }`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="rounded-full border border-rule bg-white px-3 py-0.5 font-mono uppercase tracking-wider text-ink">
                      {sig.signal_type.replace('_', ' ')}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-graphite">
                      <span>
                        {sig.source_published_at
                          ? `Published ${sig.source_published_at}`
                          : 'Undated (excluded from timing score)'}
                      </span>
                      <span>· Checked {sig.captured_at}</span>
                    </div>
                  </div>
                  <h3 className="mt-2.5 font-serif text-2xl text-ink">{sig.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink/90">{sig.summary}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule/70 pt-2.5 text-xs text-graphite">
                    <span>
                      Confidence: {sig.confidence} · Review: {sig.review_status.replace(/_/g, ' ')}
                    </span>
                    <a
                      href={sig.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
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
                    Contact Thesis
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
                    <h3 className="font-serif text-xl text-ink">1. Why them</h3>
                    <span className="font-mono text-xs font-semibold text-ink">
                      {thesis.why_them_score.toFixed(1)} / 100
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink/90">
                    {thesis.why_them_summary}
                  </p>
                </section>

                <section className="rounded-2xl border border-rule bg-white p-4">
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-serif text-xl text-ink">2. Your supporting projects</h3>
                    <span className="font-mono text-xs font-semibold text-evidence">
                      {thesis.why_me_score.toFixed(1)} / 100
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
                                {score.toFixed(1)} pts
                              </span>
                            )}
                          </div>
                          {proofObj && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <EvidenceClassificationPill status={proofObj.evidence_status} />
                              {proofObj.source_location && (
                                <span className="font-mono text-xs text-graphite">
                                  {proofObj.source_location}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-rule bg-white p-4">
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-serif text-xl text-ink">3. Timing &amp; freshness</h3>
                    <span className="font-mono text-xs font-semibold text-vermilion">
                      {thesis.why_now_score.toFixed(1)} / 100
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink/90">
                    {thesis.why_now_summary}
                  </p>
                  {primarySignalDetails && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-graphite">
                      <span className="font-mono">
                        {String(primarySignalDetails.age_days)} days old · half-life{' '}
                        {String(primarySignalDetails.half_life_days)}d
                      </span>
                      <a
                        href={String(primarySignalDetails.source_url)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
                      >
                        Signal source <ExternalLink className="h-3.5 w-3.5" />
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
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-vermilion px-5 py-3 text-sm font-semibold text-paper shadow-sm transition-all hover:-translate-y-0.5 hover:bg-ink disabled:opacity-50"
                >
                  {creatingLetter ? 'Opening editor…' : 'Prepare introduction'}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={regenerating}
                  onClick={() => void handleRegenerateThesis()}
                  title="Refresh research score"
                  className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-white px-4 py-3 text-sm font-semibold text-ink hover:bg-cardstock disabled:opacity-50"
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
                  <span>Technical score calculation (ref: {thesis.reference_date})</span>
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
