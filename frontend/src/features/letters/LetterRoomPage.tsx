import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  Mail,
  RefreshCw,
  Save,
  Send,
  Sparkles,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  EmailActionabilityBadge,
  EmailDiscoveryBadge,
  EmailVerificationBadge,
  LoadingSkeleton,
  formatDiscoveryProvider,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type {
  AuditReport,
  ContactThesis,
  OutreachLetter,
} from '../../types/api';
import { getStartupHiringDisplay, rankRolesForCandidate } from '../../utils/hiring';

const TECH_DISPLAY: Record<string, string> = {
  ai: 'AI',
  api: 'API',
  clickhouse: 'ClickHouse',
  docker: 'Docker',
  fastapi: 'FastAPI',
  go: 'Go',
  graphql: 'GraphQL',
  gpu: 'GPU',
  javascript: 'JavaScript',
  kubernetes: 'Kubernetes',
  llm: 'LLM',
  mcp: 'MCP',
  mlops: 'MLOps',
  mongodb: 'MongoDB',
  nodejs: 'Node.js',
  opentelemetry: 'OpenTelemetry',
  playwright: 'Playwright',
  postgresql: 'PostgreSQL',
  python: 'Python',
  pytorch: 'PyTorch',
  rails: 'Rails',
  react: 'React',
  redis: 'Redis',
  rest: 'REST APIs',
  ruby: 'Ruby',
  rust: 'Rust',
  tensorflow: 'TensorFlow',
  tts: 'TTS',
  typescript: 'TypeScript',
  vllm: 'vLLM',
  vue: 'Vue',
};

function formatTagLabel(raw: string): string {
  const cleaned = raw.trim();
  const low = cleaned.toLowerCase();
  if (TECH_DISPLAY[low]) return TECH_DISPLAY[low];
  if (cleaned.includes('-') && !cleaned.includes(' ')) {
    return cleaned
      .split('-')
      .filter(Boolean)
      .map((w) => TECH_DISPLAY[w.toLowerCase()] ?? w)
      .join(' ');
  }
  return cleaned;
}

