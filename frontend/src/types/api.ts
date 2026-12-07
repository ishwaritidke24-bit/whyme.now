export type ProofKind = 'experience' | 'project' | 'oss' | 'education' | 'skill';
export type CandidateEvidenceStatus =
  | 'candidate_provided'
  | 'candidate_confirmed'
  | 'externally_corroborated';

export type ResearchStatus =
  | 'discoverable'
  | 'incomplete_evidence'
  | 'signal_stale_warning'
  | 'thesis_supported';

export type EmailReadinessStatus =
  | 'draft_only'
  | 'review_required'
  | 'ready_for_candidate_test_send';

export type EvidenceTable =
  | 'public_signals'
  | 'startups'
  | 'founders'
  | 'candidate_profiles'
  | 'candidate_proofs';

export interface CandidateProof {
  id: number;
  candidate_id: number;
  proof_type: ProofKind;
  title: string;
  organization: string | null;
  description: string;
  tech_tags: string[];
  domain_tags: string[];
  impact_note: string | null;
  source_location: string;
  external_url: string | null;
  evidence_status: CandidateEvidenceStatus;
  is_uncertain: boolean;
  confidence_note: string | null;
  created_at: string;
}

export interface CandidateProfileSummary {
  id: number;
  full_name: string;
  headline: string;
  location: string;
  cv_filename: string | null;
  extraction_status: string;
  profile_confirmed: boolean;
  is_synthetic_fixture: boolean;
  updated_at: string;
}

export interface CandidateProfile {
  id: number;
  full_name: string;
  headline: string;
  location: string;
  contact_email: string | null;
  contact_phone: string | null;
  github_url: string | null;
  portfolio_url: string | null;
  test_email: string | null;
  test_email_verified: boolean;
  test_email_verified_at: string | null;
  cv_filename: string | null;
  raw_cv_text: string;
  extracted_skills: string[];
  extracted_domain_interests: string[];
  target_industries: string[];
  preferred_locations: string[];
  technical_interests: string[];
  stated_goals: string[];
  stated_interests: string[];
  target_stages: string[];
  extraction_status: string;
  extraction_warnings: string[];
  profile_confirmed: boolean;
  is_synthetic_fixture: boolean;
  created_at: string;
  updated_at: string;
  proofs: CandidateProof[];
}

export interface CVUploadResponse {
  profile: CandidateProfile;
  page_count: number;
  extracted_proof_count: number;
  message: string;
}

export interface CandidateDeleteResponse {
  deleted_candidate_ids: number[];
  deleted_cv_files: number;
  message: string;
}

export interface TestEmailVerificationRequestResponse {
  candidate_id: number;
  test_email: string;
  test_email_verified: boolean;
  accepted_by_smtp: boolean;
  status: string;
  message: string;
}

export interface TestEmailConfirmResponse {
  candidate_id: number;
  test_email: string;
  test_email_verified: boolean;
  test_email_verified_at: string | null;
  message: string;
}

export interface SignalSummary {
  id: number;
  startup_id: number;
  founder_id: number | null;
  signal_type: string;
  title: string;
  summary: string;
  signal_tags: string[];
  source_url: string;
  source_published_at: string | null;
  captured_at: string;
  confidence: 'high' | 'medium' | 'low';
  review_status: string;
  is_hiring_signal: boolean;
}

export interface FounderSummary {
  id: number;
  startup_id: number;
  slug: string;
  full_name: string;
  role: string;
  bio_summary: string;
  background_tags: string[];
  source_url: string;
  captured_at: string;
  evidence_status: string;
  review_status: string;
  email: string | null;
  email_publicly_listed: boolean;
  email_source_url: string | null;
  email_discovery_status?: string;
  email_discovery_provider?: string | null;
  email_discovered_at?: string | null;
  email_discovery_notes?: string | null;
  email_deliverability_checked: string;
  email_verification_status?: string;
  email_verification_score?: number | null;
  email_verification_reason?: string | null;
  email_verified_at?: string | null;
  founder_ownership_confirmed: boolean;
  linkedin_url: string | null;
  x_url: string | null;
  github_url: string | null;
}

export type HiringStatus =
  | 'open_verified'
  | 'general_application_invited'
  | 'no_verified_opening'
  | 'unverified_external_listing'
  | 'closed_or_removed';

