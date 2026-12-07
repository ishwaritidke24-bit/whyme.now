import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Check,
  Compass,
  FileText,
  FolderGit2,
  GraduationCap,
  MailCheck,
  PenLine,
  Plus,
  Save,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import { DemoPickerModal } from '../../components/DemoPickerModal';
import { LoadingSkeleton } from '../../components/EditorialBadges';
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

type ReviewSectionKey = 'education' | 'experience' | 'projects' | 'skills' | 'interests';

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
  const [activeTab, setActiveTab] = useState<ReviewSectionKey>('education');

  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [justUploadedStats, setJustUploadedStats] = useState<{
    pages: number;
    education: number;
    experience: number;
    projects: number;
    skills: number;
  } | null>(null);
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

  // Editable preferences & skills
  const [fullName, setFullName] = useState('');
  const [headline, setHeadline] = useState('');
  const [location, setLocation] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [targetIndustries, setTargetIndustries] = useState('');
  const [targetStages, setTargetStages] = useState('');
  const [preferredLocations, setPreferredLocations] = useState('');
  const [technicalInterests, setTechnicalInterests] = useState('');
  const [statedGoals, setStatedGoals] = useState('');
  const [skillsList, setSkillsList] = useState<string[]>([]);
  const [newSkillInput, setNewSkillInput] = useState('');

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
  const [editUrl, setEditUrl] = useState('');

  const [showRawCv, setShowRawCv] = useState(false);
  const [showAddProof, setShowAddProof] = useState(false);
  const [newProofType, setNewProofType] = useState<ProofKind>('education');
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
    setGithubUrl(activeCandidate.github_url ?? '');
    setPortfolioUrl(activeCandidate.portfolio_url ?? '');
    setTestEmail(activeCandidate.test_email ?? '');
    setTargetIndustries(activeCandidate.target_industries.join(', '));
    setTargetStages(activeCandidate.target_stages.join(', '));
    setPreferredLocations(
      activeCandidate.preferred_locations.length > 0
        ? activeCandidate.preferred_locations.join(', ')
        : activeCandidate.location && !/not specified/i.test(activeCandidate.location)
          ? activeCandidate.location
          : '',
    );
    setTechnicalInterests(
      activeCandidate.technical_interests.length > 0
        ? activeCandidate.technical_interests.join(', ')
        : activeCandidate.extracted_domain_interests.join(', '),
    );
    setStatedGoals(activeCandidate.stated_goals.join('\n'));
    setSkillsList(activeCandidate.extracted_skills);

    // Pick a helpful initial tab based on what actually exists in this profile
    const proofs = activeCandidate.proofs ?? [];
    const hasEdu = proofs.some((p) => p.proof_type === 'education');
    const hasExp = proofs.some((p) => p.proof_type === 'experience');
    const hasProj = proofs.some((p) => p.proof_type === 'project' || p.proof_type === 'oss');
    if (hasEdu) setActiveTab('education');
    else if (hasExp) setActiveTab('experience');
    else if (hasProj) setActiveTab('projects');
    else if (activeCandidate.extracted_skills.length > 0) setActiveTab('skills');
  }, [activeCandidate?.id]);

  // Keep form fields synced on refresh of same candidate
  useEffect(() => {
    if (!activeCandidate) return;
    setFullName(activeCandidate.full_name);
    setHeadline(activeCandidate.headline);
    setLocation(activeCandidate.location);
    setGithubUrl(activeCandidate.github_url ?? '');
    setPortfolioUrl(activeCandidate.portfolio_url ?? '');
    setTestEmail(activeCandidate.test_email ?? '');
    setTargetIndustries(activeCandidate.target_industries.join(', '));
    setTargetStages(activeCandidate.target_stages.join(', '));
    setPreferredLocations(
      activeCandidate.preferred_locations.length > 0
        ? activeCandidate.preferred_locations.join(', ')
        : activeCandidate.location && !/not specified/i.test(activeCandidate.location)
          ? activeCandidate.location
          : '',
    );
    setTechnicalInterests(
      activeCandidate.technical_interests.length > 0
        ? activeCandidate.technical_interests.join(', ')
        : activeCandidate.extracted_domain_interests.join(', '),
    );
    setStatedGoals(activeCandidate.stated_goals.join('\n'));
    setSkillsList(activeCandidate.extracted_skills);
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
      const proofs = res.profile.proofs ?? [];
      const eduCount = proofs.filter((p) => p.proof_type === 'education').length;
      const expCount = proofs.filter((p) => p.proof_type === 'experience').length;
      const projCount = proofs.filter(
        (p) => p.proof_type === 'project' || p.proof_type === 'oss',
      ).length;
      const skillCount = res.profile.extracted_skills.length;

      setJustUploadedStats({
        pages: res.page_count,
        education: eduCount,
        experience: expCount,
        projects: projCount,
        skills: skillCount,
      });
      setUploadNotice(
        `Resume read (${res.page_count} page${res.page_count === 1 ? '' : 's'}). Review what we found below.`,
      );
      setStarterMode('none');
      if (searchParams.has('start')) {
        searchParams.delete('start');
        setSearchParams(searchParams, { replace: true });
      }
      await refreshAll(res.profile.id);
      if (eduCount > 0) setActiveTab('education');
      else if (expCount > 0) setActiveTab('experience');
      else if (projCount > 0) setActiveTab('projects');
      else setActiveTab('skills');
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Could not read that resume PDF.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateManualProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) {
      setLocalError('Please enter your name to continue.');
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
      setUploadNotice('Profile created. Review your details or tap Find matching founders.');
      setStarterMode('none');
      setManualName('');
      setManualHeadline('');
      setManualSkills('');
      setManualProjectTitle('');
      setManualProjectDesc('');
      await refreshAll(createdId);
      setActiveTab('projects');
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Could not create profile.');
    } finally {
      setCreatingManual(false);
    }
  };

  const handleSavePreferences = async (andExplore = false, overrideSkills?: string[]) => {
    if (!activeCandidate) return;
    setSavingPrefs(true);
    setLocalError(null);
    setUploadNotice(null);
    try {
      await api.updatePreferences(activeCandidate.id, {
        full_name: fullName.trim(),
        headline: headline.trim(),
        location: location.trim(),
        github_url: githubUrl.trim() || null,
        portfolio_url: portfolioUrl.trim() || null,
        test_email: testEmail.trim() || null,
        target_industries: parseCommaList(targetIndustries),
        target_stages: parseCommaList(targetStages),
        preferred_locations: parseCommaList(preferredLocations),
        technical_interests: parseCommaList(technicalInterests),
        stated_goals: parseLineList(statedGoals),
        extracted_skills: overrideSkills ?? skillsList,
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
      setUploadNotice('Saved your updates.');
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Could not save changes.');
    } finally {
      setSavingPrefs(false);
      setSavingProfile(false);
    }
  };

  const handleAddSkillChip = async () => {
    const tokens = parseCommaList(newSkillInput);
    if (tokens.length === 0) return;
    const merged = [...skillsList];
    for (const token of tokens) {
      if (!merged.some((s) => s.toLowerCase() === token.toLowerCase())) {
        merged.push(token);
      }
    }
    setSkillsList(merged);
    setNewSkillInput('');
    if (activeCandidate && !syntheticDemoOnly) {
      await handleSavePreferences(false, merged);
    }
  };

  const handleRemoveSkillChip = async (skillToRemove: string) => {
    const updated = skillsList.filter((s) => s !== skillToRemove);
    setSkillsList(updated);
    if (activeCandidate && !syntheticDemoOnly) {
      await handleSavePreferences(false, updated);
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
      setJustUploadedStats(null);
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
    setEditUrl(proof.external_url ?? '');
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
      if (editUrl.trim()) {
        await api.attachExternalUrl(activeCandidate.id, proofId, editUrl.trim());
      }
      setEditingProofId(null);
      await refreshActiveCandidate();
      await recalculateMatches(activeCandidate.id);
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to update item.');
    }
  };

  const handleConfirmProof = async (proofId: number, currentlyConfirmed: boolean) => {
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      await api.confirmProof(activeCandidate.id, proofId, !currentlyConfirmed);
      await refreshActiveCandidate();
      await recalculateMatches(activeCandidate.id);
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.detail : 'Failed to update confirmation.');
    }
  };

  const handleDeleteProof = async (proofId: number) => {
    if (!activeCandidate) return;
    setLocalError(null);
    try {
      await api.deleteProof(activeCandidate.id, proofId);
      await refreshActiveCandidate();
      await recalculateMatches(activeCandidate.id);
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
      await recalculateMatches(activeCandidate.id);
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
  const educationProofs = allProofs.filter((p) => p.proof_type === 'education');
  const experienceProofs = allProofs.filter((p) => p.proof_type === 'experience');
  const projectProofs = allProofs.filter((p) => p.proof_type === 'project' || p.proof_type === 'oss');

  const showOnboardingPanel = !activeCandidate || starterMode !== 'none';

  const renderMinimalProofCard = (proof: CandidateProof) => {
    const isEditing = editingProofId === proof.id;
    const isConfirmed =
      proof.evidence_status === 'candidate_confirmed' ||
      proof.evidence_status === 'externally_corroborated';
    const isEducation = proof.proof_type === 'education';

    return (
      <article
        key={proof.id}
        className="rounded-2xl border border-rule bg-white p-5 transition-colors hover:border-ink/25 sm:p-6"
      >
        {isEditing ? (
          <div className="space-y-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-graphite">
                  {isEducation ? 'Degree / Course' : 'Title'}
                </label>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-graphite">
                  {isEducation ? 'School / College' : 'Company / Organization'}
                </label>
                <input
                  value={editOrg}
                  onChange={(e) => setEditOrg(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm text-ink"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-graphite">
                {isEducation ? 'Summary or key coursework' : 'What you built or worked on'}
              </label>
              <textarea
                rows={2}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm text-ink"
              />
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-graphite">
                  Result or grade (optional)
                </label>
                <input
                  value={editImpact}
                  onChange={(e) => setEditImpact(e.target.value)}
                  placeholder="e.g. Cut latency by 50%"
                  className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-graphite">
                  Link (optional)
                </label>
                <input
                  type="url"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  placeholder="https://github.com/..."
                  className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm text-ink"
                />
              </div>
            </div>
            {!isEducation && (
              <div>
                <label className="block text-xs font-medium text-graphite">
                  Skills used (comma-separated)
                </label>
                <input
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm text-ink"
                />
              </div>
            )}
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleSaveProofEdit(proof.id)}
                className="rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-paper hover:bg-vermilion"
              >
                Save changes
              </button>
              <button
                type="button"
                onClick={() => setEditingProofId(null)}
                className="rounded-lg border border-rule px-4 py-2 text-xs font-medium text-graphite hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="font-serif text-[22px] leading-snug text-ink">
                  {proof.title}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-graphite">
                  {proof.organization && (
                    <span className="font-medium text-ink/80">{proof.organization}</span>
                  )}
                  {proof.organization && proof.source_location && (
                    <span aria-hidden="true">·</span>
                  )}
                  {proof.source_location && (
                    <span className="font-mono text-[11px] text-graphite/80">
                      Source: {proof.source_location}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleConfirmProof(proof.id, isConfirmed)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isConfirmed
                      ? 'border-evidence/30 bg-evidence/10 text-evidence hover:bg-evidence/15'
                      : 'border-ink/20 bg-paper text-ink hover:border-ink hover:bg-cardstock'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  {isConfirmed ? 'Confirmed' : 'Looks right'}
                </button>
                <button
                  type="button"
                  onClick={() => startEditProof(proof)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-graphite hover:bg-cardstock hover:text-ink"
                >
                  Edit
                </button>
                {!syntheticDemoOnly && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteProof(proof.id)}
                    aria-label={`Remove ${proof.title}`}
                    className="rounded-lg p-1.5 text-graphite/75 hover:bg-vermilion/10 hover:text-vermilion"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {proof.description && (
              <p className="mt-3 text-sm leading-relaxed text-ink/85">{proof.description}</p>
            )}

            {proof.impact_note && (
              <p className="mt-2.5 text-xs font-medium text-evidence">
                Highlight: {proof.impact_note}
              </p>
            )}

            {proof.tech_tags.length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {proof.tech_tags.slice(0, 6).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-rule bg-paper px-2.5 py-0.5 font-mono text-[11px] text-ink/80"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </article>
    );
  };

  const categoryCards: Array<{
    key: ReviewSectionKey;
    title: string;
    label: string;
    count: number;
    preview: string;
    icon: typeof GraduationCap;
  }> = [
    {
      key: 'education',
      title: 'Education',
      label: `Education (${educationProofs.length})`,
      count: educationProofs.length,
      preview:
        educationProofs[0]?.organization ||
        educationProofs[0]?.title ||
        'Degree or college',
      icon: GraduationCap,
    },
    {
      key: 'experience',
      title: 'Experience',
      label: `Experience (${experienceProofs.length})`,
      count: experienceProofs.length,
      preview:
        experienceProofs[0]?.organization ||
        experienceProofs[0]?.title ||
        'Jobs or internships',
      icon: Briefcase,
    },
    {
      key: 'projects',
      title: 'Projects',
      label: `Projects (${projectProofs.length})`,
      count: projectProofs.length,
      preview: projectProofs[0]?.title || 'Things you built',
      icon: FolderGit2,
    },
    {
      key: 'skills',
      title: 'Skills',
      label: `Skills (${skillsList.length})`,
      count: skillsList.length,
      preview:
        skillsList.length > 0 ? skillsList.slice(0, 3).join(', ') : 'Tools & languages',
      icon: Sparkles,
    },
  ];

  return (
    <div className="mx-auto max-w-[980px] space-y-8">
      {/* Minimal Header */}
      <header className="flex flex-col gap-4 border-b border-rule pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-vermilion">
            My Profile
          </div>
          <h1 className="mt-1.5 font-serif text-4xl font-normal tracking-tight text-ink sm:text-[44px]">
            Build your <span className="italic">professional identity</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-graphite sm:text-base">
            Upload your resume to see the key details we pull out—like education and skills—so you
            can confirm everything in seconds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeCandidate && !syntheticDemoOnly && (
            <button
              type="button"
              onClick={() => setStarterMode((m) => (m === 'none' ? 'upload' : 'none'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rule bg-white px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink"
            >
              <Upload className="h-3.5 w-3.5 text-vermilion" />
              {starterMode === 'none' ? 'Upload new resume' : 'Back to summary'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setDemoModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rule bg-cardstock/60 px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink"
          >
            <Compass className="h-3.5 w-3.5 text-vermilion" />
            Try a sample
          </button>
        </div>
      </header>

      {localError && (
        <div className="rounded-xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {localError}
        </div>
      )}
      {uploadNotice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-evidence/30 bg-evidence/10 px-4 py-3 text-sm text-evidence">
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0" />
            <span>{uploadNotice}</span>
          </div>
          {justUploadedStats && (
            <span className="hidden font-mono text-xs sm:inline">
              {justUploadedStats.education} edu · {justUploadedStats.experience} exp ·{' '}
              {justUploadedStats.projects} projects · {justUploadedStats.skills} skills
            </span>
          )}
        </div>
      )}

      {/* Step 1: Clean, Calm PDF Upload Studio */}
      {showOnboardingPanel && (
        <section className="rounded-3xl border border-rule bg-white p-6 shadow-soft sm:p-9">
          {syntheticDemoOnly ? (
            <div className="space-y-3 text-center">
              <p className="text-sm text-graphite">
                Resume uploads are turned off in public demo mode.
              </p>
              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-5 py-2.5 text-sm font-semibold text-paper hover:bg-vermilion"
              >
                Explore sample resumes
              </button>
            </div>
          ) : starterMode === 'manual' ? (
            <form onSubmit={handleCreateManualProfile} className="space-y-4">
              <div className="flex items-center justify-between border-b border-rule pb-3">
                <h2 className="font-serif text-2xl text-ink">Quick manual profile</h2>
                <button
                  type="button"
                  onClick={() => setStarterMode('upload')}
                  className="text-xs font-medium text-graphite hover:text-ink"
                >
                  Upload PDF instead
                </button>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <input
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Your full name"
                  className="rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-sm"
                />
                <input
                  value={manualLocation}
                  onChange={(e) => setManualLocation(e.target.value)}
                  placeholder="City (e.g. Bengaluru)"
                  className="rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-sm"
                />
              </div>
              <input
                value={manualHeadline}
                onChange={(e) => setManualHeadline(e.target.value)}
                placeholder="What best describes you? (e.g. CS Student, Product Engineer)"
                className="w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-sm"
              />
              <input
                value={manualSkills}
                onChange={(e) => setManualSkills(e.target.value)}
                placeholder="Your main skills (e.g. Python, React, Figma)"
                className="w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-sm"
              />
              <input
                value={manualProjectTitle}
                onChange={(e) => setManualProjectTitle(e.target.value)}
                placeholder="One project or experience highlight (optional)"
                className="w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-sm"
              />
              {manualProjectTitle.trim() && (
                <textarea
                  rows={2}
                  value={manualProjectDesc}
                  onChange={(e) => setManualProjectDesc(e.target.value)}
                  placeholder="Briefly describe what you did"
                  className="w-full rounded-xl border border-rule bg-paper px-3.5 py-2.5 text-sm"
                />
              )}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={creatingManual}
                  className="rounded-lg bg-vermilion px-5 py-2.5 text-sm font-semibold text-paper hover:bg-obsidian disabled:opacity-50"
                >
                  {creatingManual ? 'Saving…' : 'Create Profile'}
                </button>
                {activeCandidate && (
                  <button
                    type="button"
                    onClick={() => setStarterMode('none')}
                    className="text-sm text-graphite hover:text-ink"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div className="space-y-6">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-ink/20 bg-paper/70 px-6 py-10 text-center transition-all hover:border-vermilion hover:bg-vermilion/[0.02]">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-obsidian text-paper">
                  <Upload className="h-5 w-5" />
                </span>
                <span className="mt-4 text-base font-semibold text-ink">
                  {uploading ? 'Reading your resume…' : 'Choose a PDF file to upload'}
                </span>
                <span className="mt-1 text-xs text-graphite">
                  PDF format, up to 5 MB · Stays private in your workspace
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

              {/* Simple visual explanation of what we extract */}
              <div className="flex flex-col items-center justify-between gap-4 border-t border-rule pt-5 sm:flex-row">
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-graphite">
                  <span className="font-medium text-ink">What we pull out cleanly:</span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-cardstock px-2.5 py-1 text-ink">
                    <GraduationCap className="h-3.5 w-3.5 text-vermilion" /> Education
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-cardstock px-2.5 py-1 text-ink">
                    <Briefcase className="h-3.5 w-3.5 text-vermilion" /> Experience
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-cardstock px-2.5 py-1 text-ink">
                    <FolderGit2 className="h-3.5 w-3.5 text-vermilion" /> Projects
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-cardstock px-2.5 py-1 text-ink">
                    <Sparkles className="h-3.5 w-3.5 text-vermilion" /> Skills
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setStarterMode('manual')}
                  className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-ink underline decoration-rule underline-offset-4 hover:decoration-vermilion"
                >
                  <PenLine className="h-3.5 w-3.5" />
                  Fill in manually instead
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Step 2: Interactive Minimal Resume Reader */}
      {activeCandidate && (
        <section className="space-y-6">
          {/* Calm Person Header */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-rule bg-white p-5 sm:flex-row sm:items-center sm:p-6">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-serif text-3xl text-ink">
                  {activeCandidate.full_name.replace(/^\[Synthetic Fixture [A-C]\]\s*/i, '')}
                </h2>
                {activeCandidate.is_synthetic_fixture && (
                  <span className="rounded-md border border-ochre/30 bg-ochre/10 px-2 py-0.5 text-[11px] font-medium text-ochre">
                    Sample profile
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-graphite">
                {activeCandidate.headline} · {activeCandidate.location}
              </p>
              {(skillsList.length === 0 || !technicalInterests.trim()) && (
                <p className="mt-2 text-xs font-medium text-ochre">
                  Next step:{' '}
                  {skillsList.length === 0
                    ? 'Add a few skills below so we can match you with startups.'
                    : 'Add your interests in Goals & Preferences for stronger matches.'}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={savingPrefs || savingProfile}
              onClick={() => void handleSavePreferences(true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-vermilion px-5 py-3 text-sm font-semibold text-paper transition-colors hover:bg-obsidian disabled:opacity-50"
            >
              <span>{savingProfile ? 'Finding founders…' : 'Find matching founders'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* Interactive "What We Found" 4-Tile Resume Map */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs font-medium text-graphite">
                Tap any card below to check or edit what was found in your resume
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('interests')}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'interests'
                    ? 'border-ink bg-obsidian text-paper'
                    : 'border-rule bg-white text-ink hover:border-ink/40'
                }`}
              >
                <Target className="h-3.5 w-3.5 text-vermilion" />
                Goals &amp; Preferences
              </button>
            </div>

            <div
              role="navigation"
              aria-label="What was found in your resume"
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              {categoryCards.map((card) => {
                const Icon = card.icon;
                const isSelected = activeTab === card.key;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(card.key);
                      setShowAddProof(false);
                    }}
                    className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                      isSelected
                        ? 'border-ink bg-obsidian text-paper shadow-soft'
                        : 'border-rule bg-white text-ink hover:border-ink/35 hover:bg-cardstock/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                          isSelected
                            ? 'bg-white/10 text-[#EA7154]'
                            : 'bg-cardstock text-vermilion'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span
                        className={`font-mono text-xs font-semibold ${
                          isSelected ? 'text-paper/80' : 'text-graphite'
                        }`}
                      >
                        {card.count}
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="text-sm font-semibold">{card.label}</div>
                      <div
                        className={`mt-0.5 truncate text-xs ${
                          isSelected ? 'text-paper/75' : 'text-graphite'
                        }`}
                      >
                        {isSelected ? 'Viewing below' : card.preview}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Section Workspace */}
          {(activeTab === 'education' ||
            activeTab === 'experience' ||
            activeTab === 'projects') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-graphite">
                  {activeTab === 'education' &&
                    'Your schools, degrees, and academic background.'}
                  {activeTab === 'experience' &&
                    'Internships and jobs where you worked with a team.'}
                  {activeTab === 'projects' &&
                    'Personal builds and projects that show what you can make.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setNewProofType(activeTab === 'projects' ? 'project' : activeTab);
                    setShowAddProof((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ink/25 bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink hover:bg-cardstock/50"
                >
                  <Plus className="h-3.5 w-3.5 text-vermilion" />
                  Add{' '}
                  {activeTab === 'education'
                    ? 'education'
                    : activeTab === 'experience'
                      ? 'experience'
                      : 'project'}
                </button>
              </div>

              {showAddProof && (
                <form
                  onSubmit={handleAddProof}
                  className="space-y-3.5 rounded-2xl border border-ink/20 bg-white p-5 sm:p-6"
                >
                  <h3 className="font-serif text-xl text-ink">
                    Add{' '}
                    {newProofType === 'education'
                      ? 'education'
                      : newProofType === 'experience'
                        ? 'work experience'
                        : 'a project'}
                  </h3>
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <input
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder={
                        newProofType === 'education'
                          ? 'Degree (e.g. B.Tech in Computer Science)'
                          : 'Role or project name'
                      }
                      className="rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                    />
                    <input
                      value={newOrg}
                      onChange={(e) => setNewOrg(e.target.value)}
                      placeholder={
                        newProofType === 'education'
                          ? 'School or University'
                          : 'Company or context (optional)'
                      }
                      className="rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                    />
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder={
                      newProofType === 'education'
                        ? 'Graduation year, major, or key focus'
                        : 'Briefly explain what you built or worked on'
                    }
                    className="w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                  />
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <input
                      value={newTags}
                      onChange={(e) => setNewTags(e.target.value)}
                      placeholder="Skills used (e.g. Python, React)"
                      className="rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                    />
                    <input
                      value={newImpact}
                      onChange={(e) => setNewImpact(e.target.value)}
                      placeholder="Key result or grade (optional)"
                      className="rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="submit"
                      className="rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-paper hover:bg-vermilion"
                    >
                      Save entry
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddProof(false)}
                      className="rounded-lg border border-rule px-4 py-2 text-xs font-medium text-graphite hover:text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {activeTab === 'education' &&
                (educationProofs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-rule bg-paper p-6 text-sm text-graphite">
                    No education details were spotted automatically. You can{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setNewProofType('education');
                        setShowAddProof(true);
                      }}
                      className="font-semibold text-vermilion underline underline-offset-4"
                    >
                      add your degree or college
                    </button>{' '}
                    manually if you&apos;d like.
                  </div>
                ) : (
                  <div className="space-y-3.5">{educationProofs.map(renderMinimalProofCard)}</div>
                ))}

              {activeTab === 'experience' &&
                (experienceProofs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-rule bg-paper p-6 text-sm text-graphite">
                    No work or internship roles found yet. You can add one above or check{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('projects')}
                      className="font-semibold text-vermilion underline underline-offset-4"
                    >
                      Projects
                    </button>
                    .
                  </div>
                ) : (
                  <div className="space-y-3.5">{experienceProofs.map(renderMinimalProofCard)}</div>
                ))}

              {activeTab === 'projects' &&
                (projectProofs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-rule bg-paper p-6 text-sm text-graphite">
                    No projects extracted yet. Adding even one build helps founders see what you can
                    create.
                  </div>
                ) : (
                  <div className="space-y-3.5">{projectProofs.map(renderMinimalProofCard)}</div>
                ))}
            </div>
          )}

          {/* Minimal Interactive Skills Editor */}
          {activeTab === 'skills' && (
            <div className="space-y-5 rounded-2xl border border-rule bg-white p-6">
              <div>
                <h3 className="font-serif text-2xl text-ink">Skills found in your resume</h3>
                <p className="mt-1 text-sm text-graphite">
                  Click any × to remove a skill, or add new ones below.
                </p>
              </div>

              {skillsList.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {skillsList.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rule bg-paper px-3 py-1.5 text-xs font-medium text-ink"
                    >
                      <span>{skill}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${skill}`}
                        onClick={() => void handleRemoveSkillChip(skill)}
                        className="rounded p-0.5 text-graphite/70 transition-colors hover:bg-vermilion/10 hover:text-vermilion"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-graphite">
                  No skills extracted yet. Add a few below so we can match relevant teams.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5 border-t border-rule pt-4">
                <input
                  type="text"
                  value={newSkillInput}
                  onChange={(e) => setNewSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddSkillChip();
                    }
                  }}
                  placeholder="Add a skill (e.g. Python, Figma, SQL)"
                  className="min-w-[220px] flex-1 rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm text-ink"
                />
                <button
                  type="button"
                  disabled={!newSkillInput.trim() || savingPrefs}
                  onClick={() => void handleAddSkillChip()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-paper hover:bg-vermilion disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add skill
                </button>
              </div>
            </div>
          )}

          {/* Clean Goals & Preferences Form */}
          {activeTab === 'interests' && (
            <div className="space-y-5 rounded-2xl border border-rule bg-white p-6">
              <div>
                <h3 className="font-serif text-2xl text-ink">What kind of teams interest you?</h3>
                <p className="mt-1 text-sm text-graphite">
                  A couple of preferences help us rank the best founders for you.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-graphite">Your name</label>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-graphite">City</label>
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-graphite">
                    Preferred locations
                  </label>
                  <input
                    value={preferredLocations}
                    onChange={(e) => setPreferredLocations(e.target.value)}
                    placeholder="Bengaluru, Remote"
                    className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-graphite">
                    Industries you care about
                  </label>
                  <input
                    value={targetIndustries}
                    onChange={(e) => setTargetIndustries(e.target.value)}
                    placeholder="AI, Fintech, Developer Tools"
                    className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-graphite">
                  Topics you want to work on
                </label>
                <input
                  value={technicalInterests}
                  onChange={(e) => setTechnicalInterests(e.target.value)}
                  placeholder="llm inference, backend systems, ui design"
                  className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                />
                {activeCandidate.extracted_domain_interests.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-graphite">
                    <span>Suggested:</span>
                    {activeCandidate.extracted_domain_interests.map((hint) => (
                      <button
                        key={hint}
                        type="button"
                        onClick={() => addRecommendedInterest(hint)}
                        className="rounded-md border border-rule bg-paper px-2.5 py-0.5 text-xs text-ink hover:border-vermilion hover:text-vermilion"
                      >
                        + {hint}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-graphite">
                  Your goal in one line
                </label>
                <textarea
                  rows={2}
                  value={statedGoals}
                  onChange={(e) => setStatedGoals(e.target.value)}
                  placeholder="Join a small engineering team building developer tools."
                  className="mt-1 w-full rounded-xl border border-rule bg-paper px-3.5 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={() => void handleSavePreferences(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ink/25 bg-white px-4 py-2 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingPrefs ? 'Saving…' : 'Save preferences'}
                </button>
                <button
                  type="button"
                  disabled={savingPrefs || savingProfile}
                  onClick={() => void handleSavePreferences(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-vermilion px-4 py-2 text-xs font-semibold text-paper hover:bg-obsidian disabled:opacity-50"
                >
                  <span>Find matching founders</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Quiet Collapsed Advanced Section */}
          <details className="rounded-xl border border-rule bg-cardstock/35 px-4 py-3">
            <summary className="cursor-pointer text-xs font-medium text-graphite hover:text-ink">
              Account &amp; privacy options (resume text, test email, remove profile)
            </summary>

            <div className="mt-4 grid gap-5 border-t border-rule pt-4 md:grid-cols-2">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <MailCheck className="h-4 w-4 text-vermilion" />
                  Test email setup ({activeCandidate.test_email_verified ? 'Verified' : 'Optional'})
                </div>
                <input
                  type="email"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="your-email@domain.com"
                  className="w-full rounded-lg border border-rule bg-white px-3 py-1.5 text-xs"
                />
                {!syntheticDemoOnly && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRequestOtp()}
                      className="rounded-lg border border-ink/25 bg-white px-3 py-1 text-xs font-medium text-ink hover:border-ink"
                    >
                      Send code
                    </button>
                    <input
                      type="text"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="Code"
                      className="w-24 rounded-lg border border-rule bg-white px-2.5 py-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={!otpCode.trim()}
                      onClick={() => void handleConfirmOtp()}
                      className="rounded-lg bg-evidence px-3 py-1 text-xs font-semibold text-paper disabled:opacity-40"
                    >
                      Verify
                    </button>
                  </div>
                )}
                {otpNotice && (
                  <div className="rounded-lg border border-rule bg-white p-2.5 text-xs text-ink">
                    {otpNotice}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setShowRawCv((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:text-vermilion"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {showRawCv ? 'Hide raw resume text' : 'View raw extracted resume text'}
                </button>
                {showRawCv && (
                  <pre className="max-h-40 overflow-auto rounded-lg border border-rule bg-white p-2.5 font-mono text-[11px] whitespace-pre-wrap text-ink">
                    {activeCandidate.raw_cv_text || 'No raw resume text stored.'}
                  </pre>
                )}

                {!syntheticDemoOnly && (
                  <div className="border-t border-rule pt-3">
                    <button
                      type="button"
                      onClick={() => void handleDeleteCandidate()}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-vermilion hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove this profile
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
