import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Link2,
  MailCheck,
  PenLine,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import { DemoPickerModal } from '../../components/DemoPickerModal';
import {
  EvidenceClassificationPill,
  LoadingSkeleton,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { CandidateProof, ProofKind } from '../../types/api';
import { buildManualProfilePdfFile } from '../../utils/pdfProfileBuilder';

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

type ReviewSectionKey = 'experience' | 'projects' | 'skills' | 'education' | 'interests';

export function IdentityLabPage() {
  const {
    activeCandidate,
    loadingProfile,
    syntheticDemoOnly,
    refreshAll,
    refreshActiveCandidate,
    recalculateMatches,
  } = useWorkspace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [starterMode, setStarterMode] = useState<'none' | 'upload' | 'manual'>(
    searchParams.get('start') === 'upload' ? 'upload' : 'none',
  );
  const [activeTab, setActiveTab] = useState<ReviewSectionKey>('experience');

  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // Manual profile creation
  const [manualName, setManualName] = useState('');
  const [manualHeadline, setManualHeadline] = useState('');
  const [manualLocation, setManualLocation] = useState('Bengaluru');
  const [manualSkills, setManualSkills] = useState('');
  const [manualProjectTitle, setManualProjectTitle] = useState('');
  const [manualProjectDesc, setManualProjectDesc] = useState('');
  const [creatingManual, setCreatingManual] = useState(false);

  // Editable preferences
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

  // OTP verification
  const [otpCode, setOtpCode] = useState('');
  const [otpNotice, setOtpNotice] = useState<string | null>(null);

  // Proof editing & creation
  const [editingProofId, setEditingProofId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editOrg, setEditOrg] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editImpact, setEditImpact] = useState('');
  const [editTags, setEditTags] = useState('');

  const [urlDrafts, setUrlDrafts] = useState<Record<number, string>>({});
  const [corroborateNotes, setCorroborateNotes] = useState<Record<number, string>>({});
  const [expandedProofDetails, setExpandedProofDetails] = useState<Record<number, boolean>>({});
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
    if (searchParams.get('start') === 'upload') {
      setStarterMode('upload');
    }
  }, [searchParams]);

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
      setLocalError('Unsupported file type. Please choose a PDF (.pdf) resume.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLocalError('Resume exceeds the 5 MB upload limit.');
      return;
    }
    setUploading(true);
    try {
      const res = await api.uploadCv(file);
      setUploadNotice(
        `Parsed ${res.page_count} page(s) and extracted ${res.extracted_proof_count} experience/project entries. Review each section below before saving.`,
      );
      setStarterMode('none');
      if (searchParams.has('start')) {
        searchParams.delete('start');
        setSearchParams(searchParams, { replace: true });
      }
      await refreshAll(res.profile.id);
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to parse resume PDF.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateManualProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) {
      setLocalError('Please enter your name to create a profile.');
      return;
    }
    setCreatingManual(true);
    setLocalError(null);
    setUploadNotice(null);
    try {
      const pdfFile = buildManualProfilePdfFile({
        fullName: manualName.trim(),
        headline: manualHeadline.trim(),
        location: manualLocation.trim(),
        skills: manualSkills.trim(),
        projectSummary: manualProjectTitle.trim(),
      });
      const res = await api.uploadCv(pdfFile);
      const createdId = res.profile.id;
      const skillList = parseCommaList(manualSkills);
      await api.updatePreferences(createdId, {
        full_name: manualName.trim(),
        headline: manualHeadline.trim() || 'Builder & Engineer',
        location: manualLocation.trim() || 'India',
        extracted_skills: skillList,
        technical_interests: skillList.slice(0, 5),
      });
      if (manualProjectTitle.trim() && manualProjectDesc.trim()) {
        await api.addProof(createdId, {
          proof_type: 'project',
          title: manualProjectTitle.trim(),
          description: manualProjectDesc.trim(),
          tech_tags: skillList.slice(0, 6),
          domain_tags: [],
          source_location: 'Added manually',
        });
      }
      await api.saveCandidateProfile(createdId);
      setUploadNotice('Created your profile. Add your interests or click Save & Find Matching Founders.');
      setStarterMode('none');
      setManualName('');
      setManualHeadline('');
      setManualSkills('');
      setManualProjectTitle('');
      setManualProjectDesc('');
      await refreshAll(createdId);
      setActiveTab('projects');
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to create manual profile.');
    } finally {
      setCreatingManual(false);
    }
  };

  const handleSavePreferences = async (andExplore = false) => {
    if (!activeCandidate) return;
    setSavingPrefs(true);
    setLocalError(null);
    setUploadNotice(null);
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
        stated_goals: parseLineList(statedGoals),
        extracted_skills: parseCommaList(skillsText),
      });
      if (andExplore) {
        setSavingProfile(true);
        await api.saveCandidateProfile(activeCandidate.id);
        await refreshActiveCandidate();
        await recalculateMatches(activeCandidate.id);
        navigate('/field');
        return;
      }
      await refreshActiveCandidate();
      await recalculateMatches(activeCandidate.id);
      setUploadNotice('Saved your profile and refreshed founder matches.');
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to save profile details.');
    } finally {
      setSavingPrefs(false);
      setSavingProfile(false);
    }
  };

  const handleRequestOtp = async () => {
    if (!activeCandidate) return;
    setLocalError(null);
    setOtpNotice(null);
    try {
      await api.updatePreferences(activeCandidate.id, {
        test_email: testEmail.trim() || null,
      });
      const res = await api.requestTestEmailVerification(activeCandidate.id);
      setOtpNotice(res.message);
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to request verification code.');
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
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to verify code.');
    }
  };

  const handleDeleteCandidate = async () => {
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      await api.deleteCandidate(activeCandidate.id);
      setUploadNotice('Removed profile from workspace.');
      await refreshAll(null);
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to delete profile.');
    }
  };

  const startEditProof = (proof: CandidateProof) => {
    setEditingProofId(proof.id);
    setEditTitle(proof.title);
    setEditOrg(proof.organization ?? '');
    setEditDesc(proof.description);
    setEditImpact(proof.impact_note ?? '');
    setEditTags(proof.tech_tags.join(', '));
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
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to update entry.');
    }
  };

  const handleConfirmProof = async (proofId: number, currentlyConfirmed: boolean) => {
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      await api.confirmProof(activeCandidate.id, proofId, !currentlyConfirmed);
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to update confirmation.');
    }
  };

  const handleAttachUrl = async (proofId: number) => {
    if (!activeCandidate) return;
    const raw = (urlDrafts[proofId] ?? '').trim();
    if (!raw) return;
    setLocalError(null);
    try {
      await api.attachExternalUrl(activeCandidate.id, proofId, raw);
      setUrlDrafts((prev) => ({ ...prev, [proofId]: '' }));
      await refreshActiveCandidate();
      setUploadNotice('Link attached. Expand Verification Details to confirm inspection.');
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to attach link.');
    }
  };

  const handleCorroborate = async (proofId: number) => {
    if (!activeCandidate) return;
    const note = (corroborateNotes[proofId] ?? '').trim();
    if (note.length < 3) {
      setLocalError('Add a short inspection note (at least 3 characters) after opening the link.');
      return;
    }
    setLocalError(null);
    try {
      await api.corroborateProof(activeCandidate.id, proofId, note);
      setCorroborateNotes((prev) => ({ ...prev, [proofId]: '' }));
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to verify external link.');
    }
  };

  const handleDeleteProof = async (proofId: number) => {
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      await api.deleteProof(activeCandidate.id, proofId);
      await refreshActiveCandidate();
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to remove item.');
    }
  };

  const handleAddProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCandidate || !newTitle.trim() || !newDesc.trim()) return;
    setLocalError(null);
    try {
      await api.addProof(activeCandidate.id, {
        proof_type: newProofType,
        title: newTitle.trim(),
        organization: newOrg.trim() || null,
        description: newDesc.trim(),
        tech_tags: parseCommaList(newTags),
        domain_tags: [],
        impact_note: newImpact.trim() || null,
        source_location: 'Added in My Profile',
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
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to add entry.');
    }
  };

  const addRecommendedInterest = (token: string) => {
    const current = parseCommaList(technicalInterests);
    if (!current.includes(token)) {
      setTechnicalInterests([...current, token].join(', '));
    }
  };

  if (loadingProfile) {
    return <LoadingSkeleton rows={5} />;
  }

  const allProofs = activeCandidate?.proofs ?? [];
  const experienceProofs = allProofs.filter((p) => p.proof_type === 'experience');
  const projectProofs = allProofs.filter((p) => p.proof_type === 'project' || p.proof_type === 'oss');
  const educationProofs = allProofs.filter((p) => p.proof_type === 'education');
  const skillProofs = allProofs.filter((p) => p.proof_type === 'skill');

  const showOnboardingPanel = !activeCandidate || starterMode !== 'none';

  const renderProofCard = (proof: CandidateProof) => {
    const isEditing = editingProofId === proof.id;
    const isConfirmed =
      proof.evidence_status === 'candidate_confirmed' ||
      proof.evidence_status === 'externally_corroborated';
    const detailsOpen = Boolean(expandedProofDetails[proof.id]);

    return (
      <article
        key={proof.id}
        className="rounded-2xl border border-rule bg-white p-6 shadow-soft transition-all"
      >
        {isEditing ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-graphite">Title</label>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-base"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-graphite">
                  Company / Context (optional)
                </label>
                <input
                  value={editOrg}
                  onChange={(e) => setEditOrg(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-base"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-graphite">
                What you built or did
              </label>
              <textarea
                rows={3}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-base"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-graphite">
                  Measurable outcome (keep accurate)
                </label>
                <input
                  value={editImpact}
                  onChange={(e) => setEditImpact(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-graphite">
                  Technologies used (comma-separated)
                </label>
                <input
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void handleSaveProofEdit(proof.id)}
                className="rounded-full bg-ink px-5 py-2 text-sm font-semibold text-paper hover:bg-vermilion"
              >
                Save changes
              </button>
              <button
                type="button"
                onClick={() => setEditingProofId(null)}
                className="rounded-full border border-rule px-5 py-2 text-sm text-graphite hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-serif text-2xl text-ink">
                  {proof.title}
                  {proof.organization && (
                    <span className="font-sans text-base font-normal text-graphite">
                      {' '}
                      · {proof.organization}
                    </span>
                  )}
                </h3>
                <div className="mt-2 flex flex-wrap items-center gap-2.5">
                  <EvidenceClassificationPill status={proof.evidence_status} />
                  {proof.source_location && (
                    <span className="font-mono text-xs text-graphite">{proof.source_location}</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleConfirmProof(proof.id, isConfirmed)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    isConfirmed
                      ? 'border-evidence/35 bg-evidence/10 text-evidence hover:bg-evidence/15'
                      : 'border-ink bg-paper text-ink hover:bg-ink hover:text-paper'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isConfirmed ? 'Confirmed' : 'Confirm entry'}
                </button>
                <button
                  type="button"
                  onClick={() => startEditProof(proof)}
                  className="rounded-full px-3 py-1.5 text-xs font-medium text-graphite hover:bg-cardstock hover:text-ink"
                >
                  Edit
                </button>
                {!syntheticDemoOnly && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteProof(proof.id)}
                    aria-label={`Remove ${proof.title}`}
                    className="rounded-full p-1.5 text-graphite hover:bg-vermilion/10 hover:text-vermilion"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            <p className="mt-3.5 text-base leading-relaxed text-ink/90">{proof.description}</p>

            {proof.impact_note && (
              <div className="mt-3.5 rounded-xl border border-evidence/20 bg-evidence/5 px-4 py-2.5 text-sm text-ink">
                <span className="font-semibold text-evidence">Measured outcome:</span>{' '}
                {proof.impact_note}
              </div>
            )}

            {proof.tech_tags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {proof.tech_tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-rule bg-paper px-3 py-0.5 font-mono text-xs text-ink"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-4 border-t border-rule/70 pt-3">
              <button
                type="button"
                onClick={() =>
                  setExpandedProofDetails((prev) => ({ ...prev, [proof.id]: !detailsOpen }))
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-graphite hover:text-ink"
              >
                {detailsOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                {proof.external_url
                  ? 'Supporting link & verification details'
                  : 'Add a GitHub or demo link (optional)'}
              </button>

              {detailsOpen && (
                <div className="mt-3 space-y-3 rounded-xl bg-paper p-4 text-sm">
                  {proof.external_url ? (
                    <div className="space-y-2.5">
                      <a
                        href={proof.external_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 font-mono text-xs text-vermilion hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {proof.external_url}
                      </a>
                      {proof.evidence_status !== 'externally_corroborated' ? (
                        <div className="space-y-2">
                          <p className="text-xs text-graphite">
                            Attaching a link keeps this self-reported until you open it and record an
                            inspection note.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={corroborateNotes[proof.id] ?? ''}
                              onChange={(e) =>
                                setCorroborateNotes((prev) => ({
                                  ...prev,
                                  [proof.id]: e.target.value,
                                }))
                              }
                              placeholder="Note after opening repo or live demo…"
                              className="min-w-[220px] flex-1 rounded-xl border border-rule bg-white px-3 py-1.5 text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => void handleCorroborate(proof.id)}
                              className="rounded-full bg-evidence px-4 py-1.5 text-xs font-semibold text-paper hover:bg-ink"
                            >
                              Mark Link Verified
                            </button>
                          </div>
                        </div>
                      ) : (
                        proof.confidence_note && (
                          <p className="text-xs text-evidence">{proof.confidence_note}</p>
                        )
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Link2 className="h-4 w-4 text-graphite" />
                      <input
                        type="url"
                        value={urlDrafts[proof.id] ?? ''}
                        onChange={(e) =>
                          setUrlDrafts((prev) => ({ ...prev, [proof.id]: e.target.value }))
                        }
                        placeholder="https://github.com/your-handle/project"
                        className="min-w-[220px] flex-1 rounded-xl border border-rule bg-white px-3 py-1.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAttachUrl(proof.id)}
                        className="rounded-full border border-ink bg-white px-4 py-1.5 text-xs font-semibold text-ink hover:bg-ink hover:text-paper"
                      >
                        Attach Link
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-8">
      {/* Page Heading */}
      <header className="flex flex-col gap-4 border-b border-rule pb-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <div className="font-mono text-xs uppercase tracking-[0.18em] text-vermilion">
            My Profile
          </div>
          <h1 className="mt-2 font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
            Build your <span className="italic">professional identity</span>
          </h1>
          <p className="mt-2.5 text-base leading-relaxed text-graphite sm:text-lg">
            Tell us what you&apos;ve built. We&apos;ll help you find Indian startups where your
            real experience could matter.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeCandidate && !syntheticDemoOnly && (
            <button
              type="button"
              onClick={() => setStarterMode((m) => (m === 'none' ? 'upload' : 'none'))}
              className="rounded-full border border-rule bg-white px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink"
            >
              {starterMode === 'none' ? 'Upload new resume' : 'Back to profile review'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setDemoModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-cardstock px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink"
          >
            <Sparkles className="h-3.5 w-3.5 text-vermilion" />
            Explore a demo
          </button>
        </div>
      </header>

      {localError && (
        <div className="rounded-2xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {localError}
        </div>
      )}
      {uploadNotice && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-evidence/30 bg-evidence/10 px-4 py-3 text-sm text-evidence">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{uploadNotice}</span>
        </div>
      )}

      {/* Two-Path Onboarding Studio */}
      {showOnboardingPanel && (
        <section className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            {/* Option 1: Upload PDF Resume */}
            <div className="warm-card-glow flex flex-col justify-between rounded-3xl border border-rule p-7 shadow-soft sm:p-8">
              <div>
                <span className="inline-flex rounded-full bg-vermilion/10 px-3 py-1 font-mono text-xs font-medium text-vermilion">
                  Option 1 · Fastest Start
                </span>
                <h2 className="mt-4 font-serif text-3xl text-ink">Upload your resume (PDF)</h2>
                <p className="mt-2 text-sm leading-relaxed text-graphite sm:text-base">
                  We extract projects, internships, education, and skills page by page without
                  inventing claims. Max 5 MB.
                </p>
              </div>

              {syntheticDemoOnly ? (
                <div className="mt-6 rounded-2xl border border-ochre/30 bg-ochre/10 p-4 text-sm text-ink">
                  Personal PDF uploads are disabled in public synthetic-only demo mode. Use{' '}
                  <button
                    type="button"
                    onClick={() => setDemoModalOpen(true)}
                    className="font-semibold text-vermilion underline"
                  >
                    Explore a demo
                  </button>{' '}
                  instead.
                </div>
              ) : (
                <label className="mt-6 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-ink/20 bg-paper/70 px-6 py-9 text-center transition-all hover:border-vermilion hover:bg-vermilion/[0.03]">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-vermilion/10 text-vermilion">
                    <Upload className="h-5 w-5" />
                  </span>
                  <span className="mt-3 text-base font-semibold text-ink">
                    {uploading ? 'Reading your resume…' : 'Choose a PDF file to upload'}
                  </span>
                  <span className="mt-1 text-xs text-graphite">
                    Stored privately · Never shared publicly
                  </span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    disabled={uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      void handleCvUpload(f);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />
                </label>
              )}
            </div>

            {/* Option 2: Manual Creation */}
            <div className="flex flex-col justify-between rounded-3xl border border-rule bg-white p-7 shadow-soft sm:p-8">
              <div>
                <span className="inline-flex rounded-full bg-cardstock px-3 py-1 font-mono text-xs font-medium text-graphite">
                  Option 2 · Start Without a File
                </span>
                <h2 className="mt-4 font-serif text-3xl text-ink">Create a profile manually</h2>
                <p className="mt-2 text-sm leading-relaxed text-graphite sm:text-base">
                  Share your name, headline, core stack, and one concrete thing you&apos;ve built.
                </p>
              </div>

              {syntheticDemoOnly ? (
                <div className="mt-6 rounded-2xl border border-rule bg-cardstock/50 p-4 text-sm text-graphite">
                  Manual personal profile creation is disabled in public synthetic demo mode.
                </div>
              ) : starterMode === 'manual' ? (
                <form onSubmit={handleCreateManualProfile} className="mt-5 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      required
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="Your full name"
                      className="rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                    />
                    <input
                      value={manualLocation}
                      onChange={(e) => setManualLocation(e.target.value)}
                      placeholder="City (e.g. Bengaluru)"
                      className="rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                    />
                  </div>
                  <input
                    value={manualHeadline}
                    onChange={(e) => setManualHeadline(e.target.value)}
                    placeholder="Headline (e.g. Backend & Applied ML Engineer)"
                    className="w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                  />
                  <input
                    value={manualSkills}
                    onChange={(e) => setManualSkills(e.target.value)}
                    placeholder="Core technologies (e.g. Python, FastAPI, React)"
                    className="w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                  />
                  <input
                    value={manualProjectTitle}
                    onChange={(e) => setManualProjectTitle(e.target.value)}
                    placeholder="Top project title (optional)"
                    className="w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                  />
                  {manualProjectTitle.trim() && (
                    <textarea
                      rows={2}
                      value={manualProjectDesc}
                      onChange={(e) => setManualProjectDesc(e.target.value)}
                      placeholder="Briefly describe what you built and the outcome"
                      className="w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                    />
                  )}
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={creatingManual}
                      className="rounded-full bg-vermilion px-6 py-2.5 text-sm font-semibold text-paper hover:bg-ink disabled:opacity-50"
                    >
                      {creatingManual ? 'Creating…' : 'Create Profile'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStarterMode('none')}
                      className="text-sm text-graphite hover:text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => setStarterMode('manual')}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-ink bg-paper px-6 py-3.5 text-base font-semibold text-ink transition-colors hover:bg-cardstock"
                  >
                    <PenLine className="h-4 w-4" />
                    Enter my details manually
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Guided Profile Review Workspace */}
      {activeCandidate && (
        <section className="space-y-6">
          {/* Active Identity Card */}
          <div className="flex flex-col justify-between gap-4 rounded-3xl border border-rule bg-white p-6 shadow-soft sm:flex-row sm:items-center sm:p-7">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-serif text-3xl text-ink">
                  {activeCandidate.full_name.replace(/^\[Synthetic Fixture [A-C]\]\s*/i, '')}
                </h2>
                {activeCandidate.is_synthetic_fixture && (
                  <span className="rounded-full border border-ochre/30 bg-ochre/10 px-3 py-0.5 text-xs font-medium text-ochre">
                    Sample Profile
                  </span>
                )}
                {activeCandidate.profile_confirmed && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-evidence/30 bg-evidence/10 px-3 py-0.5 text-xs font-medium text-evidence">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved
                  </span>
                )}
              </div>
              <p className="mt-1 text-base text-graphite">
                {activeCandidate.headline} · {activeCandidate.location}
              </p>
            </div>

            <button
              type="button"
              disabled={savingPrefs || savingProfile}
              onClick={() => void handleSavePreferences(true)}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-vermilion px-6 py-3.5 text-sm font-semibold text-paper shadow-soft transition-all hover:-translate-y-0.5 hover:bg-ink disabled:opacity-50"
            >
              {savingProfile ? 'Finding founders…' : 'Save & Find Matching Founders'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* Pill Navigation Across Profile Sections */}
          <nav
            aria-label="Profile review sections"
            className="inline-flex flex-wrap gap-1.5 rounded-full border border-rule bg-cardstock/60 p-1.5"
          >
            {(
              [
                ['experience', `Experience (${experienceProofs.length})`],
                ['projects', `Projects (${projectProofs.length})`],
                ['skills', `Technical skills (${activeCandidate.extracted_skills.length})`],
                ['education', `Education (${educationProofs.length})`],
                ['interests', 'Interests & Goals'],
              ] as Array<[ReviewSectionKey, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition-all sm:text-sm ${
                  activeTab === key
                    ? 'bg-ink text-paper shadow-sm'
                    : 'text-graphite hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Section Content */}
          {(activeTab === 'experience' || activeTab === 'projects' || activeTab === 'education') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-graphite sm:text-base">
                  {activeTab === 'experience' &&
                    'Work and internship roles carry the highest weight when matching you to founders.'}
                  {activeTab === 'projects' &&
                    'Shipped builds and open-source work show founders concretely how you solve problems.'}
                  {activeTab === 'education' &&
                    'Academic background provides context alongside your shipped work.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setNewProofType(
                      activeTab === 'experience'
                        ? 'experience'
                        : activeTab === 'education'
                          ? 'education'
                          : 'project',
                    );
                    setShowAddProof((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-cardstock"
                >
                  <Plus className="h-4 w-4" />
                  Add {activeTab === 'experience' ? 'role' : activeTab === 'education' ? 'education' : 'project'}
                </button>
              </div>

              {showAddProof && (
                <form
                  onSubmit={handleAddProof}
                  className="space-y-4 rounded-2xl border border-ink/20 bg-white p-6 shadow-soft"
                >
                  <h3 className="font-serif text-2xl text-ink">Add an entry</h3>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold text-graphite">Category</label>
                      <select
                        value={newProofType}
                        onChange={(e) => setNewProofType(e.target.value as ProofKind)}
                        className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3 py-2 text-sm"
                      >
                        <option value="project">Project</option>
                        <option value="experience">Work Experience</option>
                        <option value="oss">Open Source</option>
                        <option value="education">Education</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-graphite">Title</label>
                      <input
                        required
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="e.g. FastAPI Inference Proxy"
                        className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-graphite">
                        Organization (optional)
                      </label>
                      <input
                        value={newOrg}
                        onChange={(e) => setNewOrg(e.target.value)}
                        placeholder="Company or University"
                        className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-graphite">Description</label>
                    <textarea
                      required
                      rows={3}
                      value={newDesc}
                      onChange={(e) => setNewDesc(e.target.value)}
                      placeholder="What did you build, and how did it work?"
                      className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <input
                      value={newTags}
                      onChange={(e) => setNewTags(e.target.value)}
                      placeholder="Technologies (Python, React…)"
                      className="rounded-xl border border-rule bg-paper px-3 py-2 text-sm"
                    />
                    <input
                      value={newImpact}
                      onChange={(e) => setNewImpact(e.target.value)}
                      placeholder="Measurable outcome (optional)"
                      className="rounded-xl border border-rule bg-paper px-3 py-2 text-sm"
                    />
                    <input
                      type="url"
                      value={newExternalUrl}
                      onChange={(e) => setNewExternalUrl(e.target.value)}
                      placeholder="GitHub / demo URL (optional)"
                      className="rounded-xl border border-rule bg-paper px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex gap-3">
                    <button
                      type="submit"
                      className="rounded-full bg-vermilion px-5 py-2 text-sm font-semibold text-paper hover:bg-ink"
                    >
                      Add to profile
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddProof(false)}
                      className="rounded-full border border-rule px-5 py-2 text-sm text-graphite hover:text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {activeTab === 'experience' &&
                (experienceProofs.length === 0 ? (
                  <div className="rounded-2xl border border-rule bg-cardstock/40 p-7 text-base text-graphite">
                    No work or internship roles added yet. Add a role above or inspect{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('projects')}
                      className="font-semibold text-vermilion underline"
                    >
                      Projects
                    </button>
                    .
                  </div>
                ) : (
                  <div className="space-y-4">{experienceProofs.map(renderProofCard)}</div>
                ))}

              {activeTab === 'projects' &&
                (projectProofs.length === 0 ? (
                  <div className="rounded-2xl border border-rule bg-cardstock/40 p-7 text-base text-graphite">
                    No projects added yet. Adding even one concrete build helps founders see how you
                    solve problems.
                  </div>
                ) : (
                  <div className="space-y-4">{projectProofs.map(renderProofCard)}</div>
                ))}

              {activeTab === 'education' &&
                (educationProofs.length === 0 ? (
                  <div className="rounded-2xl border border-rule bg-cardstock/40 p-7 text-base text-graphite">
                    No education entries recorded. Add one above if helpful.
                  </div>
                ) : (
                  <div className="space-y-4">{educationProofs.map(renderProofCard)}</div>
                ))}
            </div>
          )}

          {activeTab === 'skills' && (
            <div className="space-y-6 rounded-3xl border border-rule bg-white p-6 shadow-soft sm:p-8">
              <div>
                <h3 className="font-serif text-3xl text-ink">Technical skills</h3>
                <p className="mt-1.5 text-sm text-graphite sm:text-base">
                  Skills help discovery, while your shipped projects and roles provide concrete proof.
                </p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink">
                  Technologies &amp; tools (comma-separated)
                </label>
                <textarea
                  rows={3}
                  value={skillsText}
                  onChange={(e) => setSkillsText(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-rule bg-paper p-3.5 text-base"
                />
              </div>

              {parseCommaList(skillsText).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {parseCommaList(skillsText).map((skill) => (
                    <span
                      key={skill}
                      className="rounded-full border border-rule bg-paper px-3.5 py-1 font-mono text-xs text-ink"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              {skillProofs.length > 0 && (
                <div className="space-y-3 border-t border-rule pt-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-graphite">
                    Skill entries from your resume
                  </div>
                  {skillProofs.map(renderProofCard)}
                </div>
              )}

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={() => void handleSavePreferences(false)}
                  className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-2.5 text-sm font-semibold text-paper hover:bg-vermilion disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {savingPrefs ? 'Saving…' : 'Save skills'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'interests' && (
            <div className="space-y-6 rounded-3xl border border-rule bg-white p-6 shadow-soft sm:p-8">
              <div>
                <h3 className="font-serif text-3xl text-ink">
                  Your details, interests &amp; career goals
                </h3>
                <p className="mt-1.5 text-sm text-graphite sm:text-base">
                  We never guess your goals from your resume. Confirm what kind of teams and problems
                  you want to work on next.
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-semibold text-ink">Full name</label>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink">Headline</label>
                  <input
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink">Current city</label>
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink">
                    Preferred cities / remote
                  </label>
                  <input
                    value={preferredLocations}
                    onChange={(e) => setPreferredLocations(e.target.value)}
                    placeholder="Bengaluru, Remote"
                    className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink">
                    Target industries &amp; sectors
                  </label>
                  <input
                    value={targetIndustries}
                    onChange={(e) => setTargetIndustries(e.target.value)}
                    placeholder="AI Infrastructure, Developer Tools, Fintech"
                    className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink">
                    Preferred company stages
                  </label>
                  <input
                    value={targetStages}
                    onChange={(e) => setTargetStages(e.target.value)}
                    placeholder="Seed, Series A, Series B"
                    className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink">GitHub URL</label>
                  <input
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-ink">Portfolio URL</label>
                  <input
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink">
                  Technical interests (used directly in matching)
                </label>
                <input
                  value={technicalInterests}
                  onChange={(e) => setTechnicalInterests(e.target.value)}
                  placeholder="llm inference, observability, python, voice"
                  className="mt-1.5 w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-base"
                />
                {activeCandidate.extracted_domain_interests.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-graphite">
                    <span>Suggested from your resume:</span>
                    {activeCandidate.extracted_domain_interests.map((hint) => (
                      <button
                        key={hint}
                        type="button"
                        onClick={() => addRecommendedInterest(hint)}
                        className="rounded-full border border-rule bg-paper px-3 py-1 font-mono text-xs text-ink hover:border-vermilion hover:text-vermilion"
                      >
                        + {hint}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-ink">
                  Career goals (one per line)
                </label>
                <textarea
                  rows={3}
                  value={statedGoals}
                  onChange={(e) => setStatedGoals(e.target.value)}
                  placeholder="Join an early-stage Indian AI infrastructure team working on latency and reliability."
                  className="mt-1.5 w-full rounded-xl border border-rule bg-paper p-3.5 text-base"
                />
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={() => void handleSavePreferences(false)}
                  className="inline-flex items-center gap-2 rounded-full border border-ink bg-white px-6 py-2.5 text-sm font-semibold text-ink hover:bg-cardstock disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {savingPrefs ? 'Saving…' : 'Save preferences'}
                </button>
                <button
                  type="button"
                  disabled={savingPrefs || savingProfile}
                  onClick={() => void handleSavePreferences(true)}
                  className="inline-flex items-center gap-2 rounded-full bg-vermilion px-6 py-2.5 text-sm font-semibold text-paper hover:bg-ink disabled:opacity-50"
                >
                  Save &amp; Find Matching Founders
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Progressive Disclosure: Advanced Test Email Verification & Privacy */}
          <details className="rounded-2xl border border-rule bg-cardstock/45 p-5">
            <summary className="cursor-pointer text-sm font-semibold text-ink">
              Advanced settings: candidate test-email verification, raw resume text &amp; privacy
            </summary>

            <div className="mt-5 grid gap-6 border-t border-rule pt-5 md:grid-cols-2">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <MailCheck className="h-4 w-4 text-vermilion" />
                    Test-Email Ownership Verification
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-xs ${
                      activeCandidate.test_email_verified
                        ? 'bg-evidence/10 text-evidence'
                        : 'bg-ochre/10 text-ochre'
                    }`}
                  >
                    {activeCandidate.test_email_verified ? 'Verified' : 'Unverified'}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-graphite">
                  Required only if you want to send yourself SMTP preview tests from Letter Room.
                  Copy and export always work independently.
                </p>
                <input
                  type="email"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="your-email@domain.com"
                  className="w-full rounded-xl border border-rule bg-white px-3.5 py-2 text-sm"
                />
                {!syntheticDemoOnly && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRequestOtp()}
                      className="rounded-full border border-ink bg-white px-4 py-1.5 text-xs font-semibold text-ink hover:bg-ink hover:text-paper"
                    >
                      Request verification code
                    </button>
                    <input
                      type="text"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="Enter code"
                      className="w-32 rounded-xl border border-rule bg-white px-3 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={!otpCode.trim()}
                      onClick={() => void handleConfirmOtp()}
                      className="rounded-full bg-evidence px-4 py-1.5 text-xs font-semibold text-paper disabled:opacity-40"
                    >
                      Verify
                    </button>
                  </div>
                )}
                {otpNotice && (
                  <div className="rounded-xl border border-rule bg-white p-3 text-xs text-ink">
                    {otpNotice}
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <button
                    type="button"
                    onClick={() => setShowRawCv((v) => !v)}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-ink hover:text-vermilion"
                  >
                    <FileText className="h-4 w-4" />
                    {showRawCv ? 'Hide raw extracted resume text' : 'Inspect raw extracted resume text'}
                  </button>
                  {showRawCv && (
                    <pre className="mt-2 max-h-48 overflow-auto rounded-xl border border-rule bg-white p-3 font-mono text-xs whitespace-pre-wrap text-ink">
                      {activeCandidate.raw_cv_text || 'No raw resume text stored for this profile.'}
                    </pre>
                  )}
                </div>

                {!syntheticDemoOnly && (
                  <div className="border-t border-rule pt-4">
                    <button
                      type="button"
                      onClick={() => void handleDeleteCandidate()}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-vermilion hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete this profile and uploaded resume from workspace
                    </button>
                  </div>
                )}
              </div>
            </div>
          </details>
        </section>
      )}

      <DemoPickerModal
        open={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        destination="/identity"
      />
    </div>
  );
}