export interface HiringRoleRecord {
  title: string;
  location: string;
  source_url: string;
  captured_at: string;
  job_title?: string;
  job_url?: string;
  application_url?: string;
  job_location?: string;
  work_arrangement?: string;
  employment_type?: string;
  experience_requirements?: string;
  required_skills?: string[];
  hiring_status?: HiringStatus;
  hiring_source_url?: string;
  hiring_checked_at?: string;
  candidate_fit_note?: string;
}

export interface StartupSummary {
  id: number;
  slug: string;
  name: string;
  one_liner: string;
  sector: string;
  stage: string;
  city: string;
  website_url: string;
  careers_url: string | null;
  tech_stack_tags: string[];
  problem_tags: string[];
  is_explicitly_hiring: boolean;
  hiring_status?: HiringStatus;
  hiring_source_url: string | null;
  hiring_captured_at: string | null;
  listed_hiring_roles: string[];
  hiring_role_records: HiringRoleRecord[];
  source_urls: string[];
  evidence_status: string;
  review_status: string;
  captured_at: string;
  is_synthetic_fixture: boolean;
  discovery_source?: string;
}

export interface StartupDetail extends StartupSummary {
  founders: FounderSummary[];
  signals: SignalSummary[];
}

export interface FounderDetail extends FounderSummary {
  startup: StartupSummary;
  signals: SignalSummary[];
}

export interface RankedFounderMatch {
  thesis_id: number;
  candidate_id: number;
  founder: FounderSummary;
  startup: StartupSummary;
  primary_signal: SignalSummary | null;
  why_them_score: number;
  why_me_score: number;
  why_now_score: number;
  contribution_potential: number;
  signal_freshness: number;
  overall_rank_score: number;
  research_status: ResearchStatus;
  evidence_warnings: string[];
  why_them_summary: string;
  why_me_summary: string;
  why_now_summary: string;
  founder_email_available?: boolean;
  startup_email_available?: boolean;
  email_actionability_label?: string;
  reference_date: string;
}

export interface ContactThesis {
  id: number;
  candidate_id: number;
  startup_id: number;
  founder_id: number;
  primary_signal_id: number | null;
  startup: StartupSummary;
  founder: FounderSummary;
  primary_signal: SignalSummary | null;
  why_them_summary: string;
  why_them_evidence: Record<string, unknown>;
  why_me_summary: string;
  why_me_proof_ids: number[];
  why_now_summary: string;
  why_now_signal_ids: number[];
  why_them_score: number;
  why_me_score: number;
  why_now_score: number;
  contribution_potential: number;
  signal_freshness: number;
  overall_rank_score: number;
  score_breakdown: Record<string, unknown>;
  evidence_warnings: string[];
  research_status: ResearchStatus;
  reference_date: string;
  generated_at: string;
}

export interface ScoreBreakdown {
  thesis_id: number;
  candidate_id: number;
  founder_id: number;
  startup_id: number;
  reference_date: string;
  why_them_score: number;
  why_me_score: number;
  why_now_score: number;
  contribution_potential: number;
  signal_freshness: number;
  overall_rank_score: number;
  research_status: ResearchStatus;
  evidence_warnings: string[];
  score_breakdown: Record<string, unknown>;
}

export interface ClaimBinding {
  claim_id: string;
  sentence_index: number;
  text_span: string;
  evidence_table: EvidenceTable;
  evidence_id: number;
  evidence_classification: string;
  attribution_status: string;
  bound_snapshot: Record<string, unknown>;
}

export interface FlaggedClaim {
  sentence_index: number;
  text_span: string;
  reason_code: string;
  message: string;
}

export interface OutreachLetter {
  id: number;
  thesis_id: number;
  recommended_channel: string;
  sender_email?: string | null;
  recipient_email?: string | null;
  subject: string;
  body: string;
  claim_bindings: ClaimBinding[];
  flagged_claims: FlaggedClaim[];
  human_reviewed: boolean;
  human_reviewed_at: string | null;
  email_readiness_status: EmailReadinessStatus;
  updated_at: string;
}

export interface FounderEmailDiscoveryResponse {
  founder_id: number;
  email: string | null;
  email_publicly_listed: boolean;
  email_source_url: string | null;
  email_discovery_status: string;
  email_discovery_provider: string | null;
  email_discovery_notes: string | null;
  checked_urls: string[];
  discovered_at: string;
}

export interface FounderEmailVerificationResponse {
  founder_id: number;
  email: string | null;
  email_source_url: string | null;
  email_verification_status: string;
  email_verification_score: number | null;
  email_verification_reason: string | null;
  email_deliverability_checked: string;
  checked_at: string;
}