export function LetterRoomPage() {
  const { id } = useParams<{ id: string }>();
  const letterId = Number(id);
  const navigate = useNavigate();
  const { activeCandidate, matches, syntheticDemoOnly, updateFounderInMatches } = useWorkspace();

  const [letter, setLetter] = useState<OutreachLetter | null>(null);
  const [thesis, setThesis] = useState<ContactThesis | null>(null);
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
  const [regenerating, setRegenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [markedSent, setMarkedSent] = useState(false);
  const [discoveringFounder, setDiscoveringFounder] = useState(false);
  const [verifyingFounder, setVerifyingFounder] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!Number.isFinite(letterId)) {
      setError('Invalid draft ID.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setMarkedSent(false);
    try {
      const l = await api.getLetter(letterId);
      const t = await api.getThesis(l.thesis_id);
      setLetter(l);
      setThesis(t);
      setAuditReport({
        letter_id: l.id,
        traceability_note: '',
        all_claims_bound: l.flagged_claims.length === 0,
        human_reviewed: l.human_reviewed,
        email_readiness_status: l.email_readiness_status,
        readiness_blockers: [],
        claim_bindings: l.claim_bindings,
        flagged_claims: l.flagged_claims,
      });
      setSenderEmail(l.sender_email ?? activeCandidate?.contact_email ?? activeCandidate?.test_email ?? '');
      setRecipientEmail(
        l.recipient_email ?? (t.founder.email_publicly_listed ? t.founder.email ?? '' : ''),
      );
      setSubject(l.subject);
      setBody(l.body);
      setChannel(l.recommended_channel);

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
      setError(err instanceof ApiError ? err.detail : 'Failed to load email draft.');
    } finally {
      setLoading(false);
    }
  }, [letterId, activeCandidate?.contact_email, activeCandidate?.test_email]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const commonGround = useMemo(() => {
    if (!thesis) {
      return {
        sharedSkills: [] as string[],
        sharedFocus: [] as string[],
        matchedProofs: [] as Array<{ title: string; proofType: string; summary: string }>,
        roles: [] as ReturnType<typeof rankRolesForCandidate>,
      };
    }

    const cand = activeCandidate && activeCandidate.id === thesis.candidate_id ? activeCandidate : null;
    const candTech = new Set<string>(
      [
        ...(cand?.extracted_skills ?? []),
        ...(cand?.proofs.flatMap((p) => p.tech_tags ?? []) ?? []),
      ].map((t) => t.trim().toLowerCase()),
    );
    const startupTech = [
      ...(thesis.startup.tech_stack_tags ?? []),
      ...(thesis.primary_signal?.signal_tags ?? []),
    ];
    const sharedSkills: string[] = [];
    const seenSkill = new Set<string>();
    for (const raw of startupTech) {
      const low = raw.trim().toLowerCase();
      if (!low || seenSkill.has(low)) continue;
      if (candTech.size === 0 || candTech.has(low)) {
        seenSkill.add(low);
        sharedSkills.push(formatTagLabel(raw));
      }
    }

    const ev = thesis.why_them_evidence ?? {};
    const interestList = Array.isArray(ev.matched_interests) ? (ev.matched_interests as string[]) : [];
    const domainList = Array.isArray(ev.matched_domains) ? (ev.matched_domains as string[]) : [];
    const bgList = Array.isArray(ev.matched_founder_background)
      ? (ev.matched_founder_background as string[])
      : [];
    const sharedFocus = Array.from(
      new Set([...interestList, ...domainList, ...bgList].map((item) => formatTagLabel(String(item)))),
    ).slice(0, 6);

    const breakdown = thesis.score_breakdown as {
      why_me?: {
        matched_proofs?: Array<{
          proof_id: number;
          proof_type?: string;
          title: string;
          impact_note?: string | null;
        }>;
      };
    };
    const rawMatchedProofs = breakdown?.why_me?.matched_proofs ?? [];
    const matchedProofs = rawMatchedProofs.slice(0, 2).map((mp) => {
      const fullProof = cand?.proofs.find((p) => p.id === mp.proof_id);
      const firstLine = fullProof?.description?.split('\n')[0]?.trim() ?? '';
      return {
        title: mp.title,
        proofType: mp.proof_type ?? fullProof?.proof_type ?? 'project',
        summary: (mp.impact_note && mp.impact_note.trim().length >= 12 ? mp.impact_note : firstLine) || thesis.why_me_summary,
      };
    });

    const hiring = getStartupHiringDisplay(thesis.startup);
    const roles = hiring.status === 'open_verified' ? rankRolesForCandidate(hiring.roles, cand).slice(0, 2) : [];

    return { sharedSkills: sharedSkills.slice(0, 6), sharedFocus, matchedProofs, roles };
  }, [thesis, activeCandidate]);

  const isDirty = Boolean(
    letter &&
      (senderEmail !== (letter.sender_email ?? activeCandidate?.contact_email ?? activeCandidate?.test_email ?? '') ||
        recipientEmail !==
          (letter.recipient_email ??
            (thesis?.founder.email_publicly_listed ? thesis.founder.email ?? '' : '')) ||
        subject !== letter.subject ||
        body !== letter.body ||
        channel !== letter.recommended_channel),
  );

  const persistEdits = async (): Promise<OutreachLetter | null> => {
    if (!letter) return null;
    const updated = await api.editLetter(letter.id, {
      sender_email: senderEmail.trim(),
      recipient_email: recipientEmail.trim(),
      subject,
      body,
      recommended_channel: channel,
    });
    setLetter(updated);
    setAuditReport({
      letter_id: updated.id,
      traceability_note: '',
      all_claims_bound: updated.flagged_claims.length === 0,
      human_reviewed: updated.human_reviewed,
      email_readiness_status: updated.email_readiness_status,
      readiness_blockers: [],
      claim_bindings: updated.claim_bindings,
      flagged_claims: updated.flagged_claims,
    });
    return updated;
  };

  const handleSaveDraft = async () => {
    if (!letter) return;
    setSaving(true);
    setError(null);
    setStatusNotice(null);
    try {
      const updated = await persistEdits();
      if (updated && updated.flagged_claims.length > 0) {
        setStatusNotice(
          `Saved changes. Note: ${updated.flagged_claims.length} detail check to review below.`,
        );
      } else {
        setStatusNotice('Saved your changes.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateDraft = async () => {
    if (!thesis) return;
    setRegenerating(true);
    setError(null);
    setStatusNotice(null);
    try {
      const fresh = await api.generateLetter(thesis.id);
      navigate(`/letters/${fresh.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to refresh email draft.');
    } finally {
      setRegenerating(false);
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
      setThesis((prev) => (prev ? { ...prev, founder: { ...prev.founder, ...patch } } : prev));
      updateFounderInMatches(thesis.founder.id, patch);
      if (res.email) {
        setRecipientEmail(res.email);
        setStatusNotice(
          `Found email via ${formatDiscoveryProvider(res.email_discovery_provider)}: ${res.email}`,
        );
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
      setThesis((prev) => (prev ? { ...prev, founder: { ...prev.founder, ...patch } } : prev));
      updateFounderInMatches(thesis.founder.id, patch);
      setStatusNotice(`Truzelo verification result: ${res.email_verification_status}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Truzelo verification check failed.');
    } finally {
      setVerifyingFounder(false);
    }
  };

  const handleCopyDraft = async () => {
    if (!letter) return;
    setError(null);
    try {
      if (isDirty) {
        await persistEdits();
      }
      const res = await api.exportLetter(letter.id, 'copy');
      const fullText = `Subject: ${res.subject}\n\n${res.body}`;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(fullText);
          setStatusNotice('Copied email to clipboard.');
          return;
        } catch {
          // fallback notice below
        }
      }
      setStatusNotice('Email saved and ready to paste.');
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to copy email.');
    }
  };

  const handleSendEmail = async (mode: 'mailto' | 'gmail' | 'log_only') => {
    if (!letter || !thesis) return;
    setSending(true);
    setError(null);
    setStatusNotice(null);
    try {
      if (isDirty) {
        await persistEdits();
      }
      const to = recipientEmail.trim();
      if (mode === 'mailto' && to) {
        const mailtoUrl = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        window.open(mailtoUrl, '_blank', 'noopener,noreferrer');
      } else if (mode === 'gmail' && to) {
        const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        window.open(gmailUrl, '_blank', 'noopener,noreferrer');
      }

      await api.addRelationshipEvent(thesis.id, {
        event_type: 'email_sent',
        notes: to
          ? `Sent outreach email to ${thesis.founder.full_name} (${to}): "${subject}"`
          : `Sent outreach message to ${thesis.founder.full_name}: "${subject}"`,
        is_synthetic_fixture: activeCandidate?.is_synthetic_fixture ?? false,
      });

      setMarkedSent(true);
      setStatusNotice(
        mode === 'log_only'
          ? `Logged as sent to ${thesis.founder.full_name} in Outreach History.`
          : `Opened compose window to ${to} and logged in Outreach History.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Could not complete send action.');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (!letter || !thesis) {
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

  const emailToUse = recipientEmail.trim();

  return (
    <div className="space-y-6">
      {/* Switch between each person's personalised draft */}
      {peerLetters.length > 1 && (
        <nav
          aria-label="Draft queue"
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-rule bg-cardstock/45 p-2.5"
        >
          <span className="px-2 font-mono text-[11px] uppercase tracking-wider text-graphite">
            People ({peerLetters.length}):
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
                    : 'border border-rule bg-white text-ink hover:border-ink hover:bg-paper'
                }`}
              >
                {m ? `${m.founder.full_name.split(' ')[0]} · ${m.startup.name}` : `Draft #${pl.id}`}
              </button>
            );
          })}
        </nav>
      )}

      {/* Header */}
      <header className="flex flex-col gap-4 border-b border-rule pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to="/letters"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-graphite hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" /> All email drafts
          </Link>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Email to {thesis.founder.full_name}
          </h1>
          <p className="mt-1 text-base text-graphite">
            {thesis.founder.role} at <strong className="font-semibold text-ink">{thesis.startup.name}</strong> ·{' '}
            {thesis.startup.city}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <EmailActionabilityBadge founder={thesis.founder} />
          {markedSent && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-evidence/15 px-3 py-1 text-xs font-semibold text-evidence">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Sent · Logged in History
            </span>
          )}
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

      {/* Main Split: Review, Edit & Send Left · What You Have in Common Right */}
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* LEFT (7 cols): Short Personalised Email Composer */}
        <section className="min-w-0 space-y-5 lg:col-span-7">
          <div className="overflow-hidden rounded-3xl border border-ink/15 bg-white shadow-elevated">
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
                      ? 'No public email found — enter manually or message on LinkedIn'
                      : 'Click Find Email or enter address'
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

            {/* Message Editor */}
            <div className="space-y-4 p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="composer-body"
                  className="font-mono text-[11px] uppercase tracking-wider text-graphite"
                >
                  Personalised email
                </label>
                <span className="text-xs text-graphite">
                  Review and edit freely before sending
                </span>
              </div>

              <textarea
                id="composer-body"
                rows={9}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full rounded-2xl border border-rule bg-paper/45 p-5 font-sans text-[15px] leading-[1.7] text-ink focus:border-vermilion focus:bg-white focus:outline-none"
              />

              {/* Compact safety notice shown ONLY when an edit introduces an ungrounded metric or claim */}
              {auditReport && auditReport.flagged_claims.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-vermilion/35 bg-vermilion/5 p-4">
                  {auditReport.flagged_claims.map((fc, i) => (
                    <div
                      key={`${fc.sentence_index}-${fc.reason_code}-${i}`}
                      className="flex items-start gap-2 text-xs text-vermilion"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{fc.message}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Primary Review, Edit & Send Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || !isDirty}
                    onClick={() => void handleSaveDraft()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-white px-4 py-2 text-xs font-semibold text-ink hover:border-ink disabled:opacity-45 sm:text-sm"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Saving…' : 'Save Edits'}
                  </button>
                  <button
                    type="button"
                    disabled={regenerating}
                    onClick={() => void handleRegenerateDraft()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-paper px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink disabled:opacity-45 sm:text-sm"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                    {regenerating ? 'Refreshing…' : 'Regenerate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyDraft()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-paper px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink sm:text-sm"
                  >
                    <ClipboardCopy className="h-3.5 w-3.5" />
                    Copy
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {emailToUse ? (
                    <>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => void handleSendEmail('gmail')}
                        className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-cardstock disabled:opacity-50 sm:text-sm"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Open in Gmail
                      </button>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => void handleSendEmail('mailto')}
                        className="inline-flex items-center gap-1.5 rounded-full bg-vermilion px-5 py-2 text-xs font-semibold text-paper transition-colors hover:bg-obsidian disabled:opacity-50 sm:text-sm"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {sending ? 'Sending…' : 'Send Email'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => void handleSendEmail('log_only')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2 text-xs font-semibold text-paper hover:bg-vermilion disabled:opacity-50 sm:text-sm"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {markedSent ? 'Sent ✓' : 'Mark as Sent'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT (5 cols): What You Have in Common */}
        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:col-span-5">
          <section className="rounded-3xl border border-rule bg-white p-6 shadow-soft">
            <div className="flex items-center gap-2 border-b border-rule pb-3">
              <Sparkles className="h-4 w-4 text-vermilion" />
              <h2 className="font-serif text-xl font-semibold text-ink">
                What you have in common
              </h2>
            </div>

            <div className="mt-4 space-y-5 text-sm">
              {/* Shared Skills */}
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-graphite">
                  Shared skills &amp; stack
                </div>
                {commonGround.sharedSkills.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {commonGround.sharedSkills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-md bg-vermilion/10 px-2.5 py-1 text-xs font-semibold text-vermilion"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-graphite">
                    {thesis.startup.tech_stack_tags.slice(0, 4).map(formatTagLabel).join(' · ') ||
                      'Engineering & product overlap'}
                  </p>
                )}
              </div>

              {/* Shared Focus / Domains */}
              {commonGround.sharedFocus.length > 0 && (
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Shared focus
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {commonGround.sharedFocus.map((topic) => (
                      <span
                        key={topic}
                        className="rounded-md border border-rule bg-paper px-2.5 py-1 text-xs font-medium text-ink"
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Highlighted Candidate Work */}
              {commonGround.matchedProofs.length > 0 && (
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Relevant work highlighted
                  </div>
                  <div className="mt-2 space-y-2">
                    {commonGround.matchedProofs.map((mp) => (
                      <div
                        key={mp.title}
                        className="rounded-2xl border border-rule bg-paper/55 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink">{mp.title}</span>
                          <span className="rounded bg-cardstock px-1.5 py-0.5 font-mono text-[10px] uppercase text-graphite">
                            {mp.proofType}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-graphite">{mp.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent Company Signal */}
              {thesis.primary_signal && (
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Why reaching out now
                  </div>
                  <div className="mt-2 rounded-2xl border border-rule bg-paper/55 p-3.5">
                    <div className="text-xs font-semibold text-ink">{thesis.primary_signal.title}</div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-graphite">
                      <span>{thesis.primary_signal.source_published_at ?? 'Recent update'}</span>
                      <a
                        href={thesis.primary_signal.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
                      >
                        Source <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>
              )}

              {/* Verified Open Roles */}
              {commonGround.roles.length > 0 && (
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Matching open roles
                  </div>
                  <div className="mt-2 space-y-2">
                    {commonGround.roles.map((r) => (
                      <div
                        key={`${r.title}-${r.applyUrl}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-rule bg-paper/55 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-ink">{r.title}</div>
                          <div className="text-graphite">{r.location}</div>
                        </div>
                        <a
                          href={r.applyUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 font-semibold text-vermilion hover:underline"
                        >
                          Apply ↗
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Direct Links */}
              <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-3 text-xs">
                <a
                  href={thesis.startup.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-graphite hover:text-vermilion hover:underline"
                >
                  Company website ↗
                </a>
                {thesis.founder.linkedin_url && (
                  <a
                    href={thesis.founder.linkedin_url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-graphite hover:text-vermilion hover:underline"
                  >
                    LinkedIn ↗
                  </a>
                )}
                {thesis.founder.x_url && (
                  <a
                    href={thesis.founder.x_url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-graphite hover:text-vermilion hover:underline"
                  >
                    X ↗
                  </a>
                )}
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
