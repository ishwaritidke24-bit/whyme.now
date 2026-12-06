import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  FlaskConical,
  Link2,
  MailCheck,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  EvidenceClassificationPill,
  LoadingSkeleton,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { CandidateProof, ProofKind } from '../../types/api';

function parseCommaList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseLineList(raw: string): string[] {
  return raw
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function IdentityLabPage() {
  const {
    candidates,
    activeCandidate,
    activeCandidateId,
    loadingProfile,
    selectCandidate,
    refreshAll,
    refreshActiveCandidate,
    recalculateMatches,
    loadSyntheticFixtures,
  } = useWorkspace();
  const navigate = useNavigate();

  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // Editable preferences state
  const [fullName, setFullName] = useState('');
  const [headline, setHeadline] = useState('');
  const [location, setLocation] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [targetIndustries, setTargetIndustries] = useState('');
  const [targetStages, setTargetStages] = useState('');
  const [preferredLocations, setPreferredLocations] = useState('');
  const [technicalInterests, setTechnicalInterests] = useState('');
  const [statedGoals, setStatedGoals] = useState('');
  const [skillsText, setSkillsText] = useState('');

  // OTP test-email verification UI state
  const [otpCode, setOtpCode] = useState('');
  const [otpNotice, setOtpNotice] = useState<string | null>(null);

  // Proof editing & manual creation
  const [editingProofId, setEditingProofId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editOrg, setEditOrg] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editImpact, setEditImpact] = useState('');
  const [editTags, setEditTags] = useState('');

  const [urlDrafts, setUrlDrafts] = useState<Record<number, string>>({});
  const [corroborateNotes, setCorroborateNotes] = useState<Record<number, string>>({});
  const [showRawCv, setShowRawCv] = useState(false);

  const [showAddProof, setShowAddProof] = useState(false);
  const [newProofType, setNewProofType] = useState<ProofKind>('project');
  const [newTitle, setNewTitle] = useState('');
  const [newOrg, setNewOrg] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newImpact, setNewImpact] = useState('');
  const [newTags, setNewTags] = useState('');
  const [newExternalUrl, setNewExternalUrl] = useState('');

  useEffect(() => {
    if (!activeCandidate) return;
    setFullName(activeCandidate.full_name);
    setHeadline(activeCandidate.headline);
    setLocation(activeCandidate.location);
    setContactEmail(activeCandidate.contact_email ?? '');
    setGithubUrl(activeCandidate.github_url ?? '');
    setPortfolioUrl(activeCandidate.portfolio_url ?? '');
    setTestEmail(activeCandidate.test_email ?? '');
    setTargetIndustries(activeCandidate.target_industries.join(', '));
    setTargetStages(activeCandidate.target_stages.join(', '));
    setPreferredLocations(activeCandidate.preferred_locations.join(', '));
    setTechnicalInterests(activeCandidate.technical_interests.join(', '));
    setStatedGoals(activeCandidate.stated_goals.join('\n'));
    setSkillsText(activeCandidate.extracted_skills.join(', '));
  }, [activeCandidate]);

  const handleCvUpload = async (file: File | null) => {
    if (!file) return;
    setLocalError(null);
    setUploadNotice(null);
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setLocalError('Unsupported file type. Only PDF (.pdf) CV uploads are accepted.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLocalError('CV file exceeds the 5 MB maximum upload limit.');
      return;
    }
    setUploading(true);
    try {
      const res = await api.uploadCv(file);
      setUploadNotice(
        `${res.message} (${res.page_count} page(s), ${res.extracted_proof_count} extracted unit(s)).`,
      );
      await refreshAll(res.profile.id);
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to upload CV.');
    } finally {
      setUploading(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCandidate) return;
    setLocalError(null);
    setUploadNotice(null);
    setSavingPrefs(true);
    try {
      await api.updatePreferences(activeCandidate.id, {
        full_name: fullName.trim(),
        headline: headline.trim(),
        location: location.trim(),
        contact_email: contactEmail.trim() || null,
        github_url: githubUrl.trim() || null,
        portfolio_url: portfolioUrl.trim() || null,
        test_email: testEmail.trim() || null,
        target_industries: parseCommaList(targetIndustries),
        target_stages: parseCommaList(targetStages),
        preferred_locations: parseCommaList(preferredLocations),
        technical_interests: parseCommaList(technicalInterests),
        stated_interests: parseCommaList(technicalInterests),
        stated_goals: parseLineList(statedGoals),
        extracted_skills: parseCommaList(skillsText).map((s) => s.toLowerCase()),
      });
      await refreshActiveCandidate();
      await recalculateMatches(activeCandidate.id);
      setUploadNotice('Candidate preferences and goals saved. Matches recalculated.');
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to update preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleConfirmAndSaveProfile = async () => {
    if (!activeCandidate) return;
    setLocalError(null);
    setSavingProfile(true);
    try {
      await api.saveCandidateProfile(activeCandidate.id);
      await refreshActiveCandidate();
      await recalculateMatches(activeCandidate.id);
      setUploadNotice('Profile marked as reviewed and saved for Three-Why matching.');
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRequestOtp = async () => {
    if (!activeCandidate) return;
    setLocalError(null);
    setOtpNotice(null);
    try {
      const res = await api.requestTestEmailVerification(activeCandidate.id);
      setOtpNotice(res.message);
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to request verification.');
    }
  };

  const handleConfirmOtp = async () => {
    if (!activeCandidate || !otpCode.trim()) return;
    setLocalError(null);
    setOtpNotice(null);
    try {
      const res = await api.confirmTestEmailVerification(activeCandidate.id, otpCode.trim());
      setOtpNotice(res.message);
      setOtpCode('');
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Verification code failed.');
    }
  };

  const startEditProof = (p: CandidateProof) => {
    setEditingProofId(p.id);
    setEditTitle(p.title);
    setEditOrg(p.organization ?? '');
    setEditDesc(p.description);
    setEditImpact(p.impact_note ?? '');
    setEditTags(p.tech_tags.join(', '));
  };

  const handleSaveProofEdit = async (proofId: number) => {
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      await api.editProof(activeCandidate.id, proofId, {
        title: editTitle.trim(),
        organization: editOrg.trim() || null,
        description: editDesc.trim(),
        impact_note: editImpact.trim() || null,
        tech_tags: parseCommaList(editTags),
      });
      setEditingProofId(null);
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to save proof edits.');
    }
  };

  const handleConfirmProof = async (proofId: number, confirmed: boolean) => {
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      await api.confirmProof(activeCandidate.id, proofId, confirmed);
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to update confirmation.');
    }
  };

  const handleAttachUrl = async (proofId: number) => {
    if (!activeCandidate) return;
    const url = (urlDrafts[proofId] ?? '').trim();
    if (!url) return;
    setLocalError(null);
    try {
      await api.attachExternalUrl(activeCandidate.id, proofId, url);
      setUrlDrafts((prev) => ({ ...prev, [proofId]: '' }));
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Invalid external URL.');
    }
  };

  const handleCorroborateProof = async (proofId: number) => {
    if (!activeCandidate) return;
    const note = (corroborateNotes[proofId] ?? '').trim();
    if (note.length < 5) {
      setLocalError('Enter a brief inspection note (min 5 characters) confirming you inspected the linked artifact.');
      return;
    }
    setLocalError(null);
    try {
      await api.corroborateProof(activeCandidate.id, proofId, note);
      setCorroborateNotes((prev) => ({ ...prev, [proofId]: '' }));
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to mark externally corroborated.');
    }
  };

  const handleDeleteProof = async (proofId: number) => {
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      await api.deleteProof(activeCandidate.id, proofId);
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to delete proof.');
    }
  };

  const handleAddManualProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      await api.addProof(activeCandidate.id, {
        proof_type: newProofType,
        title: newTitle.trim(),
        organization: newOrg.trim() || null,
        description: newDesc.trim(),
        impact_note: newImpact.trim() || null,
        tech_tags: parseCommaList(newTags),
        domain_tags: [],
        external_url: newExternalUrl.trim() || null,
      });
      setNewTitle('');
      setNewOrg('');
      setNewDesc('');
      setNewImpact('');
      setNewTags('');
      setNewExternalUrl('');
      setShowAddProof(false);
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to add proof.');
    }
  };

  const handleDeleteActiveCandidate = async () => {
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      const res = await api.deleteCandidate(activeCandidate.id);
      setUploadNotice(res.message);
      await refreshAll(null);
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to delete candidate profile.');
    }
  };

  const handleResetPersonalProfiles = async () => {
    setLocalError(null);
    try {
      const res = await api.resetCandidates(false);
      setUploadNotice(res.message);
      await refreshAll();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to reset candidate data.');
    }
  };

  const handleLoadFixtures = async () => {
    setLocalError(null);
    const loaded = await loadSyntheticFixtures();
    if (loaded.length > 0) {
      await selectCandidate(loaded[0].id);
      setUploadNotice('Loaded 3 clearly labeled synthetic test candidate fixtures (A, B, and C).');
    }
  };

  const adoptSuggestedInterest = (domainHint: string) => {
    const existing = parseCommaList(technicalInterests);
    if (!existing.some((x) => x.toLowerCase() === domainHint.toLowerCase())) {
      setTechnicalInterests([...existing, domainHint].join(', '));
    }
  };

  const shippedProofs =
    activeCandidate?.proofs.filter((p) => ['experience', 'project', 'oss'].includes(p.proof_type)) ?? [];
  const otherProofs =
    activeCandidate?.proofs.filter((p) => !['experience', 'project', 'oss'].includes(p.proof_type)) ?? [];

  return (
    <div className="space-y-6">
      {/* Page Masthead */}
      <div className="flex flex-col gap-3 border-b border-rule pb-4 md:flex-row md:items-end md:justify-between">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-widest text-vermilion">
            01 · Identity Lab
          </span>
          <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight">
            Candidate Evidence & Preferences
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-graphite">
            Upload a PDF CV for PyMuPDF extraction, review every claim with its page provenance,
            separate bare skills from shipped work, and explicitly set your goals before matching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleLoadFixtures()}
            className="inline-flex items-center gap-1.5 border border-ink bg-cardstock px-3 py-2 font-mono text-xs uppercase tracking-wider text-ink hover:bg-ink hover:text-paper"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Load Synthetic Fixtures (A/B/C)
          </button>
          {candidates.some((c) => !c.is_synthetic_fixture) && (
            <button
              type="button"
              onClick={() => void handleResetPersonalProfiles()}
              className="inline-flex items-center gap-1.5 border border-vermilion/50 px-3 py-2 font-mono text-xs uppercase tracking-wider text-vermilion hover:bg-vermilion hover:text-paper"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Purge Personal CV Data
            </button>
          )}
        </div>
      </div>

      {localError && (
        <div
          role="alert"
          className="flex items-start gap-2 border border-vermilion bg-vermilion/10 px-4 py-3 text-sm text-vermilion"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      {uploadNotice && (
        <div
          role="status"
          className="flex items-start gap-2 border border-evidence/50 bg-evidence/10 px-4 py-3 text-sm text-evidence"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{uploadNotice}</span>
        </div>
      )}

      {/* Upload & Workflow Bar */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="border border-rule bg-cardstock p-5 lg:col-span-5">
          <h2 className="font-serif text-xl font-medium">1. Upload PDF CV</h2>
          <p className="mt-1 text-xs text-graphite">
            PDF only · Max 5 MB · Validated via magic bytes &amp; PyMuPDF. Scanned/image-only PDFs
            will not be fabricated.
          </p>

          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center border border-dashed border-ink/40 bg-paper px-4 py-6 text-center transition-colors hover:border-vermilion">
            <Upload className="h-5 w-5 text-vermilion" />
            <span className="mt-2 font-mono text-xs uppercase tracking-wider text-ink">
              {uploading ? 'Extracting via PyMuPDF…' : 'Select PDF Resume to Parse'}
            </span>
            <span className="mt-1 text-xs text-graphite">
              Stored privately with server-side UUID filename
            </span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              disabled={uploading}
              onChange={(e) => void handleCvUpload(e.target.files?.[0] ?? null)}
              className="sr-only"
            />
          </label>

          {/* Workflow step trail */}
          <div className="mt-4 border-t border-rule pt-3 font-mono text-[11px] text-graphite">
            Workflow: Upload CV → Extract → Review &amp; Edit → Confirm Claims → Save Profile
          </div>
        </div>

        {/* Loaded Profiles Quick Switcher */}
        <div className="border border-rule bg-paper p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-medium">2. Candidate Profiles in Workspace</h2>
            <span className="font-mono text-xs text-graphite">
              {candidates.length} loaded
            </span>
          </div>

          {loadingProfile ? (
            <div className="mt-3">
              <LoadingSkeleton rows={2} />
            </div>
          ) : candidates.length === 0 ? (
            <div className="mt-4 border border-dashed border-rule bg-cardstock/50 p-6 text-sm text-graphite">
              No candidate profiles yet. Upload a PDF CV on the left or click{' '}
              <strong>Load Synthetic Fixtures (A/B/C)</strong> above to explore contrasting candidate
              rankings immediately.
            </div>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {candidates.map((cand) => {
                const isSelected = cand.id === activeCandidateId;
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => void selectCandidate(cand.id)}
                    className={`flex flex-col items-start border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-ink bg-cardstock'
                        : 'border-rule bg-paper hover:border-ink/50'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-medium text-ink">{cand.full_name}</span>
                      {cand.is_synthetic_fixture && (
                        <span className="border border-ochre/40 bg-ochre/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-ochre">
                          Synthetic
                        </span>
                      )}
                    </div>
                    <span className="mt-0.5 line-clamp-1 text-xs text-graphite">
                      {cand.headline || 'No headline set'}
                    </span>
                    <span className="mt-2 font-mono text-[11px] text-graphite">
                      {cand.profile_confirmed ? 'Saved' : 'Pending Review'} · {cand.extraction_status}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Active Profile Workspace */}
      {activeCandidate && (
        <>
          {/* Extraction Warnings */}
          {activeCandidate.extraction_warnings.length > 0 && (
            <section
              aria-label="Extraction Warnings"
              className="border border-ochre bg-ochre/10 p-4 text-sm text-ochre"
            >
              <div className="font-mono text-xs font-semibold uppercase tracking-wider">
                Extraction Warnings
              </div>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {activeCandidate.extraction_warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Asymmetric Grid: Preferences (Left) + Extracted Proofs (Right) */}
          <section className="grid gap-8 lg:grid-cols-12">
            {/* LEFT: Goals, Preferences, Skills & Test-Email Verification */}
            <div className="space-y-6 lg:col-span-5">
              <form
                onSubmit={(e) => void handleSavePreferences(e)}
                className="space-y-4 border border-rule bg-paper p-5"
              >
                <div className="flex items-center justify-between border-b border-rule pb-3">
                  <h2 className="font-serif text-xl font-medium">
                    Profile, Goals &amp; Preferences
                  </h2>
                  <span className="font-mono text-[11px] uppercase text-graphite">
                    {activeCandidate.profile_confirmed ? 'Confirmed & Saved' : 'Review Required'}
                  </span>
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Headline
                  </label>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                      Current Location
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                      CV Contact Email
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                      GitHub URL
                    </label>
                    <input
                      type="url"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/..."
                      className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                      Portfolio URL
                    </label>
                    <input
                      type="url"
                      value={portfolioUrl}
                      onChange={(e) => setPortfolioUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Target Industries (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={targetIndustries}
                    onChange={(e) => setTargetIndustries(e.target.value)}
                    placeholder="AI Infrastructure & Speech, Developer Tools & APIs"
                    className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                      Preferred Stages
                    </label>
                    <input
                      type="text"
                      value={targetStages}
                      onChange={(e) => setTargetStages(e.target.value)}
                      placeholder="Seed, Series A, Series B"
                      className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                      Location Preferences
                    </label>
                    <input
                      type="text"
                      value={preferredLocations}
                      onChange={(e) => setPreferredLocations(e.target.value)}
                      placeholder="Bengaluru, Remote"
                      className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Technical Interests (explicitly confirmed)
                  </label>
                  <input
                    type="text"
                    value={technicalInterests}
                    onChange={(e) => setTechnicalInterests(e.target.value)}
                    placeholder="llm inference, observability, python"
                    className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                  />
                  {activeCandidate.extracted_domain_interests.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <span className="font-mono text-[10px] text-graphite">
                        Unconfirmed CV hints:
                      </span>
                      {activeCandidate.extracted_domain_interests.map((hint) => (
                        <button
                          key={hint}
                          type="button"
                          onClick={() => adoptSuggestedInterest(hint)}
                          className="border border-rule bg-cardstock px-1.5 py-0.5 font-mono text-[10px] text-ink hover:border-vermilion"
                        >
                          + {hint}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Career Goals (one per line · never auto-inferred)
                  </label>
                  <textarea
                    rows={3}
                    value={statedGoals}
                    onChange={(e) => setStatedGoals(e.target.value)}
                    placeholder="Join an early-stage Indian AI infrastructure team working on latency and reliability."
                    className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Separated Skills List (weighted below shipped projects)
                  </label>
                  <input
                    type="text"
                    value={skillsText}
                    onChange={(e) => setSkillsText(e.target.value)}
                    className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 font-mono text-xs"
                  />
                </div>

                <div className="border-t border-rule pt-3">
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                    Candidate-Owned Test Email (for safe test sends only)
                  </label>
                  <input
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="your.test.inbox@domain.com"
                    className="mt-1 w-full border border-rule bg-cardstock/40 px-3 py-1.5 text-sm"
                  />
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={savingPrefs}
                    className="inline-flex items-center gap-1.5 border border-ink bg-ink px-4 py-2 font-mono text-xs uppercase tracking-wider text-paper hover:bg-vermilion hover:border-vermilion disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingPrefs ? 'Saving…' : 'Save Preferences'}
                  </button>
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() => void handleConfirmAndSaveProfile()}
                    className="inline-flex items-center gap-1.5 border border-evidence bg-evidence px-4 py-2 font-mono text-xs uppercase tracking-wider text-paper hover:opacity-90 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {savingProfile ? 'Saving…' : 'Save & Open Signal Field'}
                  </button>
                </div>
              </form>

              {/* Candidate Test-Email Ownership Verification */}
              <div className="border border-rule bg-cardstock p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-lg font-medium flex items-center gap-2">
                    <MailCheck className="h-4 w-4 text-vermilion" />
                    Test-Email Ownership Check
                  </h3>
                  <span
                    className={`font-mono text-[11px] uppercase ${
                      activeCandidate.test_email_verified ? 'text-evidence' : 'text-ochre'
                    }`}
                  >
                    {activeCandidate.test_email_verified ? 'Verified' : 'Unverified'}
                  </span>
                </div>
                <p className="text-xs text-graphite">
                  SMTP test sends require verified ownership of your own test address. Local draft
                  preview and Copy/Export remain available regardless.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRequestOtp()}
                    disabled={!activeCandidate.test_email}
                    className="border border-ink px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-ink hover:bg-ink hover:text-paper disabled:opacity-40"
                  >
                    Request OTP Code
                  </button>
                  <div className="flex flex-1 gap-1.5">
                    <input
                      type="text"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="Enter OTP code"
                      className="min-w-[120px] flex-1 border border-rule bg-paper px-2.5 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleConfirmOtp()}
                      disabled={!otpCode.trim()}
                      className="border border-evidence bg-evidence px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-paper disabled:opacity-40"
                    >
                      Verify
                    </button>
                  </div>
                </div>
                {otpNotice && (
                  <p className="border border-rule bg-paper p-2.5 text-xs text-ink">{otpNotice}</p>
                )}
              </div>

              {/* Raw CV Traceability & Delete Profile */}
              <div className="border border-rule bg-paper p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowRawCv((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-ink hover:text-vermilion"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {showRawCv ? 'Hide Raw Extracted CV Text' : 'Inspect Raw Extracted CV Text'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteActiveCandidate()}
                    className="inline-flex items-center gap-1 font-mono text-xs uppercase tracking-wider text-vermilion hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Profile
                  </button>
                </div>
                {showRawCv && (
                  <pre className="max-h-60 overflow-auto border border-rule bg-cardstock p-3 font-mono text-[11px] whitespace-pre-wrap text-ink">
                    {activeCandidate.raw_cv_text || 'No raw text stored.'}
                  </pre>
                )}
              </div>
            </div>

            {/* RIGHT: Proof Units Ledger */}
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
                <div>
                  <h2 className="font-serif text-2xl font-medium">
                    Proof Units ({activeCandidate.proofs.length})
                  </h2>
                  <p className="text-xs text-graphite">
                    Shipped projects &amp; work experience ({shippedProofs.length}) are weighted far
                    higher than education or bare skill tags ({otherProofs.length}).
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddProof((v) => !v)}
                    className="inline-flex items-center gap-1 border border-ink bg-cardstock px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-ink hover:bg-ink hover:text-paper"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Proof
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/field')}
                    className="border border-vermilion bg-vermilion px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-paper hover:opacity-90"
                  >
                    Open Signal Field →
                  </button>
                </div>
              </div>

              {showAddProof && (
                <form
                  onSubmit={(e) => void handleAddManualProof(e)}
                  className="space-y-3 border border-ink bg-cardstock p-4"
                >
                  <div className="font-mono text-xs uppercase tracking-wider text-ink">
                    Add Manual Proof Unit
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <select
                      value={newProofType}
                      onChange={(e) => setNewProofType(e.target.value as ProofKind)}
                      className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
                    >
                      <option value="project">Project</option>
                      <option value="experience">Work Experience</option>
                      <option value="oss">Open Source</option>
                      <option value="education">Education</option>
                      <option value="skill">Skill</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Project / Role Title"
                      className="border border-rule bg-paper px-2.5 py-1.5 text-sm sm:col-span-2"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={newOrg}
                      onChange={(e) => setNewOrg(e.target.value)}
                      placeholder="Organization (optional)"
                      className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      value={newTags}
                      onChange={(e) => setNewTags(e.target.value)}
                      placeholder="Tech tags (e.g. python, fastapi)"
                      className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Concise description of what you built or shipped"
                    className="w-full border border-rule bg-paper px-2.5 py-1.5 text-sm"
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={newImpact}
                      onChange={(e) => setNewImpact(e.target.value)}
                      placeholder="Measured outcome (only real metrics)"
                      className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
                    />
                    <input
                      type="url"
                      value={newExternalUrl}
                      onChange={(e) => setNewExternalUrl(e.target.value)}
                      placeholder="GitHub / Demo URL (optional)"
                      className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="border border-ink bg-ink px-3 py-1.5 font-mono text-xs uppercase text-paper"
                    >
                      Save Proof Unit
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddProof(false)}
                      className="border border-rule px-3 py-1.5 font-mono text-xs uppercase text-graphite"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {activeCandidate.proofs.length === 0 ? (
                <div className="border border-dashed border-rule bg-cardstock/40 p-6 text-sm text-graphite">
                  No proof units extracted yet. Add your shipped projects or internship experience
                  above to unlock concrete Why Me evidence.
                </div>
              ) : (
                <div className="space-y-3">
                  {activeCandidate.proofs.map((proof) => {
                    const isEditing = editingProofId === proof.id;
                    return (
                      <article
                        key={proof.id}
                        className="border border-rule bg-paper p-4 transition-colors hover:border-ink/40"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="border border-ink/25 bg-cardstock px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-ink">
                                {proof.proof_type}
                              </span>
                              <span className="font-mono text-[11px] text-graphite">
                                Source: {proof.source_location}
                              </span>
                              <EvidenceClassificationPill status={proof.evidence_status} />
                            </div>
                            <h3 className="mt-1.5 font-serif text-lg font-medium text-ink">
                              {proof.title}
                              {proof.organization ? ` · ${proof.organization}` : ''}
                            </h3>
                          </div>

                          <div className="flex items-center gap-2">
                            {proof.evidence_status !== 'candidate_confirmed' &&
                              proof.evidence_status !== 'externally_corroborated' && (
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmProof(proof.id, true)}
                                  className="border border-evidence px-2.5 py-1 font-mono text-[11px] uppercase text-evidence hover:bg-evidence hover:text-paper"
                                >
                                  Confirm Claim
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() =>
                                isEditing ? setEditingProofId(null) : startEditProof(proof)
                              }
                              className="border border-rule px-2.5 py-1 font-mono text-[11px] uppercase text-ink hover:border-ink"
                            >
                              {isEditing ? 'Cancel' : 'Edit'}
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${proof.title}`}
                              onClick={() => void handleDeleteProof(proof.id)}
                              className="p-1 text-graphite hover:text-vermilion"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {proof.is_uncertain && proof.confidence_note && (
                          <p className="mt-2 border-l-2 border-ochre bg-ochre/5 px-2.5 py-1 text-xs text-ochre">
                            Uncertain extraction: {proof.confidence_note}
                          </p>
                        )}

                        {isEditing ? (
                          <div className="mt-3 space-y-2 border-t border-rule pt-3">
                            <div className="grid gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                className="border border-rule bg-cardstock/40 px-2.5 py-1 text-sm"
                              />
                              <input
                                type="text"
                                value={editOrg}
                                onChange={(e) => setEditOrg(e.target.value)}
                                placeholder="Organization"
                                className="border border-rule bg-cardstock/40 px-2.5 py-1 text-sm"
                              />
                            </div>
                            <textarea
                              rows={2}
                              value={editDesc}
                              onChange={(e) => setEditDesc(e.target.value)}
                              className="w-full border border-rule bg-cardstock/40 px-2.5 py-1 text-sm"
                            />
                            <div className="grid gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                value={editImpact}
                                onChange={(e) => setEditImpact(e.target.value)}
                                placeholder="Measured impact"
                                className="border border-rule bg-cardstock/40 px-2.5 py-1 text-sm"
                              />
                              <input
                                type="text"
                                value={editTags}
                                onChange={(e) => setEditTags(e.target.value)}
                                placeholder="Tech tags"
                                className="border border-rule bg-cardstock/40 px-2.5 py-1 font-mono text-xs"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleSaveProofEdit(proof.id)}
                              className="border border-ink bg-ink px-3 py-1 font-mono text-xs uppercase text-paper"
                            >
                              Save Edits
                            </button>
                          </div>
                        ) : (
                          <>
                            <p className="mt-2 whitespace-pre-line text-sm text-ink/90">
                              {proof.description}
                            </p>
                            {proof.impact_note && (
                              <p className="mt-1.5 border-l-2 border-evidence bg-evidence/5 px-2.5 py-1 text-xs text-evidence">
                                Recorded outcome: {proof.impact_note}
                              </p>
                            )}
                            {proof.tech_tags.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {proof.tech_tags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="border border-rule bg-cardstock px-1.5 py-0.5 font-mono text-[11px] text-graphite"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </>
                        )}

                        {/* External Evidence Attachment + Explicit Inspection Flow */}
                        <div className="mt-3 border-t border-rule/80 pt-2.5 text-xs">
                          {proof.external_url ? (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <a
                                  href={proof.external_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-xs text-vermilion hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  {proof.external_url}
                                </a>
                                <span className="font-mono text-[11px] text-graphite">
                                  {proof.evidence_status === 'externally_corroborated'
                                    ? 'Inspected & corroborated'
                                    : 'Pending evidence inspection (not yet externally corroborated)'}
                                </span>
                              </div>
                              {proof.evidence_status !== 'externally_corroborated' && (
                                <div className="flex flex-wrap gap-1.5">
                                  <input
                                    type="text"
                                    value={corroborateNotes[proof.id] ?? ''}
                                    onChange={(e) =>
                                      setCorroborateNotes((prev) => ({
                                        ...prev,
                                        [proof.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Inspection note (after opening repo/demo)"
                                    className="min-w-[200px] flex-1 border border-rule bg-cardstock/40 px-2 py-1 text-xs"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleCorroborateProof(proof.id)}
                                    className="border border-evidence px-2.5 py-1 font-mono text-[11px] uppercase text-evidence hover:bg-evidence hover:text-paper"
                                  >
                                    Mark Inspected
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link2 className="h-3.5 w-3.5 text-graphite" />
                              <input
                                type="url"
                                value={urlDrafts[proof.id] ?? ''}
                                onChange={(e) =>
                                  setUrlDrafts((prev) => ({
                                    ...prev,
                                    [proof.id]: e.target.value,
                                  }))
                                }
                                placeholder="Attach GitHub / live demo URL (keeps self-reported until inspected)"
                                className="min-w-[220px] flex-1 border border-rule bg-cardstock/40 px-2 py-1 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => void handleAttachUrl(proof.id)}
                                className="border border-ink px-2.5 py-1 font-mono text-[11px] uppercase text-ink hover:bg-ink hover:text-paper"
                              >
                                Attach URL
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
