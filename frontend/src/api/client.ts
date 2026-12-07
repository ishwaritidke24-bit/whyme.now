import type {
  AuditReport,
  CVUploadResponse,
  CandidateDeleteResponse,
  CandidateDiscoveryResponse,
  CandidateProfile,
  CandidateProfileSummary,
  CandidateProof,
  CandidateTestSendResponse,
  ContactThesis,
  EmailReadiness,
  EvidenceTable,
  FounderDetail,
  FounderEmailDiscoveryResponse,
  FounderEmailVerificationResponse,
  LetterExportResponse,
  OutreachLetter,
  ProofKind,
  RankedFounderMatch,
  RelationshipEvent,
  SaveDiscoveredStartupResponse,
  ScoreBreakdown,
  StartupDetail,
  TestEmailConfirmResponse,
  TestEmailVerificationRequestResponse,
} from '../types/api';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = isFormData
    ? {}
    : { 'Content-Type': 'application/json' };

  const res = await fetch(`${API_BASE}${path}`, {
    cache: 'no-store',
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const payload = await res.json();
      if (typeof payload?.detail === 'string') {
        detail = payload.detail;
      } else if (Array.isArray(payload?.detail)) {
        detail = payload.detail.map((e: { msg?: string }) => e.msg ?? JSON.stringify(e)).join('; ');
      }
    } catch {
      // Ignore JSON parse errors on non-JSON failure responses
    }
    throw new ApiError(res.status, detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => request<{ status: string; app: string }>('/api/health'),

  // Identity Lab
  listCandidates: () => request<CandidateProfileSummary[]>('/api/candidates'),
  getCandidate: (id: number) => request<CandidateProfile>(`/api/candidates/${id}`),
  loadSyntheticFixtures: () =>
    request<CandidateProfile[]>('/api/candidates/fixtures/load', { method: 'POST' }),

  uploadCv: (file: File, candidateId?: number | null) => {
    const form = new FormData();
    form.append('file', file);
    if (candidateId != null) {
      form.append('candidate_id', String(candidateId));
    }
    return request<CVUploadResponse>('/api/candidates/upload-cv', {
      method: 'POST',
      body: form,
    });
  },

  updatePreferences: (
    candidateId: number,
    payload: Partial<{
      full_name: string;
      headline: string;
      location: string;
      contact_email: string | null;
      contact_phone: string | null;
      github_url: string | null;
      portfolio_url: string | null;
      test_email: string | null;
      extracted_skills: string[];
      target_industries: string[];
      target_stages: string[];
      preferred_locations: string[];
      technical_interests: string[];
      stated_goals: string[];
      stated_interests: string[];
    }>,
  ) =>
    request<CandidateProfile>(`/api/candidates/${candidateId}/preferences`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  saveCandidateProfile: (candidateId: number) =>
    request<CandidateProfile>(`/api/candidates/${candidateId}/save`, { method: 'POST' }),

  requestTestEmailVerification: (candidateId: number) =>
    request<TestEmailVerificationRequestResponse>(
      `/api/candidates/${candidateId}/test-email/request-verification`,
      { method: 'POST' },
    ),

  confirmTestEmailVerification: (candidateId: number, verificationCode: string) =>
    request<TestEmailConfirmResponse>(
      `/api/candidates/${candidateId}/test-email/confirm`,
      {
        method: 'POST',
        body: JSON.stringify({ verification_code: verificationCode }),
      },
    ),

  addProof: (
    candidateId: number,
    payload: {
      proof_type: ProofKind;
      title: string;
      organization?: string | null;
      description: string;
      tech_tags: string[];
      domain_tags: string[];
      impact_note?: string | null;
      source_location?: string;
      external_url?: string | null;
    },
  ) =>
    request<CandidateProof>(`/api/candidates/${candidateId}/proofs`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  editProof: (
    candidateId: number,
    proofId: number,
    payload: Partial<{
      proof_type: ProofKind;
      title: string;
      organization: string | null;
      description: string;
      tech_tags: string[];
      domain_tags: string[];
      impact_note: string | null;
      is_uncertain: boolean;
    }>,
  ) =>
    request<CandidateProof>(`/api/candidates/${candidateId}/proofs/${proofId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  confirmProof: (candidateId: number, proofId: number, confirmed = true) =>
    request<CandidateProof>(`/api/candidates/${candidateId}/proofs/${proofId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ confirmed }),
    }),

  attachExternalUrl: (candidateId: number, proofId: number, externalUrl: string) =>
    request<CandidateProof>(`/api/candidates/${candidateId}/proofs/${proofId}/external-url`, {
      method: 'POST',
      body: JSON.stringify({ external_url: externalUrl }),
    }),

  corroborateProof: (candidateId: number, proofId: number, inspectionNote: string) =>
    request<CandidateProof>(`/api/candidates/${candidateId}/proofs/${proofId}/corroborate`, {
      method: 'POST',
      body: JSON.stringify({ inspected: true, inspection_note: inspectionNote }),
    }),

  deleteProof: (candidateId: number, proofId: number) =>
    request<void>(`/api/candidates/${candidateId}/proofs/${proofId}`, { method: 'DELETE' }),

  deleteCandidate: (candidateId: number) =>
    request<CandidateDeleteResponse>(`/api/candidates/${candidateId}`, { method: 'DELETE' }),

  resetCandidates: (includeSynthetic = false) =>
    request<CandidateDeleteResponse>(
      `/api/candidates/reset?include_synthetic=${includeSynthetic ? 'true' : 'false'}`,
      { method: 'POST' },
    ),

  // Startups, Founders & Three-Why Matching
  listStartups: () => request<StartupDetail[]>('/api/startups'),
  getStartup: (startupId: number) => request<StartupDetail>(`/api/startups/${startupId}`),
  getFounder: (founderId: number) => request<FounderDetail>(`/api/founders/${founderId}`),
  discoverFounderEmail: (founderId: number) =>
    request<FounderEmailDiscoveryResponse>(`/api/founders/${founderId}/discover-email`, {
      method: 'POST',
    }),
  verifyFounderEmail: (founderId: number, force = false) =>
    request<FounderEmailVerificationResponse>(
      `/api/founders/${founderId}/verify-email${force ? '?force=true' : ''}`,
      { method: 'POST' },
    ),

  calculateMatches: (candidateId: number, referenceDate?: string) =>
    request<RankedFounderMatch[]>(`/api/candidates/${candidateId}/matches/calculate`, {
      method: 'POST',
      body: JSON.stringify(referenceDate ? { reference_date: referenceDate } : {}),
    }),

  listRankedFounders: (
    candidateId: number,
    filters?: {
      sector?: string;
      stage?: string;
      city?: string;
      research_status?: string;
      is_explicitly_hiring?: boolean;
      has_public_email?: boolean;
      min_rank_score?: number;
      search?: string;
    },
  ) => {
    const params = new URLSearchParams();
    if (filters?.sector) params.set('sector', filters.sector);
    if (filters?.stage) params.set('stage', filters.stage);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.research_status) params.set('research_status', filters.research_status);
    if (filters?.is_explicitly_hiring !== undefined)
      params.set('is_explicitly_hiring', String(filters.is_explicitly_hiring));
    if (filters?.has_public_email !== undefined)
      params.set('has_public_email', String(filters.has_public_email));
    if (filters?.min_rank_score !== undefined)
      params.set('min_rank_score', String(filters.min_rank_score));
    if (filters?.search) params.set('search', filters.search);
    const qs = params.toString();
    return request<RankedFounderMatch[]>(
      `/api/candidates/${candidateId}/founders${qs ? `?${qs}` : ''}`,
    );
  },

  getThesis: (thesisId: number) => request<ContactThesis>(`/api/theses/${thesisId}`),
  getScoreBreakdown: (thesisId: number) =>
    request<ScoreBreakdown>(`/api/theses/${thesisId}/score-breakdown`),
  regenerateThesis: (thesisId: number, referenceDate?: string) =>
    request<ContactThesis>(`/api/theses/${thesisId}/regenerate`, {
      method: 'POST',
      body: JSON.stringify(referenceDate ? { reference_date: referenceDate } : {}),
    }),

  // Live Startup Discovery (Gemini + Tavily)
  getCandidateDiscovery: (candidateId: number) =>
    request<CandidateDiscoveryResponse>(`/api/candidates/${candidateId}/discover-startups`),
  discoverStartupsLive: (
    candidateId: number,
    options?: { forceRefresh?: boolean; maxQueries?: number },
  ) =>
    request<CandidateDiscoveryResponse>(`/api/candidates/${candidateId}/discover-startups`, {
      method: 'POST',
      body: JSON.stringify({
        force_refresh: options?.forceRefresh ?? false,
        max_queries: options?.maxQueries,
      }),
    }),
  saveDiscoveredStartup: (
    candidateId: number,
    payload: { startupSlug: string; runId?: number | null },
  ) =>
    request<SaveDiscoveredStartupResponse>(
      `/api/candidates/${candidateId}/discover-startups/save`,
      {
        method: 'POST',
        body: JSON.stringify({
          startup_slug: payload.startupSlug,
          run_id: payload.runId ?? null,
        }),
      },
    ),

  // Letter Room
  listCandidateLetters: (candidateId: number) =>
    request<OutreachLetter[]>(`/api/candidates/${candidateId}/letters`),
  generateBatchLetters: (candidateId: number, thesisIds: number[]) =>
    request<OutreachLetter[]>(`/api/candidates/${candidateId}/letters/batch`, {
      method: 'POST',
      body: JSON.stringify({ thesis_ids: thesisIds }),
    }),
  generateLetter: (thesisId: number) =>
    request<OutreachLetter>(`/api/theses/${thesisId}/letters`, { method: 'POST' }),
  getLetter: (letterId: number) => request<OutreachLetter>(`/api/letters/${letterId}`),
  deleteLetter: (letterId: number) =>
    request<void>(`/api/letters/${letterId}`, { method: 'DELETE' }),
  editLetter: (
    letterId: number,
    payload: Partial<{
      sender_email: string;
      recipient_email: string;
      subject: string;
      body: string;
      recommended_channel: string;
    }>,
  ) =>
    request<OutreachLetter>(`/api/letters/${letterId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  auditLetter: (letterId: number) =>
    request<AuditReport>(`/api/letters/${letterId}/audit`, { method: 'POST' }),
  bindClaim: (
    letterId: number,
    payload: { sentence_index: number; evidence_table: EvidenceTable; evidence_id: number },
  ) =>
    request<AuditReport>(`/api/letters/${letterId}/bind-claim`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reviewLetter: (letterId: number, humanReviewed: boolean) =>
    request<OutreachLetter>(`/api/letters/${letterId}/review`, {
      method: 'POST',
      body: JSON.stringify({ human_reviewed: humanReviewed }),
    }),
  getReadiness: (letterId: number) =>
    request<EmailReadiness>(`/api/letters/${letterId}/readiness`),
  testSendLetter: (letterId: number, destinationEmail: string) =>
    request<CandidateTestSendResponse>(`/api/letters/${letterId}/test-send`, {
      method: 'POST',
      body: JSON.stringify({ destination_email: destinationEmail }),
    }),
  exportLetter: (letterId: number, mode: 'copy' | 'export_text' = 'copy') =>
    request<LetterExportResponse>(`/api/letters/${letterId}/export`, {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  // Relationship Log
  listRelationshipLog: (candidateId: number) =>
    request<RelationshipEvent[]>(`/api/candidates/${candidateId}/log`),
  addRelationshipEvent: (
    thesisId: number,
    payload: {
      event_type:
        | 'email_sent'
        | 'replied'
        | 'follow_up_scheduled'
        | 'coffee_chat_scheduled'
        | 'coffee_chat_completed'
        | 'notes_updated';
      notes: string;
      follow_up_date?: string | null;
      is_synthetic_fixture?: boolean;
    },
  ) =>
    request<RelationshipEvent>(`/api/theses/${thesisId}/events`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
