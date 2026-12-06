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

interface EvidenceOption {
  key: string;
  label: string;
  table: EvidenceTable;
  id: number;
}

export function LetterRoomPage() {
  const { id } = useParams<{ id: string }>();
  const letterId = Number(id);
  const { activeCandidate, syntheticDemoOnly } = useWorkspace();

  const [letter, setLetter] = useState<OutreachLetter | null>(null);
  const [thesis, setThesis] = useState<ContactThesis | null>(null);
  const [readiness, setReadiness] = useState<EmailReadiness | null>(null);
  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Writing surface state
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [channel, setChannel] = useState('email');
  const [saving, setSaving] = useState(false);

  // Claim rebinding
  const [bindSentenceIdx, setBindSentenceIdx] = useState(0);
  const [bindEvidenceKey, setBindEvidenceKey] = useState('');

  // Export & Candidate-only Test Send
  const [exportResult, setExportResult] = useState<LetterExportResponse | null>(null);
  const [testDestination, setTestDestination] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testSendResult, setTestSendResult] = useState<CandidateTestSendResponse | null>(null);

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
      if (r.candidate_test_email) {
        setTestDestination((prev) => prev || r.candidate_test_email || '');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to load Letter Room.');
    } finally {
      setLoading(false);
    }
  }, [letterId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const evidenceOptions = useMemo<EvidenceOption[]>(() => {
    if (!thesis) return [];
    const opts: EvidenceOption[] = [];

    if (thesis.primary_signal) {
      opts.push({
        key: `public_signals:${thesis.primary_signal.id}`,
        label: `Recent Signal: ${thesis.primary_signal.title}`,
        table: 'public_signals',
        id: thesis.primary_signal.id,
      });
    }
    opts.push({
      key: `startups:${thesis.startup.id}`,
      label: `Company: ${thesis.startup.name}`,
      table: 'startups',
      id: thesis.startup.id,
    });
    opts.push({
      key: `founders:${thesis.founder.id}`,
      label: `Founder: ${thesis.founder.full_name}`,
      table: 'founders',
      id: thesis.founder.id,
    });

    if (activeCandidate && activeCandidate.id === thesis.candidate_id) {
      for (const proof of activeCandidate.proofs) {
        opts.push({
          key: `candidate_proofs:${proof.id}`,
          label: `Your ${proof.proof_type}: ${proof.title}`,
          table: 'candidate_proofs',
          id: proof.id,
        });
      }
      opts.push({
        key: `candidate_profiles:${activeCandidate.id}`,
        label: `Your Profile Summary: ${activeCandidate.full_name}`,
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
          ? `Saved edits. Claim check flagged ${a.flagged_claims.length} issue(s) to review.`
          : 'Saved edits and verified all cited sentences.',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to save and check draft.');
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
      setStatusNotice(`Linked sentence #${bindSentenceIdx + 1} and refreshed fact check.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to link source.');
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
      setStatusNotice(checked ? 'Human review signed off.' : 'Human review cleared.');
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Unable to record sign-off.');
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
          setStatusNotice('Copied draft and source notes to clipboard (logged locally; no email sent).');
        } catch {
          setStatusNotice('Prepared draft below for copying (logged locally; no email sent).');
        }
      } else {
        setStatusNotice('Exported draft and source notes below (logged locally; no email sent).');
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
        <Link to="/letters" className="inline-flex items-center gap-1.5 text-sm text-graphite hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Back to Letter Room
        </Link>
        <div className="border border-vermilion bg-vermilion/10 p-6 text-base text-vermilion">
          {error ?? 'Draft not found.'}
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
    <div className="space-y-6">
      {/* Editorial Writing Header */}
      <header className="flex flex-col gap-4 border-b border-rule pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to={`/founders/${thesis.founder.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-graphite hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" /> Back to {thesis.founder.full_name}&apos;s research
          </Link>
          <h1 className="mt-2 font-serif text-3xl font-medium tracking-tight text-ink sm:text-[40px] sm:leading-tight">
            Introduction to {thesis.founder.full_name}
          </h1>
          <p className="mt-1 text-base text-graphite">
            {thesis.founder.role} at <strong className="font-medium text-ink">{thesis.startup.name}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ResearchStatusBadge status={thesis.research_status} />
          <EmailReadinessBadge status={readiness.email_readiness_status} />
        </div>
      </header>

      {error && (
        <div role="alert" className="border border-vermilion bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {error}
        </div>
      )}
      {statusNotice && (
        <div className="flex items-center gap-2.5 border border-evidence/40 bg-evidence/10 px-4 py-3 text-sm text-evidence">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Split Workspace: Dominant Manuscript Editor Left · Calm Sources & Audit Right */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* LEFT (7 cols): Premium Writing Canvas */}
        <section className="space-y-5 lg:col-span-7">
          <div className="space-y-5 border border-ink/20 bg-paper p-6 sm:p-8 shadow-sm">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium uppercase tracking-wider text-graphite">
                  Subject
                </label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="mt-1.5 w-full border-b border-rule bg-transparent pb-2 font-serif text-lg font-medium text-ink focus:border-vermilion focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-graphite">
                  Channel
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="mt-1.5 w-full border border-rule bg-cardstock/40 px-3 py-2 text-sm"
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium uppercase tracking-wider text-graphite">
                  Your message
                </label>
                <span className="text-xs text-graphite">
                  Editing a cited sentence clears its verification until re-checked
                </span>
              </div>
              <textarea
                rows={11}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="mt-2 w-full border border-rule bg-[#FCFBF7] p-5 font-sans text-[17px] leading-[1.7] text-ink focus:border-vermilion focus:outline-none"
              />
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveAndAudit()}
                className="bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-vermilion disabled:opacity-50"
              >
                {saving
                  ? 'Checking claims…'
                  : isDirty
                    ? 'Save & Check Claims'
                    : 'Re-Run Claim Check'}
              </button>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleExport('copy')}
                  className="inline-flex items-center gap-1.5 border border-rule bg-paper px-4 py-2.5 text-sm font-medium text-ink hover:border-ink hover:bg-cardstock"
                >
                  <ClipboardCopy className="h-4 w-4" />
                  Copy Draft
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport('export_text')}
                  className="inline-flex items-center gap-1.5 border border-ink bg-paper px-4 py-2.5 text-sm font-medium text-ink hover:bg-cardstock"
                >
                  <Download className="h-4 w-4" />
                  Export w/ Citations
                </button>
              </div>
            </div>
          </div>

          {/* Export Output Card */}
          {exportResult && (
            <div className="border border-evidence/40 bg-paper p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
                <span className="text-sm font-semibold text-evidence">
                  Exported Draft ({exportResult.mode})
                </span>
                <span className="font-mono text-xs text-graphite">
                  Logged locally · No email sent
                </span>
              </div>
              {exportResult.readiness_warnings.length > 0 && (
                <p className="mt-3 text-xs text-ochre">
                  Note: {exportResult.readiness_warnings.join(' · ')}
                </p>
              )}
              <pre className="mt-3 max-h-72 overflow-auto border border-rule bg-cardstock/35 p-4 font-sans text-sm leading-relaxed whitespace-pre-wrap text-ink">
                {`Subject: ${exportResult.subject}\n\n${exportResult.body}\n\n---\nCitations:\n${exportResult.citations_text}`}
              </pre>
            </div>
          )}

          {/* Progressive Disclosure: Candidate-Only SMTP Test Send */}
          <details className="border border-rule bg-cardstock/40 p-5">
            <summary className="flex cursor-pointer items-center justify-between text-sm font-medium text-ink">
              <span className="inline-flex items-center gap-2">
                <Send className="h-4 w-4 text-graphite" />
                Send yourself an email preview (optional)
              </span>
              <span className="font-mono text-xs text-graphite">
                {readiness.candidate_test_email_verified ? 'Verified' : 'Unverified'}
              </span>
            </summary>

            <div className="mt-4 space-y-3 border-t border-rule pt-4">
              <p className="text-sm text-graphite">
                Direct founder emailing is turned off by design. To preview formatting in your own
                inbox, verify your personal test email in{' '}
                <Link to="/identity" className="text-vermilion underline">
                  My Profile
                </Link>
                . Copy &amp; Export above work independently anytime.
              </p>

              {syntheticDemoOnly ? (
                <div className="border border-ochre/35 bg-ochre/10 p-3 text-xs text-ink">
                  Outbound SMTP test sending is disabled in public synthetic demo mode. Use Copy
                  Draft or Export w/ Citations above.
                </div>
              ) : (
                <form onSubmit={handleCandidateTestSend} className="flex flex-wrap gap-2.5">
                  <input
                    type="email"
                    required
                    value={testDestination}
                    onChange={(e) => setTestDestination(e.target.value)}
                    placeholder="your-verified-test-email@domain.com"
                    className="min-w-[240px] flex-1 border border-rule bg-paper px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sendingTest || !testDestination.trim()}
                    className="inline-flex items-center gap-1.5 bg-evidence px-4 py-2 text-sm font-medium text-paper hover:bg-ink disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {sendingTest ? 'Sending…' : 'Send Test to My Email'}
                  </button>
                </form>
              )}

              {testSendResult && (
                <div className="border border-rule bg-paper p-3 text-xs text-ink">
                  <strong>{testSendResult.status}:</strong> {testSendResult.message}
                </div>
              )}
            </div>
          </details>
        </section>

        {/* RIGHT (5 cols): Reference Panel — Fact Check, Evidence Citations & Review Sign-Off */}
        <aside className="space-y-5 lg:col-span-5">
          {/* Fact Check & Claim Auditor */}
          <section className="border border-rule bg-cardstock/45 p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-rule pb-3">
              <h2 className="font-serif text-2xl font-medium text-ink">Fact Check &amp; Sources</h2>
              <span
                className={`font-mono text-xs font-semibold ${
                  (auditReport?.flagged_claims.length ?? 0) > 0
                    ? 'text-vermilion'
                    : 'text-evidence'
                }`}
              >
                {(auditReport?.flagged_claims.length ?? 0) === 0
                  ? 'All claims verified'
                  : `${auditReport?.flagged_claims.length} Flagged`}
              </span>
            </div>

            {readiness.readiness_blockers.length > 0 && (
              <div className="mt-4 space-y-1.5 border border-rule bg-paper p-3.5 text-xs text-ink">
                <div className="font-semibold text-graphite">Checklist before sending:</div>
                {readiness.readiness_blockers.map((blocker) => (
                  <div key={blocker} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-vermilion" />
                    <span>{blocker}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Flagged Claims */}
            {auditReport && auditReport.flagged_claims.length > 0 && (
              <div className="mt-4 space-y-2.5">
                {auditReport.flagged_claims.map((fc, i) => (
                  <div
                    key={`${fc.sentence_index}-${fc.reason_code}-${i}`}
                    className="border border-vermilion/45 bg-vermilion/5 p-3.5 text-sm"
                  >
                    <div className="flex items-center gap-2 font-mono text-xs font-semibold text-vermilion">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Sentence #{fc.sentence_index + 1} · {fc.reason_code}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-ink">{fc.message}</p>
                    <p className="mt-1 text-xs italic text-graphite">&ldquo;{fc.text_span}&rdquo;</p>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-4 text-xs leading-relaxed text-graphite">
              {auditReport?.traceability_note}
            </p>
          </section>

          {/* Expandable Annotations / Evidence Margin Ledger */}
          <section className="border border-rule bg-paper p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-rule pb-3">
              <h3 className="font-serif text-xl font-medium text-ink">
                Cited Sources ({letter.claim_bindings.length})
              </h3>
              <span className="text-xs text-graphite">Sentence-by-sentence</span>
            </div>

            <div className="mt-4 space-y-3">
              {letter.claim_bindings.map((b) => (
                <div
                  key={`${b.claim_id}-${b.sentence_index}`}
                  className={`border p-3.5 text-sm ${
                    b.attribution_status === 'valid'
                      ? 'border-rule bg-cardstock/30'
                      : 'border-vermilion/50 bg-vermilion/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-vermilion">
                      [E{b.sentence_index + 1}]
                    </span>
                    <span
                      className={`font-mono text-xs uppercase ${
                        b.attribution_status === 'valid' ? 'text-evidence' : 'text-vermilion'
                      }`}
                    >
                      {b.attribution_status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm italic leading-relaxed text-ink">
                    &ldquo;{b.text_span}&rdquo;
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-graphite">
                    <EvidenceClassificationPill status={b.evidence_classification} />
                    {typeof b.bound_snapshot?.source_url === 'string' && (
                      <a
                        href={b.bound_snapshot.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-vermilion hover:underline"
                      >
                        Verify source <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Progressive Disclosure: Rebind Sentence to Another Source */}
            <details className="mt-4 border-t border-rule pt-4">
              <summary className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-graphite hover:text-ink">
                <Link2 className="h-3.5 w-3.5" />
                Attach a sentence to a different source
              </summary>
              <form onSubmit={handleBindClaim} className="mt-3 space-y-2.5">
                <select
                  value={bindSentenceIdx}
                  onChange={(e) => setBindSentenceIdx(Number(e.target.value))}
                  className="w-full border border-rule bg-cardstock/40 px-3 py-2 text-xs"
                >
                  {sentences.map((s, idx) => (
                    <option key={idx} value={idx}>
                      Sentence #{idx + 1}: {s.slice(0, 48)}…
                    </option>
                  ))}
                </select>
                <select
                  value={bindEvidenceKey}
                  onChange={(e) => setBindEvidenceKey(e.target.value)}
                  className="w-full border border-rule bg-cardstock/40 px-3 py-2 text-xs"
                >
                  {evidenceOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="w-full border border-ink bg-paper py-2 text-xs font-medium text-ink hover:bg-ink hover:text-paper"
                >
                  Link Source &amp; Re-Check
                </button>
              </form>
            </details>
          </section>

          {/* Mandatory Human Sign-Off */}
          <section className="border border-ink/25 bg-cardstock/60 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-vermilion">
              <ShieldCheck className="h-4 w-4" />
              Final Personal Check
            </div>
            <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-ink">
              <input
                type="checkbox"
                checked={letter.human_reviewed}
                onChange={(e) => void handleHumanReviewToggle(e.target.checked)}
                className="mt-1 h-4 w-4 accent-evidence"
              />
              <span>
                I have read every cited source and confirmed this draft accurately reflects my real
                work and the company&apos;s public record.
              </span>
            </label>
          </section>
        </aside>
      </div>
    </div>
  );
}
