import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  Link2,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  EmailReadinessBadge,
  EvidenceClassificationPill,
  LoadingSkeleton,
  ResearchStatusBadge,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type {
  AuditReport,
  CandidateTestSendResponse,
  ContactThesis,
  EmailReadiness,
  EvidenceTable,
  LetterExportResponse,
  OutreachLetter,
} from '../../types/api';

export function LetterRoomPage() {
  const { id } = useParams<{ id: string }>();
  const letterId = Number(id);
  const { activeCandidate } = useWorkspace();

  const [letter, setLetter] = useState<OutreachLetter | null>(null);
  const [thesis, setThesis] = useState<ContactThesis | null>(null);
  const [readiness, setReadiness] = useState<EmailReadiness | null>(null);
  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [channel, setChannel] = useState('linkedin_dm');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Rebind state
  const [bindSentenceIdx, setBindSentenceIdx] = useState<number>(0);
  const [bindEvidenceKey, setBindEvidenceKey] = useState<string>('');

  // Export & Test Send state
  const [exportResult, setExportResult] = useState<LetterExportResponse | null>(null);
  const [testDestination, setTestDestination] = useState('');
  const [testSendResult, setTestSendResult] = useState<CandidateTestSendResponse | null>(null);
  const [sendingTest, setSendingTest] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!Number.isFinite(letterId)) {
      setError('Invalid letter ID.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const l = await api.getLetter(letterId);
      const [t, r, a] = await Promise.all([
        api.getThesis(l.thesis_id),
        api.getReadiness(letterId),
        api.auditLetter(letterId),
      ]);
      setLetter(l);
      setThesis(t);
      setReadiness(r);
      setAuditReport(a);
      setSubject(l.subject);
      setBody(l.body);
      setChannel(l.recommended_channel);
      if (r.candidate_test_email && !testDestination) {
        setTestDestination(r.candidate_test_email);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to load Letter Room.');
    } finally {
      setLoading(false);
    }
  }, [letterId, testDestination]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const evidenceOptions = useMemo(() => {
    if (!thesis) return [];
    const opts: Array<{ key: string; label: string; table: EvidenceTable; id: number }> = [];

    if (thesis.primary_signal) {
      opts.push({
        key: `public_signals:${thesis.primary_signal.id}`,
        label: `Signal #${thesis.primary_signal.id}: ${thesis.primary_signal.title}`,
        table: 'public_signals',
        id: thesis.primary_signal.id,
      });
    }
    opts.push({
      key: `startups:${thesis.startup.id}`,
      label: `Startup #${thesis.startup.id}: ${thesis.startup.name}`,
      table: 'startups',
      id: thesis.startup.id,
    });
    opts.push({
      key: `founders:${thesis.founder.id}`,
      label: `Founder #${thesis.founder.id}: ${thesis.founder.full_name}`,
      table: 'founders',
      id: thesis.founder.id,
    });

    if (activeCandidate && activeCandidate.id === thesis.candidate_id) {
      for (const proof of activeCandidate.proofs) {
        opts.push({
          key: `candidate_proofs:${proof.id}`,
          label: `Proof #${proof.id} (${proof.proof_type}): ${proof.title}`,
          table: 'candidate_proofs',
          id: proof.id,
        });
      }
      opts.push({
        key: `candidate_profiles:${activeCandidate.id}`,
        label: `Candidate Profile #${activeCandidate.id}: ${activeCandidate.full_name}`,
        table: 'candidate_profiles',
        id: activeCandidate.id,
      });
    }
    return opts;
  }, [thesis, activeCandidate]);

  useEffect(() => {
    if (evidenceOptions.length > 0 && !bindEvidenceKey) {
      setBindEvidenceKey(evidenceOptions[0].key);
    }
  }, [evidenceOptions, bindEvidenceKey]);

  const handleSaveAndAudit = async () => {
    if (!letter) return;
    setSaving(true);
    setError(null);
    setStatusNotice(null);
    try {
      const updated = await api.editLetter(letter.id, {
        subject,
        body,
        recommended_channel: channel,
      });
      const [r, a] = await Promise.all([
        api.getReadiness(letter.id),
        api.auditLetter(letter.id),
      ]);
      setLetter(updated);
      setReadiness(r);
      setAuditReport(a);
      setStatusNotice(
        a.flagged_claims.length > 0
          ? `Saved edits. Claim Auditor flagged ${a.flagged_claims.length} issue(s) and reset human review.`
          : 'Saved edits and re-audited claims. Ready for human review sign-off.',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to save and audit draft.');
    } finally {
      setSaving(false);
    }
  };

  const handleBindClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!letter || !bindEvidenceKey) return;
    const [table, rawId] = bindEvidenceKey.split(':');
    setError(null);
    setStatusNotice(null);
    try {
      const audit = await api.bindClaim(letter.id, {
        sentence_index: bindSentenceIdx,
        evidence_table: table as EvidenceTable,
        evidence_id: Number(rawId),
      });
      const [l, r] = await Promise.all([
        api.getLetter(letter.id),
        api.getReadiness(letter.id),
      ]);
      setLetter(l);
      setReadiness(r);
      setAuditReport(audit);
      setStatusNotice(`Bound sentence #${bindSentenceIdx + 1} to ${table}#${rawId} and re-audited.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to bind claim.');
    }
  };

  const handleHumanReviewToggle = async (checked: boolean) => {
    if (!letter) return;
    setError(null);
    setStatusNotice(null);
    try {
      const updated = await api.reviewLetter(letter.id, checked);
      const [r, a] = await Promise.all([
        api.getReadiness(letter.id),
        api.auditLetter(letter.id),
      ]);
      setLetter(updated);
      setReadiness(r);
      setAuditReport(a);
      setStatusNotice(
        checked
          ? 'Human review recorded.'
          : 'Human review cleared.',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Unable to record human review.');
    }
  };

  const handleExport = async (mode: 'copy' | 'export_text') => {
    if (!letter) return;
    setError(null);
    try {
      const res = await api.exportLetter(letter.id, mode);
      setExportResult(res);
      const fullPayload = `Subject: ${res.subject}\n\n${res.body}\n\n---\nCitations:\n${res.citations_text}`;
      if (mode === 'copy' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(fullPayload);
          setStatusNotice('Copied draft + evidence citations to clipboard (logged locally; no email sent).');
        } catch {
          setStatusNotice('Draft prepared for copying below (logged locally; no email sent).');
        }
      } else {
        setStatusNotice('Exported draft and citation ledger below (logged locally; no email sent).');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to export draft.');
    }
  };

  const handleCandidateTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!letter) return;
    setSendingTest(true);
    setError(null);
    setTestSendResult(null);
    try {
      const res = await api.testSendLetter(letter.id, testDestination.trim());
      setTestSendResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Test send rejected.');
    } finally {
      setSendingTest(false);
    }
  };

  if (loading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (!letter || !thesis || !readiness) {
    return (
      <div className="space-y-4">
        <Link to="/letters" className="inline-flex items-center gap-1 font-mono text-xs uppercase">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Letter Room
        </Link>
        <div className="border border-vermilion bg-vermilion/10 p-5 text-sm text-vermilion">
          {error ?? 'Letter draft not found.'}
        </div>
      </div>
    );
  }

  const isDirty = subject !== letter.subject || body !== letter.body || channel !== letter.recommended_channel;
  const sentences = body
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 border-b border-rule pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <Link
              to={`/founders/${thesis.founder.id}`}
              className="inline-flex items-center gap-1 font-mono text-xs uppercase text-graphite hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Founder Dossier
            </Link>
            <span className="font-mono text-[11px] uppercase tracking-widest text-vermilion">
              05 · Letter Room · Draft #{letter.id}
            </span>
          </div>
          <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight">
            To: {thesis.founder.full_name} ({thesis.startup.name})
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ResearchStatusBadge status={thesis.research_status} />
          <EmailReadinessBadge status={readiness.email_readiness_status} />
        </div>
      </div>

      {error && (
        <div role="alert" className="border border-vermilion bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {error}
        </div>
      )}

      {statusNotice && (
        <div role="status" className="border border-ink/30 bg-cardstock px-4 py-2.5 text-sm text-ink">
          {statusNotice}
        </div>
      )}

      {/* Split-Pane Editorial Workspace */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* LEFT PANE: Editable Draft, Citations, Copy/Export & Candidate-Only Test Send */}
        <section className="space-y-5 lg:col-span-7">
          <div className="border border-rule bg-paper p-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                  Subject Line
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-2 text-sm font-medium"
                />
              </div>

              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                  Channel
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="mt-1 w-full border border-rule bg-cardstock/40 px-2.5 py-2 text-sm"
                >
                  <option value="linkedin_dm">LinkedIn DM</option>
                  <option value="x_dm">X / Twitter DM</option>
                  <option value="careers_portal">Careers Portal</option>
                  <option value="email">Email (Founder)</option>
                  <option value="manual_research_channel">Manual Channel</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                  Editable Outreach Body
                </label>
                <span className="font-mono text-[10px] text-graphite">
                  Editing a bound claim invalidates its old binding &amp; resets human review
                </span>
              </div>
              <textarea
                rows={10}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="mt-1 w-full border border-rule bg-cardstock/30 p-3.5 font-sans text-sm leading-relaxed text-ink"
              />
            </div>

            {/* Inline Claim Reference Strip */}
            <div className="border-t border-rule pt-3">
              <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                Claim Citations Preview ([E1]..[En])
              </div>
              <div className="mt-2 space-y-1.5">
                {letter.claim_bindings.map((b) => (
                  <div
                    key={`${b.claim_id}-${b.sentence_index}`}
                    className={`flex items-start gap-2 border px-2.5 py-1.5 text-xs ${
                      b.attribution_status === 'valid'
                        ? 'border-evidence/30 bg-evidence/5'
                        : 'border-vermilion/40 bg-vermilion/5'
                    }`}
                  >
                    <span className="font-mono font-semibold text-vermilion">
                      [E{b.sentence_index + 1}]
                    </span>
                    <span className="flex-1 text-ink">{b.text_span}</span>
                    <span className="font-mono text-[10px] uppercase text-graphite">
                      {b.evidence_table}#{b.evidence_id}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Suggested Contribution Context */}
            <div className="border border-rule bg-cardstock/60 p-3 text-xs">
              <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                Suggested Contribution Grounding (Why Me)
              </div>
              <p className="mt-1 text-ink">{thesis.why_me_summary}</p>
            </div>

            {/* Save/Audit + Separate Copy/Export Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveAndAudit()}
                className="border border-ink bg-ink px-4 py-2 font-mono text-xs uppercase tracking-wider text-paper hover:bg-vermilion hover:border-vermilion disabled:opacity-50"
              >
                {saving
                  ? 'Auditing…'
                  : isDirty
                    ? 'Save & Audit Edited Claims'
                    : 'Re-Run Claim Audit'}
              </button>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleExport('copy')}
                  className="inline-flex items-center gap-1.5 border border-ink bg-cardstock px-3 py-2 font-mono text-xs uppercase tracking-wider text-ink hover:bg-ink hover:text-paper"
                >
                  <ClipboardCopy className="h-3.5 w-3.5" />
                  Copy Draft
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport('export_text')}
                  className="inline-flex items-center gap-1.5 border border-rule bg-paper px-3 py-2 font-mono text-xs uppercase tracking-wider text-ink hover:border-ink"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export w/ Citations
                </button>
              </div>
            </div>
          </div>

          {exportResult && (
            <div className="border border-ink bg-cardstock p-4 text-xs space-y-2">
              <div className="flex items-center justify-between font-mono text-[11px] uppercase">
                <span>Exported Draft ({exportResult.mode}) · No Email Sent</span>
                <span>Readiness: {exportResult.email_readiness_status}</span>
              </div>
              {exportResult.readiness_warnings.length > 0 && (
                <div className="text-ochre">
                  Warnings: {exportResult.readiness_warnings.join(' · ')}
                </div>
              )}
              <pre className="max-h-48 overflow-auto border border-rule bg-paper p-2.5 font-mono text-[11px] whitespace-pre-wrap">
                {`Subject: ${exportResult.subject}\n\n${exportResult.body}\n\n---\n${exportResult.citations_text}`}
              </pre>
            </div>
          )}

          {/* Candidate-Only Safe Test Send */}
          <div className="border border-rule bg-cardstock p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-medium">Candidate-Only SMTP Test Send</h2>
              <span
                className={`font-mono text-[11px] uppercase ${
                  readiness.candidate_test_email_verified ? 'text-evidence' : 'text-ochre'
                }`}
              >
                Test Email:{' '}
                {readiness.candidate_test_email
                  ? `${readiness.candidate_test_email} (${
                      readiness.candidate_test_email_verified ? 'ownership verified' : 'unverified'
                    })`
                  : 'not configured'}
              </span>
            </div>

            <p className="text-xs text-graphite">{readiness.note}</p>

            <form onSubmit={(e) => void handleCandidateTestSend(e)} className="flex flex-wrap gap-2">
              <input
                type="email"
                required
                value={testDestination}
                onChange={(e) => setTestDestination(e.target.value)}
                placeholder="Candidate's own verified test_email"
                className="min-w-[220px] flex-1 border border-rule bg-paper px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={sendingTest || isDirty}
                className="inline-flex items-center gap-1.5 border border-evidence bg-evidence px-4 py-2 font-mono text-xs uppercase tracking-wider text-paper disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
                {sendingTest ? 'Submitting…' : 'Send Test to My Email'}
              </button>
            </form>

            {testSendResult && (
              <div
                className={`border p-3 text-xs ${
                  testSendResult.accepted_by_smtp
                    ? 'border-evidence bg-evidence/10 text-evidence'
                    : 'border-ochre bg-ochre/10 text-ochre'
                }`}
              >
                <div className="font-mono font-semibold uppercase">
                  Status: {testSendResult.status} · accepted_by_smtp:{' '}
                  {String(testSendResult.accepted_by_smtp)}
                </div>
                <p className="mt-1">{testSendResult.message}</p>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE: Evidence Margin Ledger, Audit Flags, Rebinding & Human Review */}
        <aside className="space-y-5 lg:col-span-5">
          {/* Readiness Blockers */}
          <div className="border border-rule bg-cardstock p-4 space-y-2">
            <div className="font-mono text-xs font-semibold uppercase tracking-wider text-ink">
              Email Readiness Audit
            </div>
            {readiness.readiness_blockers.length === 0 ? (
              <div className="flex items-center gap-1.5 text-xs text-evidence">
                <CheckCircle2 className="h-4 w-4" />
                All readiness checks passed for candidate test sending.
              </div>
            ) : (
              <ul className="list-disc space-y-1 pl-4 text-xs text-vermilion">
                {readiness.readiness_blockers.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            )}
            <div className="border-t border-rule pt-2 text-[11px] text-graphite">
              Founder email status: <span className="font-mono">{readiness.founder_email_status}</span>
            </div>
          </div>

          {/* Flagged Claims */}
          <div className="border border-rule bg-paper p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-medium">Claim Auditor</h2>
              <span
                className={`font-mono text-xs ${
                  (auditReport?.flagged_claims.length ?? 0) > 0 ? 'text-vermilion' : 'text-evidence'
                }`}
              >
                {auditReport?.flagged_claims.length ?? 0} Flagged
              </span>
            </div>

            {auditReport?.traceability_note && (
              <p className="border-l-2 border-ink/30 bg-cardstock/60 px-2.5 py-1.5 text-[11px] text-graphite">
                {auditReport.traceability_note}
              </p>
            )}

            {auditReport && auditReport.flagged_claims.length > 0 ? (
              <div className="space-y-2">
                {auditReport.flagged_claims.map((flag, idx) => (
                  <div
                    key={idx}
                    className="border border-vermilion bg-vermilion/10 p-3 text-xs text-vermilion"
                  >
                    <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {flag.sentence_index >= 0
                          ? `Sentence #${flag.sentence_index + 1}`
                          : 'Subject'}{' '}
                        · {flag.reason_code}
                      </span>
                    </div>
                    <p className="mt-1 text-ink">{flag.message}</p>
                    <p className="mt-1 italic text-graphite">“{flag.text_span}”</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-evidence">
                Zero unsupported metrics, contextual additions, or ungrounded hiring claims detected.
              </p>
            )}
          </div>

          {/* Evidence Margin Ledger */}
          <div className="border border-rule bg-paper p-4 space-y-3">
            <h2 className="font-serif text-xl font-medium">Evidence Margin Ledger</h2>
            <div className="space-y-2.5">
              {letter.claim_bindings.map((b) => {
                const srcUrl =
                  (b.bound_snapshot?.source_url as string | undefined) ||
                  (b.bound_snapshot?.hiring_source_url as string | undefined);
                return (
                  <div key={`${b.claim_id}-${b.sentence_index}`} className="border border-rule bg-cardstock/50 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-mono font-semibold text-vermilion">
                        [E{b.sentence_index + 1}] · {b.claim_id}
                      </span>
                      <span
                        className={`font-mono text-[10px] uppercase ${
                          b.attribution_status === 'valid' ? 'text-evidence' : 'text-vermilion'
                        }`}
                      >
                        {b.attribution_status}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] text-ink">
                        {b.evidence_table}#{b.evidence_id}
                      </span>
                      <EvidenceClassificationPill status={b.evidence_classification} />
                    </div>
                    <p className="mt-1.5 text-graphite">“{b.text_span}”</p>
                    {srcUrl && (
                      <a
                        href={srcUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] text-vermilion hover:underline"
                      >
                        Verify Source <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bind / Rebind Claim Form */}
            <form onSubmit={(e) => void handleBindClaim(e)} className="border-t border-rule pt-3 space-y-2">
              <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink">
                <Link2 className="h-3.5 w-3.5" />
                Bind / Rebind Sentence to Evidence
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <select
                  aria-label="Sentence to bind"
                  value={bindSentenceIdx}
                  onChange={(e) => setBindSentenceIdx(Number(e.target.value))}
                  className="border border-rule bg-cardstock/40 px-2 py-1.5 text-xs"
                >
                  {sentences.map((_, idx) => (
                    <option key={idx} value={idx}>
                      Sentence #{idx + 1}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Evidence record"
                  value={bindEvidenceKey}
                  onChange={(e) => setBindEvidenceKey(e.target.value)}
                  className="border border-rule bg-cardstock/40 px-2 py-1.5 text-xs sm:col-span-2"
                >
                  {evidenceOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={!bindEvidenceKey || isDirty}
                className="w-full border border-ink bg-cardstock px-3 py-1.5 font-mono text-xs uppercase text-ink hover:bg-ink hover:text-paper disabled:opacity-40"
              >
                Bind Claim &amp; Re-Audit
              </button>
            </form>
          </div>

          {/* Explicit Human Review Sign-Off */}
          <div className="border border-ink bg-cardstock p-4 space-y-2.5">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-ink">
              <ShieldCheck className="h-4 w-4 text-vermilion" />
              Mandatory Human Review Sign-Off
            </div>
            <p className="text-xs text-graphite">
              Confirm that you inspected every cited source and verified that each sentence matches
              your real work and the company’s public record.
            </p>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={letter.human_reviewed}
                disabled={
                  isDirty ||
                  (!letter.human_reviewed &&
                    (!auditReport?.all_claims_bound || (auditReport?.flagged_claims.length ?? 0) > 0))
                }
                onChange={(e) => void handleHumanReviewToggle(e.target.checked)}
                className="mt-0.5 accent-evidence"
              />
              <span>
                I have reviewed all bound claims and confirm this draft accurately reflects cited
                sources.
              </span>
            </label>
            {letter.human_reviewed_at && (
              <div className="font-mono text-[10px] text-evidence">
                Signed off: {new Date(letter.human_reviewed_at).toLocaleString()}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
