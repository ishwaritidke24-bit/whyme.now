import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  Link2,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  EmailDiscoveryBadge,
  EmailReadinessBadge,
  EmailVerificationBadge,
  EvidenceClassificationPill,
  LoadingSkeleton,
  ResearchStatusBadge,
  formatDiscoveryProvider,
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

const PURE_SALUTATION_CLIENT_RE =
  /^(?:hi|hello|hey|dear|thanks|thank\s+you|best|regards|warm\s+regards|sincerely)[,\s.!A-Za-z\[\]-]{0,90}$/i;

export function LetterRoomPage() {
  const { id } = useParams<{ id: string }>();
  const letterId = Number(id);
  const navigate = useNavigate();
  const { activeCandidate, matches, syntheticDemoOnly, updateFounderInMatches } = useWorkspace();

  const [letter, setLetter] = useState<OutreachLetter | null>(null);
  const [thesis, setThesis] = useState<ContactThesis | null>(null);
  const [readiness, setReadiness] = useState<EmailReadiness | null>(null);
  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);
  const [peerLetters, setPeerLetters] = useState<OutreachLetter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [senderEmail, setSenderEmail] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [channel, setChannel] = useState('email');
  const [saving, setSaving] = useState(false);
  const [discoveringFounder, setDiscoveringFounder] = useState(false);
  const [verifyingFounder, setVerifyingFounder] = useState(false);

  const [bindSentenceIdx, setBindSentenceIdx] = useState(0);
  const [bindEvidenceKey, setBindEvidenceKey] = useState('');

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
    setExportResult(null);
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
      setSenderEmail(l.sender_email ?? activeCandidate?.contact_email ?? activeCandidate?.test_email ?? '');
      setRecipientEmail(l.recipient_email ?? (t.founder.email_publicly_listed ? t.founder.email ?? '' : ''));
      setSubject(l.subject);
      setBody(l.body);
      setChannel(l.recommended_channel);
      if (r.candidate_test_email) {
        setTestDestination((prev) => prev || r.candidate_test_email || '');
      }
      api
        .listCandidateLetters(t.candidate_id)
        .then((all) => {
          if (Array.isArray(all)) {
            const seen = new Set<number>();
            const deduped: OutreachLetter[] = [];
            for (const item of all) {
              if (!item || typeof item.thesis_id !== 'number') continue;
              if (seen.has(item.thesis_id)) continue;
              seen.add(item.thesis_id);
              deduped.push(item);
            }
            setPeerLetters(deduped);
          }
        })
        .catch(() => {});
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to load Letter Room.');
    } finally {
      setLoading(false);
    }
  }, [letterId, activeCandidate?.contact_email, activeCandidate?.test_email]);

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
        sender_email: senderEmail.trim(),
        recipient_email: recipientEmail.trim(),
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

  const handleDiscoverFounderEmail = async () => {
    if (!thesis) return;
    setDiscoveringFounder(true);
    setError(null);
    try {
      const res = await api.discoverFounderEmail(thesis.founder.id);
      const patch = {
        email: res.email,
        email_publicly_listed: res.email_publicly_listed,
        email_source_url: res.email_source_url,
        email_discovery_status: res.email_discovery_status,
        email_discovery_provider: res.email_discovery_provider,
        email_discovered_at: res.discovered_at,
        email_discovery_notes: res.email_discovery_notes,
        email_verification_status: res.email ? 'unknown' : thesis.founder.email_verification_status,
      };
      setThesis((prev) =>
        prev ? { ...prev, founder: { ...prev.founder, ...patch } } : prev,
      );
      updateFounderInMatches(thesis.founder.id, patch);
      if (res.email) {
        setRecipientEmail(res.email);
        setStatusNotice(`Found email via ${formatDiscoveryProvider(res.email_discovery_provider)}: ${res.email}`);
      } else {
        setStatusNotice('No public founder email found across checked sources.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Founder email discovery failed.');
    } finally {
      setDiscoveringFounder(false);
    }
  };

  const handleVerifyFounderEmail = async () => {
    if (!thesis) return;
    setVerifyingFounder(true);
    setError(null);
    try {
      const res = await api.verifyFounderEmail(thesis.founder.id, true);
      const patch = {
        email_verification_status: res.email_verification_status,
        email_verification_score: res.email_verification_score,
        email_verification_reason: res.email_verification_reason,
        email_deliverability_checked: res.email_deliverability_checked,
        email_verified_at: res.checked_at,
      };
      setThesis((prev) =>
        prev ? { ...prev, founder: { ...prev.founder, ...patch } } : prev,
      );
      updateFounderInMatches(thesis.founder.id, patch);
      setStatusNotice(`Truzelo verification result: ${res.email_verification_status}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Truzelo verification check failed.');
    } finally {
      setVerifyingFounder(false);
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
      const headerLines = [
        senderEmail ? `From: ${senderEmail}` : null,
        recipientEmail ? `To: ${recipientEmail}` : 'To: Email not found (use verified channel)',
        `Subject: ${res.subject}`,
      ]
        .filter(Boolean)
        .join('\n');
      const fullPayload = `${headerLines}\n\n${res.body}\n\n---\nCitations:\n${res.citations_text}`;
      if (mode === 'copy' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(fullPayload);
          setStatusNotice('Copied draft to clipboard.');
        } catch {
          setStatusNotice('Prepared draft below for copying.');
        }
      } else {
        setStatusNotice('Exported draft below.');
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
          <ArrowLeft className="h-4 w-4" /> Back to Email Drafts
        </Link>
        <div className="rounded-2xl border border-vermilion/40 bg-vermilion/10 p-6 text-base text-vermilion">
          {error ?? 'Draft not found.'}
        </div>
      </div>
    );
  }

  const isDirty =
    senderEmail !== (letter.sender_email ?? activeCandidate?.contact_email ?? activeCandidate?.test_email ?? '') ||
    recipientEmail !== (letter.recipient_email ?? (thesis.founder.email_publicly_listed ? thesis.founder.email ?? '' : '')) ||
    subject !== letter.subject ||
    body !== letter.body ||
    channel !== letter.recommended_channel;

  const rawParagraphs = body
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const factualSentences = rawParagraphs.filter((s) => !PURE_SALUTATION_CLIENT_RE.test(s));
  const sentences = factualSentences.length > 0 ? factualSentences : rawParagraphs;

  return (
    <div className="space-y-6">
      {/* Multi-Company Draft Switcher Bar (when 2+ drafts exist) */}
      {peerLetters.length > 1 && (
        <nav
          aria-label="Draft queue"
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-rule bg-cardstock/45 p-2.5"
        >
          <span className="px-2 font-mono text-[11px] uppercase tracking-wider text-graphite">
            Drafts ({peerLetters.length}):
          </span>
          {peerLetters.map((pl) => {
            const m = matches.find((row) => row.thesis_id === pl.thesis_id);
            const active = pl.id === letter.id;
            return (
              <button
                key={pl.id}
                type="button"
                onClick={() => navigate(`/letters/${pl.id}`)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-obsidian text-paper'
                    : 'bg-white text-ink hover:border-ink hover:bg-paper'
                }`}
              >
                {m ? `${m.startup.name} · ${m.founder.full_name.split(' ')[0]}` : `Draft #${pl.id}`}
              </button>
            );
          })}
        </nav>
      )}

      {/* Email Composer Header */}
      <header className="flex flex-col gap-4 border-b border-rule pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to={`/founders/${thesis.founder.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-graphite hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" /> Back to {thesis.founder.full_name}
          </Link>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Introduction to {thesis.founder.full_name}
          </h1>
          <p className="mt-1 text-base text-graphite">
            {thesis.founder.role} at{' '}
            <strong className="font-semibold text-ink">{thesis.startup.name}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ResearchStatusBadge status={thesis.research_status} />
          <EmailReadinessBadge status={readiness.email_readiness_status} />
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion"
        >
          {error}
        </div>
      )}
      {statusNotice && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-evidence/30 bg-evidence/10 px-4 py-3 text-sm text-evidence">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Split Workspace: Real Email Composer Left · Fact-Check & Source Evidence Right */}
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <section className="min-w-0 space-y-5 lg:col-span-7">
          <div className="overflow-hidden rounded-3xl border border-ink/15 bg-white shadow-elevated">
            {/* Composer Envelope Header (From, To, Subject, Channel) */}
            <div className="divide-y divide-rule border-b border-rule bg-paper/45 px-6 sm:px-8">
              <div className="flex flex-wrap items-center gap-3 py-3">
                <label
                  htmlFor="composer-from"
                  className="w-16 shrink-0 font-mono text-[11px] uppercase tracking-wider text-graphite"
                >
                  From
                </label>
                <input
                  id="composer-from"
                  type="email"
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  placeholder="your-email@domain.com"
                  className="min-w-0 flex-1 bg-transparent text-sm font-medium text-ink focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 py-3">
                <label
                  htmlFor="composer-to"
                  className="w-16 shrink-0 font-mono text-[11px] uppercase tracking-wider text-graphite"
                >
                  To
                </label>
                <input
                  id="composer-to"
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder={
                    thesis.founder.email_discovery_status === 'not_found'
                      ? 'No public email found (enter manually or use LinkedIn/Careers)'
                      : 'Not searched yet — click Find Email or enter manually'
                  }
                  className="min-w-[180px] flex-1 bg-transparent text-sm font-medium text-ink focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <EmailDiscoveryBadge
                    discoveryStatus={thesis.founder.email_discovery_status}
                    email={thesis.founder.email_publicly_listed ? thesis.founder.email : null}
                    searching={discoveringFounder}
                  />
                  <EmailVerificationBadge
                    email={thesis.founder.email_publicly_listed ? thesis.founder.email : null}
                    status={thesis.founder.email_verification_status}
                    deliverabilityChecked={thesis.founder.email_deliverability_checked}
                    score={thesis.founder.email_verification_score}
                  />
                  {thesis.founder.email_source_url && thesis.founder.email_publicly_listed && (
                    <a
                      href={thesis.founder.email_source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-vermilion hover:underline"
                    >
                      {formatDiscoveryProvider(thesis.founder.email_discovery_provider)}
                    </a>
                  )}
                  {!syntheticDemoOnly && (
                    <>
                      <button
                        type="button"
                        disabled={discoveringFounder}
                        onClick={() => void handleDiscoverFounderEmail()}
                        className="rounded-md border border-rule bg-white px-2 py-0.5 text-[11px] font-semibold text-ink hover:border-vermilion hover:text-vermilion disabled:opacity-50"
                      >
                        {discoveringFounder ? 'Searching…' : 'Find Email'}
                      </button>
                      <button
                        type="button"
                        disabled={
                          verifyingFounder ||
                          !thesis.founder.email_publicly_listed ||
                          !thesis.founder.email
                        }
                        onClick={() => void handleVerifyFounderEmail()}
                        className="inline-flex items-center gap-1 rounded-md border border-rule bg-white px-2 py-0.5 text-[11px] font-semibold text-ink hover:border-vermilion hover:text-vermilion disabled:opacity-45"
                      >
                        <RefreshCw className={`h-2.5 w-2.5 ${verifyingFounder ? 'animate-spin' : ''}`} />
                        {verifyingFounder ? 'Checking…' : 'Check Email'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 py-3">
                <label
                  htmlFor="composer-subject"
                  className="w-16 shrink-0 font-mono text-[11px] uppercase tracking-wider text-graphite"
                >
                  Subject
                </label>
                <input
                  id="composer-subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="min-w-[200px] flex-1 bg-transparent text-base font-semibold text-ink focus:outline-none"
                />
                <select
                  aria-label="Channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="rounded-lg border border-rule bg-white px-2.5 py-1 text-xs font-medium text-ink"
                >
                  <option value="email">Email</option>
                  <option value="linkedin_dm">LinkedIn DM</option>
                  <option value="x_dm">X / Twitter DM</option>
                  <option value="careers_portal">Careers Portal</option>
                  <option value="manual_research_channel">Manual Channel</option>
                </select>
              </div>
            </div>

            {/* Composer Body */}
            <div className="space-y-4 p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="composer-body"
                  className="font-mono text-[11px] uppercase tracking-wider text-graphite"
                >
                  Message
                </label>
                <span className="text-xs text-graphite">
                  Saved locally · Never auto-sent to founders
                </span>
              </div>

              <textarea
                id="composer-body"
                rows={12}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full rounded-2xl border border-rule bg-paper/45 p-5 font-sans text-[15px] leading-[1.7] text-ink focus:border-vermilion focus:bg-white focus:outline-none"
              />

              {/* Composer Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAndAudit()}
                  className="rounded-full bg-ink px-6 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-vermilion disabled:opacity-50"
                >
                  {saving
                    ? 'Checking claims…'
                    : isDirty
                      ? 'Save & Check Claims'
                      : 'Re-Run Claim Check'}
                </button>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExport('copy')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-paper px-4 py-2.5 text-sm font-semibold text-ink hover:border-ink"
                  >
                    <ClipboardCopy className="h-4 w-4" />
                    Copy Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport('export_text')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-white px-4 py-2.5 text-sm font-semibold text-ink hover:bg-cardstock"
                  >
                    <Download className="h-4 w-4" />
                    Export w/ Citations
                  </button>
                </div>
              </div>
            </div>
          </div>

          {exportResult && (
            <div className="animate-rise rounded-3xl border border-evidence/35 bg-white p-6 shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
                <span className="text-sm font-semibold text-evidence">
                  Exported Draft ({exportResult.mode})
                </span>
                <span className="font-mono text-xs text-graphite">Saved locally · Not sent</span>
              </div>
              {exportResult.readiness_warnings.length > 0 && (
                <p className="mt-3 text-xs text-ochre">
                  Note: {exportResult.readiness_warnings.join(' · ')}
                </p>
              )}
              <pre className="mt-3 max-h-72 overflow-auto rounded-2xl border border-rule bg-paper p-4 font-sans text-sm leading-relaxed whitespace-pre-wrap text-ink">
                {`${senderEmail ? `From: ${senderEmail}\n` : ''}${recipientEmail ? `To: ${recipientEmail}\n` : ''}Subject: ${exportResult.subject}\n\n${exportResult.body}\n\n---\nCitations:\n${exportResult.citations_text}`}
              </pre>
            </div>
          )}

          {/* Candidate-Only Preview Send */}
          <details className="rounded-2xl border border-rule bg-cardstock/50 p-5">
            <summary className="flex cursor-pointer items-center justify-between text-sm font-semibold text-ink">
              <span className="inline-flex items-center gap-2">
                <Send className="h-4 w-4 text-graphite" />
                Send yourself an email preview (optional)
              </span>
              <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-xs text-graphite">
                {readiness.candidate_test_email_verified ? 'Verified' : 'Unverified'}
              </span>
            </summary>

            <div className="mt-4 space-y-3 border-t border-rule pt-4">
              <p className="text-sm text-graphite">
                Verify your personal email in{' '}
                <Link to="/identity" className="font-semibold text-vermilion underline">
                  My Profile
                </Link>{' '}
                to send yourself an inbox preview. Founder emailing stays disabled for safety.
              </p>

              {syntheticDemoOnly ? (
                <div className="rounded-xl border border-ochre/30 bg-ochre/10 p-3 text-xs text-ink">
                  Email preview is disabled in demo mode. Use Copy Draft or Export w/ Citations above.
                </div>
              ) : (
                <form onSubmit={handleCandidateTestSend} className="flex flex-wrap gap-2.5">
                  <input
                    type="email"
                    required
                    value={testDestination}
                    onChange={(e) => setTestDestination(e.target.value)}
                    placeholder="your-verified-test-email@domain.com"
                    className="min-w-[240px] flex-1 rounded-xl border border-rule bg-white px-3.5 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sendingTest || !testDestination.trim()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-evidence px-5 py-2 text-sm font-semibold text-paper hover:bg-ink disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {sendingTest ? 'Sending…' : 'Send Test to My Email'}
                  </button>
                </form>
              )}

              {testSendResult && (
                <div className="rounded-xl border border-rule bg-white p-3 text-xs text-ink">
                  <strong>{testSendResult.status}:</strong> {testSendResult.message}
                </div>
              )}
            </div>
          </details>
        </section>

        {/* RIGHT (5 cols): Sticky Fact-Check & Source Evidence Rail */}
        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:col-span-5">
          <section className="rounded-3xl border border-rule bg-cardstock/55 p-6 shadow-soft">
            <div className="flex items-center justify-between border-b border-rule pb-3">
              <h2 className="font-serif text-xl font-semibold text-ink">Check email facts</h2>
              <span
                className={`rounded-full px-3 py-0.5 font-mono text-xs font-semibold ${
                  (auditReport?.flagged_claims.length ?? 0) > 0
                    ? 'bg-vermilion/10 text-vermilion'
                    : 'bg-evidence/10 text-evidence'
                }`}
              >
                {(auditReport?.flagged_claims.length ?? 0) === 0
                  ? 'All facts verified'
                  : `${auditReport?.flagged_claims.length} need review`}
              </span>
            </div>

            {readiness.readiness_blockers.length > 0 && (
              <div className="mt-4 space-y-1.5 rounded-2xl border border-rule bg-white p-4 text-xs text-ink">
                <div className="font-semibold text-graphite">Checklist:</div>
                {readiness.readiness_blockers.map((blocker) => (
                  <div key={blocker} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-vermilion" />
                    <span>{blocker}</span>
                  </div>
                ))}
              </div>
            )}

            {auditReport && auditReport.flagged_claims.length > 0 && (
              <div className="mt-4 space-y-2.5">
                {auditReport.flagged_claims.map((fc, i) => (
                  <div
                    key={`${fc.sentence_index}-${fc.reason_code}-${i}`}
                    className="rounded-2xl border border-vermilion/35 bg-white p-4 text-sm shadow-sm"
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
          </section>

          {/* Source Evidence Rail */}
          <section className="rounded-3xl border border-rule bg-white p-6 shadow-soft">
            <div className="flex items-center justify-between border-b border-rule pb-3">
              <h3 className="font-serif text-xl font-semibold text-ink">
                Sources used ({letter.claim_bindings.length})
              </h3>
            </div>

            <div className="relative mt-4 space-y-3 pl-5 before:absolute before:bottom-3 before:left-1.5 before:top-3 before:w-px before:bg-rule">
              {letter.claim_bindings.map((b) => (
                <div
                  key={`${b.claim_id}-${b.sentence_index}`}
                  className={`relative rounded-2xl border p-3.5 text-sm ${
                    b.attribution_status === 'valid'
                      ? 'border-rule bg-paper/55'
                      : 'border-vermilion/45 bg-vermilion/5'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[18px] top-4 h-2.5 w-2.5 rounded-full ${
                      b.attribution_status === 'valid' ? 'bg-evidence' : 'bg-vermilion'
                    }`}
                  />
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
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-graphite">
                    <EvidenceClassificationPill status={b.evidence_classification} />
                    {typeof b.bound_snapshot?.source_url === 'string' && (
                      <a
                        href={b.bound_snapshot.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
                      >
                        Verify source <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <details className="mt-4 border-t border-rule pt-4">
              <summary className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-graphite hover:text-ink">
                <Link2 className="h-3.5 w-3.5" />
                Attach a sentence to a different source
              </summary>
              <form onSubmit={handleBindClaim} className="mt-3 space-y-2.5">
                <select
                  value={bindSentenceIdx}
                  onChange={(e) => setBindSentenceIdx(Number(e.target.value))}
                  className="w-full rounded-xl border border-rule bg-paper px-3 py-2 text-xs"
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
                  className="w-full rounded-xl border border-rule bg-paper px-3 py-2 text-xs"
                >
                  {evidenceOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="w-full rounded-full border border-ink bg-white py-2 text-xs font-semibold text-ink hover:bg-ink hover:text-paper"
                >
                  Link Source &amp; Re-Check
                </button>
              </form>
            </details>
          </section>

          <section className="warm-card-glow rounded-3xl border border-ink/15 p-5 shadow-soft">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-vermilion">
              <ShieldCheck className="h-4 w-4" />
              Final review
            </div>
            <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-ink">
              <input
                type="checkbox"
                checked={letter.human_reviewed}
                onChange={(e) => void handleHumanReviewToggle(e.target.checked)}
                className="mt-1 h-4 w-4 accent-evidence"
              />
              <span>I checked the facts and confirmed this draft.</span>
            </label>
          </section>
        </aside>
      </div>
    </div>
  );
}
