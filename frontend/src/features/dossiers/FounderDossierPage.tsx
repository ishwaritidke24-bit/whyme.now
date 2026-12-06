import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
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
      setError(err instanceof ApiError ? err.detail : 'Failed to regenerate thesis.');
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
          className="inline-flex items-center gap-1 font-mono text-xs uppercase text-graphite hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Founder Matches
        </Link>
        <div className="border border-vermilion bg-vermilion/10 p-5 text-sm text-vermilion">
          {error ?? 'Founder not found.'}
        </div>
      </div>
    );
  }

  const { startup, signals } = founder;
  const whyThemMatchedInterests = Array.isArray(thesis?.why_them_evidence?.matched_interests)
    ? (thesis?.why_them_evidence?.matched_interests as string[])
    : [];
  const whyMeMatchedProofs = Array.isArray(
    (thesis?.score_breakdown?.why_me as { matched_proofs?: Array<Record<string, unknown>> } | undefined)
      ?.matched_proofs,
  )
    ? ((thesis?.score_breakdown?.why_me as { matched_proofs: Array<Record<string, unknown>> })
        .matched_proofs)
    : [];
  const primarySignalCalc = (
    thesis?.score_breakdown?.why_now as { primary_signal?: Record<string, unknown> } | undefined
  )?.primary_signal;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3">
        <Link
          to="/founders"
          className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-graphite hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Founder Matches
        </Link>
        <div className="font-mono text-[11px] uppercase tracking-widest text-vermilion">
          Research Dossier · {startup.name}
        </div>
      </div>

      {/* Asymmetric Split: Dossier Brief (Left 7) + Three-Why Engine (Right 5) */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* LEFT COLUMN */}
        <div className="space-y-6 lg:col-span-7">
          {/* Founder Profile Block */}
          <section className="border border-rule bg-paper p-5">
            <div className="flex items-start gap-4">
              <FounderInitialsMonogram name={founder.full_name} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-serif text-3xl font-medium tracking-tight">
                    {founder.full_name}
                  </h1>
                  <EvidenceClassificationPill status={founder.evidence_status} />
                </div>
                <p className="mt-0.5 text-sm font-medium text-graphite">
                  {founder.role} · {startup.name}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink">{founder.bio_summary}</p>

                {founder.background_tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {founder.background_tags.map((tag) => (
                      <span
                        key={tag}
                        className="border border-rule bg-cardstock px-2 py-0.5 font-mono text-[11px] text-graphite"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {/* Public Links & Founder Source */}
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-rule pt-3 text-xs">
                  <a
                    href={founder.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-vermilion hover:underline"
                  >
                    Founder Bio Source <ExternalLink className="h-3 w-3" />
                  </a>
                  <span className="font-mono text-[11px] text-graphite">
                    Captured: {founder.captured_at}
                  </span>
                  {founder.linkedin_url && (
                    <a
                      href={founder.linkedin_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-ink hover:text-vermilion"
                    >
                      LinkedIn <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {founder.x_url && (
                    <a
                      href={founder.x_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-ink hover:text-vermilion"
                    >
                      X / Twitter <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {founder.github_url && (
                    <a
                      href={founder.github_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-ink hover:text-vermilion"
                    >
                      GitHub <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Contact Provenance */}
            <div className="mt-4 border-t border-rule bg-cardstock/70 p-3 text-xs">
              <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink">
                <Mail className="h-3.5 w-3.5 text-vermilion" />
                Contact Provenance
              </div>
              {founder.email ? (
                <div className="mt-1 space-y-1">
                  <div className="font-mono text-xs text-ink">{founder.email}</div>
                  <div className="text-graphite">
                    Publicly listed: {String(founder.email_publicly_listed)} · Owner confirmed:{' '}
                    {String(founder.founder_ownership_confirmed)} · Deliverability check:{' '}
                    {founder.email_deliverability_checked}
                  </div>
                  {founder.email_source_url && (
                    <a
                      href={founder.email_source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-vermilion hover:underline"
                    >
                      Email Source <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-graphite">
                  <strong>No publicly listed founder email on record.</strong> WHYME.NOW never guesses
                  or fabricates unverified founder email addresses. Use public LinkedIn, X, GitHub,
                  or company careers routes where available.
                </p>
              )}
            </div>
          </section>

          {/* Company Information & Hiring Verification */}
          <section className="border border-rule bg-paper p-5">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-rule pb-3">
              <div>
                <h2 className="font-serif text-2xl font-medium">{startup.name}</h2>
                <div className="font-mono text-xs text-graphite">
                  {startup.sector} · {startup.stage} · {startup.city}
                </div>
              </div>
              <div className="flex gap-3 text-xs">
                <a
                  href={startup.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-vermilion hover:underline"
                >
                  Website <ExternalLink className="h-3 w-3" />
                </a>
                {startup.careers_url && (
                  <a
                    href={startup.careers_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-ink hover:text-vermilion"
                  >
                    Careers <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>

            <p className="mt-3 text-sm text-ink">{startup.one_liner}</p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                  Technical Stack
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {startup.tech_stack_tags.map((t) => (
                    <span
                      key={t}
                      className="border border-rule bg-cardstock px-2 py-0.5 font-mono text-[11px]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                  Problem Areas
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {startup.problem_tags.map((p) => (
                    <span
                      key={p}
                      className="border border-rule bg-paper px-2 py-0.5 font-mono text-[11px] text-graphite"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Explicit Hiring Evidence */}
            <div className="mt-4 border-t border-rule pt-3 text-xs">
              <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                Hiring Verification
              </div>
              {startup.is_explicitly_hiring && startup.hiring_role_records.length > 0 ? (
                <div className="mt-1.5 space-y-1.5">
                  <div className="text-evidence font-medium">
                    Verified listed roles (captured {startup.hiring_captured_at}):
                  </div>
                  {startup.hiring_role_records.map((role, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 border border-evidence/30 bg-evidence/5 px-3 py-1.5"
                    >
                      <span>
                        <strong>{role.title}</strong> · {role.location}
                      </span>
                      <a
                        href={role.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-evidence hover:underline"
                      >
                        Role Listing <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-graphite">
                  No role-specific hiring listing recorded. Any recent funding or launch signals
                  below are treated strictly as <strong>conversation signals</strong>, not hiring
                  proof.
                </p>
              )}
            </div>
          </section>

          {/* Public Signal Timeline */}
          <section className="border border-rule bg-paper p-5">
            <h2 className="font-serif text-xl font-medium">
              Public Signal Timeline ({signals.length})
            </h2>
            <p className="mt-0.5 text-xs text-graphite">
              Undated signals are displayed for context but excluded from Why Now scoring.
            </p>

            {signals.length === 0 ? (
              <p className="mt-3 text-sm text-graphite">No public signals recorded yet.</p>
            ) : (
              <div className="mt-4 space-y-3 border-l border-rule pl-4">
                {signals.map((sig) => (
                  <article key={sig.id} className="relative border border-rule bg-cardstock/50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="border border-ink/25 bg-paper px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider">
                        {sig.signal_type.replace(/_/g, ' ')}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className={sig.source_published_at ? 'text-ink' : 'text-ochre'}>
                          Published: {sig.source_published_at ?? 'Undated (excluded from Why Now)'}
                        </span>
                        <span className="text-graphite">· Captured: {sig.captured_at}</span>
                      </div>
                    </div>

                    <h3 className="mt-2 font-serif text-lg font-medium text-ink">{sig.title}</h3>
                    <p className="mt-1 text-xs text-ink/85">{sig.summary}</p>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-rule/70 pt-2 font-mono text-[11px]">
                      <div className="flex items-center gap-2">
                        <span>Confidence: {sig.confidence}</span>
                        <span>· Review: {sig.review_status}</span>
                      </div>
                      <a
                        href={sig.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-vermilion hover:underline"
                      >
                        Primary Source <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: THREE-WHY ENGINE & EVIDENCE GAPS */}
        <aside className="space-y-5 lg:col-span-5">
          {!activeCandidate || !thesis ? (
            <div className="border border-rule bg-cardstock p-5">
              <h2 className="font-serif text-xl font-medium">Three-Why Contact Thesis</h2>
              <p className="mt-2 text-sm text-graphite">
                Select or upload a candidate profile in Identity Lab to compute the personalized
                Why Them, Why Me, and Why Now thesis for {founder.full_name}.
              </p>
              <Link
                to="/identity"
                className="mt-3 inline-block border border-vermilion bg-vermilion px-3 py-1.5 font-mono text-xs uppercase text-paper"
              >
                Open Identity Lab
              </Link>
            </div>
          ) : (
            <>
              <section className="border border-ink bg-cardstock p-5 space-y-4">
                <div className="flex items-start justify-between gap-2 border-b border-rule pb-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-widest text-vermilion">
                      Contact Thesis · {activeCandidate.full_name}
                    </div>
                    <div className="mt-1">
                      <ResearchStatusBadge status={thesis.research_status} />
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-[10px] uppercase text-graphite">Rank Score</div>
                    <div className="font-mono text-3xl font-semibold tabular-nums">
                      {thesis.overall_rank_score.toFixed(1)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                  <div className="border border-rule bg-paper p-2">
                    <div className="text-[10px] uppercase text-graphite">Contribution Potential</div>
                    <div className="text-base font-semibold tabular-nums">
                      {thesis.contribution_potential.toFixed(1)}
                    </div>
                  </div>
                  <div className="border border-rule bg-paper p-2">
                    <div className="text-[10px] uppercase text-graphite">Signal Freshness</div>
                    <div className="text-base font-semibold tabular-nums">
                      {thesis.signal_freshness.toFixed(1)}
                    </div>
                  </div>
                </div>

                {/* WHY THEM */}
                <div className="border border-rule bg-paper p-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink">
                      1. WHY THEM
                    </h3>
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {thesis.why_them_score.toFixed(1)} / 100
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink">
                    {thesis.why_them_summary}
                  </p>
                  {whyThemMatchedInterests.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {whyThemMatchedInterests.map((tok) => (
                        <span
                          key={tok}
                          className="border border-rule bg-cardstock px-1.5 py-0.5 font-mono text-[10px]"
                        >
                          {tok}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* WHY ME */}
                <div className="border border-rule bg-paper p-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink">
                      2. WHY ME
                    </h3>
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {thesis.why_me_score.toFixed(1)} / 100
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink">
                    {thesis.why_me_summary}
                  </p>
                  {whyMeMatchedProofs.length > 0 && (
                    <div className="mt-2.5 space-y-2">
                      {whyMeMatchedProofs.map((mp, idx) => (
                        <div
                          key={idx}
                          className="border border-rule bg-cardstock/60 p-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <strong>{String(mp.title)}</strong>
                            <span className="font-mono tabular-nums">
                              {Number(mp.proof_score).toFixed(1)} pts
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <EvidenceClassificationPill status={String(mp.evidence_status)} />
                            <span className="font-mono text-[10px] text-graphite">
                              {String(mp.source_location)}
                            </span>
                            {typeof mp.external_url === 'string' && mp.external_url && (
                              <a
                                href={mp.external_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 font-mono text-[10px] text-vermilion hover:underline"
                              >
                                Proof Link <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* WHY NOW */}
                <div className="border border-rule bg-paper p-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink">
                      3. WHY NOW
                    </h3>
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {thesis.why_now_score.toFixed(1)} / 100
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink">
                    {thesis.why_now_summary}
                  </p>
                  {primarySignalCalc && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2 font-mono text-[10px] text-graphite">
                      <span>
                        Age: {String(primarySignalCalc.age_days)}d · Half-life:{' '}
                        {String(primarySignalCalc.half_life_days)}d · Conf:{' '}
                        {String(primarySignalCalc.confidence)}
                      </span>
                      {typeof primarySignalCalc.source_url === 'string' && (
                        <a
                          href={primarySignalCalc.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-vermilion hover:underline"
                        >
                          Signal Source <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {/* Evidence Gaps Panel */}
                <div className="border border-ochre/45 bg-ochre/5 p-3.5">
                  <div className="flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-ochre">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Evidence Gaps &amp; Guardrails
                  </div>
                  {thesis.evidence_warnings.length === 0 ? (
                    <p className="mt-1 text-xs text-evidence">
                      No evidence gaps flagged on this Contact Thesis.
                    </p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {thesis.evidence_warnings.map((w) => (
                        <WarningChip key={w} code={w} />
                      ))}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={creatingLetter}
                    onClick={() => void handleOpenLetterRoom()}
                    className="flex-1 border border-vermilion bg-vermilion px-4 py-2.5 font-mono text-xs uppercase tracking-wider text-paper hover:opacity-90 disabled:opacity-50"
                  >
                    {creatingLetter ? 'Preparing Draft…' : 'Open Letter Room →'}
                  </button>
                  <button
                    type="button"
                    disabled={regenerating}
                    onClick={() => void handleRegenerateThesis()}
                    className="inline-flex items-center gap-1 border border-ink bg-paper px-3 py-2.5 font-mono text-xs uppercase tracking-wider text-ink hover:bg-ink hover:text-paper disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                    Regenerate
                  </button>
                </div>

                {/* Full Deterministic Breakdown Toggle */}
                {breakdown && (
                  <div className="border-t border-rule pt-3">
                    <button
                      type="button"
                      onClick={() => setShowBreakdown((v) => !v)}
                      className="flex w-full items-center justify-between font-mono text-[11px] uppercase tracking-wider text-graphite hover:text-ink"
                    >
                      <span>Deterministic Score Audit (Ref: {breakdown.reference_date})</span>
                      {showBreakdown ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                    {showBreakdown && (
                      <pre className="mt-2 max-h-64 overflow-auto border border-rule bg-paper p-2.5 font-mono text-[10px] text-ink">
                        {JSON.stringify(breakdown.score_breakdown, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