export interface AuditReport {
  letter_id: number;
  traceability_note: string;
  all_claims_bound: boolean;
  human_reviewed: boolean;
  email_readiness_status: EmailReadinessStatus;
  readiness_blockers: string[];
  claim_bindings: ClaimBinding[];
  flagged_claims: FlaggedClaim[];
}

export interface EmailReadiness {
  letter_id: number;
  thesis_id: number;
  research_status: ResearchStatus;
  email_readiness_status: EmailReadinessStatus;
  all_claims_bound: boolean;
  flagged_claim_count: number;
  human_reviewed: boolean;
  candidate_test_email: string | null;
  candidate_test_email_verified: boolean;
  founder_email_status: string;
  readiness_blockers: string[];
  note: string;
}

export interface CandidateTestSendResponse {
  letter_id: number;
  destination_email: string;
  transport_mode: string;
  accepted_by_smtp: boolean;
  status: string;
  message: string;
  event_id: number;
}

export interface LetterExportResponse {
  letter_id: number;
  mode: string;
  recommended_channel: string;
  email_readiness_status: EmailReadinessStatus;
  readiness_warnings: string[];
  subject: string;
  body: string;
  citations_text: string;
  event_id: number;
}

export interface RelationshipEvent {
  id: number;
  thesis_id: number;
  letter_id: number | null;
  event_type: string;
  notes: string;
  follow_up_date: string | null;
  metadata_json: Record<string, unknown>;
  is_synthetic_fixture: boolean;
  occurred_at: string;
}

export interface DiscoveredFounderPreview {
  full_name: string;
  role: string;
  bio_summary: string;
  background_tags: string[];
  source_url: string;
  email: string | null;
  email_source_url: string | null;
  linkedin_url: string | null;
  x_url: string | null;
  github_url: string | null;
}

export interface DiscoveredSignalPreview {
  signal_type: string;
  title: string;
  summary: string;
  signal_tags: string[];
  source_url: string;
  source_published_at: string | null;
  is_hiring_signal: boolean;
}

export interface DiscoveredHiringRolePreview {
  title: string;
  location: string;
  source_url: string;
  required_skills: string[];
}

export interface DiscoveredStartupPreview {
  slug: string;
  name: string;
  website_url: string;
  one_liner: string;
  evidence_summary?: string;
  relevance_reason?: string;
  catalogue_sources?: DiscoveryCatalogueSource[];
  sector: string;
  stage: string;
  city: string;
  careers_url: string | null;
  tech_stack_tags: string[];
  problem_tags: string[];
  is_explicitly_hiring: boolean;
  hiring_source_url: string | null;
  hiring_roles: DiscoveredHiringRolePreview[];
  founders: DiscoveredFounderPreview[];
  signals: DiscoveredSignalPreview[];
  source_urls: string[];
  why_them_score: number;
  why_me_score: number;
  why_now_score: number;
  contribution_potential: number;
  signal_freshness: number;
  overall_rank_score: number;
  research_status: ResearchStatus;
  why_them_summary: string;
  why_me_summary: string;
  why_now_summary: string;
  evidence_warnings: string[];
  email_available: boolean;
  email_actionability_label: string;
  already_in_db: boolean;
  saved_startup_id: number | null;
  discovered_at: string | null;
}

export interface DiscoveryCatalogueSource {
  name: string;
  url: string;
}

export interface NeedsVerificationStartup {
  name: string;
  source_title: string;
  source_url: string;
  source_snippet: string;
  description?: string;
  industry?: string;
  location?: string;
  website_url?: string;
  relevance_score?: number;
  relevance_reason?: string;
  catalogue_sources?: DiscoveryCatalogueSource[];
  verification_status: string;
  verification_reason: string;
  verification_urls: string[];
}

export interface CandidateDiscoveryResponse {
  candidate_id: number;
  run_id: number | null;
  status: string;
  cached: boolean;
  stale_for_profile: boolean;
  keys_configured: boolean;
  gemini_configured?: boolean;
  queries: string[];
  discovered_startups: DiscoveredStartupPreview[];
  needs_verification: NeedsVerificationStartup[];
  provider_meta: Record<string, unknown>;
  created_at: string | null;
}

export interface SaveDiscoveredStartupResponse {
  saved_startup_id: number;
  already_existed: boolean;
  name: string;
  slug: string;
}
