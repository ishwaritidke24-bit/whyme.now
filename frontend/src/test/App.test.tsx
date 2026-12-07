import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { WorkspaceProvider } from '../hooks/useWorkspace';
import { aggregateStartupPoints } from '../features/signal-field/SignalFieldPlot';
import type {
  CandidateProfile,
  ContactThesis,
  FounderDetail,
  OutreachLetter,
  RankedFounderMatch,
  RelationshipEvent,
  StartupDetail,
} from '../types/api';

const MOCK_STARTUP_SARVAM: StartupDetail = {
  id: 1,
  slug: 'sarvam-ai',
  name: 'Sarvam AI',
  one_liner: 'Sovereign AI platform building Indic models and voice infra.',
  sector: 'AI Infrastructure & Speech',
  stage: 'Series B',
  city: 'Bengaluru',
  website_url: 'https://www.sarvam.ai',
  careers_url: 'https://www.sarvam.ai/careers',
  tech_stack_tags: ['python', 'pytorch', 'inference', 'llm', 'api'],
  problem_tags: ['indic-llm', 'voice-ai', 'inference-latency'],
  is_explicitly_hiring: true,
  hiring_source_url: 'https://jobs.ashbyhq.com/sarvam/f46a00ea-a25b-478d-92b9-7a2deb129f5b',
  hiring_captured_at: '2026-12-06',
  listed_hiring_roles: ['Backend Engineer - API Team (Bengaluru)'],
  hiring_role_records: [
    {
      title: 'Backend Engineer - API Team',
      location: 'Bengaluru',
      source_url: 'https://jobs.ashbyhq.com/sarvam/f46a00ea-a25b-478d-92b9-7a2deb129f5b',
      captured_at: '2026-12-06',
    },
  ],
  source_urls: ['https://www.sarvam.ai', 'https://www.sarvam.ai/about-us'],
  evidence_status: 'source_reviewed',
  review_status: 'source_reviewed',
  captured_at: '2026-12-06',
  is_synthetic_fixture: false,
  founders: [
    {
      id: 1,
      startup_id: 1,
      slug: 'vivek-raghavan',
      full_name: 'Dr. Vivek Raghavan',
      role: 'Co-Founder',
      bio_summary: 'Co-founder of Sarvam AI; digital public infrastructure architect.',
      background_tags: ['ai4bharat', 'indic-ai'],
      source_url: 'https://www.sarvam.ai/about-us',
      captured_at: '2026-12-06',
      evidence_status: 'source_reviewed',
      review_status: 'source_reviewed',
      email: null,
      email_publicly_listed: false,
      email_source_url: null,
      email_deliverability_checked: 'none',
      founder_ownership_confirmed: false,
      linkedin_url: null,
      x_url: null,
      github_url: null,
    },
  ],
  signals: [
    {
      id: 1,
      startup_id: 1,
      founder_id: null,
      signal_type: 'product_launch',
      title: 'Launched Sarvam Token Factory Inference Stack',
      summary: 'OpenAI-compatible inference stack on India-hosted GPUs.',
      signal_tags: ['inference', 'llm', 'api'],
      source_url: 'https://www.sarvam.ai/blogs/sarvam-token-factory',
      source_published_at: '2026-11-07',
      captured_at: '2026-12-06',
      confidence: 'high',
      review_status: 'source_reviewed',
      is_hiring_signal: false,
    },
  ],
};

const MOCK_STARTUP_HOPP: StartupDetail = {
  ...MOCK_STARTUP_SARVAM,
  id: 2,
  slug: 'hoppscotch',
  name: 'Hoppscotch',
  one_liner: 'Open-source API development ecosystem.',
  sector: 'Developer Tools & APIs',
  stage: 'Seed',
  city: 'Kochi / Remote',
  website_url: 'https://hoppscotch.com',
  careers_url: null,
  tech_stack_tags: ['typescript', 'vue', 'graphql', 'rest', 'api'],
  problem_tags: ['api-testing', 'developer-experience'],
  is_explicitly_hiring: false,
  hiring_source_url: null,
  hiring_captured_at: null,
  listed_hiring_roles: [],
  hiring_role_records: [],
  founders: [
    {
      ...MOCK_STARTUP_SARVAM.founders[0],
      id: 2,
      startup_id: 2,
      slug: 'liyas-thomas',
      full_name: 'Liyas Thomas',
      role: 'Founder & CEO',
      bio_summary: 'Founder & CEO of Hoppscotch.',
      source_url: 'https://github.com/liyasthomas',
      github_url: 'https://github.com/liyasthomas',
    },
  ],
  signals: [],
};

const MOCK_CAND_A: CandidateProfile = {
  id: 1,
  full_name: '[Synthetic Fixture A] Aarav Kulkarni',
  headline: 'Backend & Applied ML Systems Engineer',
  location: 'Bengaluru',
  contact_email: 'aarav.fixture@example.invalid',
  contact_phone: null,
  github_url: 'https://github.com/synthetic-aarav-kulkarni',
  portfolio_url: null,
  test_email: 'candidate-test-a@example.invalid',
  test_email_verified: false,
  test_email_verified_at: null,
  cv_filename: null,
  raw_cv_text: '[SYNTHETIC TEST FIXTURE]',
  extracted_skills: ['python', 'fastapi', 'vllm', 'pytorch'],
  extracted_domain_interests: ['ai-infrastructure'],
  target_industries: ['AI Infrastructure & Speech'],
  preferred_locations: ['Bengaluru'],
  technical_interests: ['llm inference'],
  stated_goals: ['Build low-latency inference systems'],
  stated_interests: ['ai-infrastructure'],
  target_stages: ['Series B'],
  extraction_status: 'saved',
  extraction_warnings: [],
  profile_confirmed: true,
  is_synthetic_fixture: true,
  created_at: '2026-12-05T00:00:00Z',
  updated_at: '2026-12-05T00:00:00Z',
  proofs: [
    {
      id: 10,
      candidate_id: 1,
      proof_type: 'project',
      title: 'FastAPI Quantized LLM Inference Proxy',
      organization: null,
      description: 'Async FastAPI + vLLM gateway.',
      tech_tags: ['python', 'fastapi', 'vllm', 'pytorch'],
      domain_tags: ['ai-infrastructure'],
      impact_note: 'Reduced response latency from 420ms to 180ms in local test runs.',
      source_location: 'Synthetic Fixture A · p.1',
      external_url: 'https://github.com/synthetic-aarav-kulkarni/vllm-proxy',
      evidence_status: 'candidate_confirmed',
      is_uncertain: false,
      confidence_note: 'Synthetic fixture URL; not live-inspected.',
      created_at: '2026-12-05T00:00:00Z',
    },
  ],
};

const MOCK_CAND_B: CandidateProfile = {
  ...MOCK_CAND_A,
  id: 2,
  full_name: '[Synthetic Fixture B] Diya Nair',
  headline: 'Full-Stack & Product Frontend Engineer',
  technical_interests: ['api developer experience'],
  target_industries: ['Developer Tools & APIs'],
  target_stages: ['Seed'],
  proofs: [
    {
      ...MOCK_CAND_A.proofs[0],
      id: 20,
      candidate_id: 2,
      proof_type: 'oss',
      title: 'OpenAPI Schema Diff & Collection Runner',
      tech_tags: ['typescript', 'vue', 'graphql', 'api'],
      impact_note: null,
    },
  ],
};

const MOCK_MATCHES_A: RankedFounderMatch[] = [
  {
    thesis_id: 101,
    candidate_id: 1,
    founder: MOCK_STARTUP_SARVAM.founders[0],
    startup: MOCK_STARTUP_SARVAM,
    primary_signal: MOCK_STARTUP_SARVAM.signals[0],
    why_them_score: 94.0,
    why_me_score: 73.53,
    why_now_score: 64.97,
    contribution_potential: 80.69,
    signal_freshness: 64.97,
    overall_rank_score: 77.53,
    research_status: 'thesis_supported',
    evidence_warnings: ['NO_FOUNDER_EMAIL_ON_RECORD'],
    why_them_summary: 'Sarvam AI aligns with LLM inference focus.',
    why_me_summary: "Candidate proof 'FastAPI Quantized LLM Inference Proxy' aligns via python, vllm.",
    why_now_summary: 'Product Launch (2026-11-07, 28d ago): Launched Sarvam Token Factory Inference Stack.',
    reference_date: '2026-12-05',
  },
  {
    thesis_id: 102,
    candidate_id: 1,
    founder: MOCK_STARTUP_HOPP.founders[0],
    startup: MOCK_STARTUP_HOPP,
    primary_signal: null,
    why_them_score: 20.0,
    why_me_score: 12.0,
    why_now_score: 0.0,
    contribution_potential: 14.8,
    signal_freshness: 0.0,
    overall_rank_score: 3.4,
    research_status: 'incomplete_evidence',
    evidence_warnings: ['NO_DATED_WHY_NOW_SIGNAL', 'NO_FOUNDER_EMAIL_ON_RECORD'],
    why_them_summary: 'Limited overlap for Backend ML fixture.',
    why_me_summary: 'No matching concrete proofs.',
    why_now_summary: 'No dated Why Now signal available.',
    reference_date: '2026-12-05',
  },
];

const MOCK_MATCHES_B: RankedFounderMatch[] = [
  {
    ...MOCK_MATCHES_A[1],
    thesis_id: 202,
    candidate_id: 2,
    why_them_score: 100.0,
    why_me_score: 65.34,
    why_now_score: 0.0,
    contribution_potential: 77.47,
    overall_rank_score: 51.4,
    why_them_summary: 'Hoppscotch (Developer Tools & APIs, Seed) aligns with TypeScript and API developer experience.',
    why_me_summary: "Candidate proof 'OpenAPI Schema Diff & Collection Runner' (oss, candidate_confirmed) aligns via typescript, graphql.",
  },
  {
    ...MOCK_MATCHES_A[0],
    thesis_id: 201,
    candidate_id: 2,
    why_them_score: 35.0,
    why_me_score: 15.0,
    why_now_score: 64.97,
    contribution_potential: 22.0,
    overall_rank_score: 33.49,
    why_them_summary: 'Sarvam AI has lighter overlap with frontend developer tools.',
    why_me_summary: 'No matching concrete proofs for AI inference stack.',
  },
];

const MOCK_THESIS_101: ContactThesis = {
  id: 101,
  candidate_id: 1,
  startup_id: 1,
  founder_id: 1,
  primary_signal_id: 1,
  startup: MOCK_STARTUP_SARVAM,
  founder: MOCK_STARTUP_SARVAM.founders[0],
  primary_signal: MOCK_STARTUP_SARVAM.signals[0],
  why_them_summary: MOCK_MATCHES_A[0].why_them_summary,
  why_them_evidence: { matched_interests: ['llm', 'inference'] },
  why_me_summary: MOCK_MATCHES_A[0].why_me_summary,
  why_me_proof_ids: [10],
  why_now_summary: MOCK_MATCHES_A[0].why_now_summary,
  why_now_signal_ids: [1],
  why_them_score: 94.0,
  why_me_score: 73.53,
  why_now_score: 64.97,
  contribution_potential: 80.69,
  signal_freshness: 64.97,
  overall_rank_score: 77.53,
  score_breakdown: {
    why_me: {
      matched_proofs: [
        {
          proof_id: 10,
          title: 'FastAPI Quantized LLM Inference Proxy',
          evidence_status: 'candidate_confirmed',
          source_location: 'Synthetic Fixture A · p.1',
          proof_score: 73.53,
        },
      ],
    },
    why_now: {
      primary_signal: {
        age_days: 28,
        half_life_days: 45,
        confidence: 'high',
        source_url: 'https://www.sarvam.ai/blogs/sarvam-token-factory',
      },
    },
  },
  evidence_warnings: ['NO_FOUNDER_EMAIL_ON_RECORD'],
  research_status: 'thesis_supported',
  reference_date: '2026-12-05',
  generated_at: '2026-12-05T00:00:00Z',
};

const MOCK_LETTER_1: OutreachLetter = {
  id: 1,
  thesis_id: 101,
  recommended_channel: 'careers_portal',
  subject: 'Sarvam AI: note on Launched Sarvam Token Factory Inference Stack',
  body:
    "I read Sarvam AI's product launch update on 2026-11-07 (Launched Sarvam Token Factory Inference Stack).\n\n" +
    "I have been focusing on llm inference and AI Infrastructure & Speech, and Dr. Vivek Raghavan's work at Sarvam AI stood out to me.\n\n" +
    'In my project FastAPI Quantized LLM Inference Proxy (Python, FastAPI, vLLM, PyTorch), I reduced response latency from 420ms to 180ms in local test runs.\n\n' +
    'Since Sarvam AI publicly lists Backend Engineer - API Team (Bengaluru), would you be open to a brief 15-minute chat?',
  claim_bindings: [
    {
      claim_id: 'C1',
      sentence_index: 0,
      text_span: "I read Sarvam AI's product launch update on 2026-11-07 (Launched Sarvam Token Factory Inference Stack).",
      evidence_table: 'public_signals',
      evidence_id: 1,
      evidence_classification: 'source_reviewed',
      attribution_status: 'valid',
      bound_snapshot: { source_url: 'https://www.sarvam.ai/blogs/sarvam-token-factory' },
    },
  ],
  flagged_claims: [],
  human_reviewed: false,
  human_reviewed_at: null,
  email_readiness_status: 'draft_only',
  updated_at: '2026-12-05T00:00:00Z',
};

function installMockFetch(overrides?: {
  onPatchLetter?: (bodyText: string) => OutreachLetter;
  events?: RelationshipEvent[];
  failMatchCalcForCandidate?: number;
}) {
  const fetchCalls: Array<{ method: string; url: string }> = [];
  const eventsList: RelationshipEvent[] = overrides?.events ?? [
    {
      id: 1,
      thesis_id: 101,
      letter_id: 1,
      event_type: 'draft_saved',
      notes: 'Generated deterministic evidence-bound draft (draft_only).',
      follow_up_date: null,
      metadata_json: {},
      is_synthetic_fixture: true,
      occurred_at: '2026-12-05T10:00:00Z',
    },
  ];
  let currentLetter = { ...MOCK_LETTER_1 };
  let candidateADiscovery: Record<string, unknown> | null = null;

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    fetchCalls.push({ method, url });

    if (
      overrides?.failMatchCalcForCandidate &&
      url.endsWith(`/api/candidates/${overrides.failMatchCalcForCandidate}/matches/calculate`)
    ) {
      return new Response(JSON.stringify({ detail: 'Simulated match calculation error' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

      const ok = (data: unknown, status = 200) =>
        new Response(JSON.stringify(data), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });

      if (url.endsWith('/api/health')) {
        return ok({ status: 'ok', app: 'WHYME.NOW', synthetic_demo_only: false });
      }

      if (url.endsWith('/api/candidates/fixtures/load') && method === 'POST') {
        return ok([MOCK_CAND_A, MOCK_CAND_B]);
      }

      if (url.endsWith('/api/candidates') && method === 'GET') {
        return ok([
          {
            id: MOCK_CAND_A.id,
            full_name: MOCK_CAND_A.full_name,
            headline: MOCK_CAND_A.headline,
            location: MOCK_CAND_A.location,
            cv_filename: null,
            extraction_status: 'saved',
            profile_confirmed: true,
            is_synthetic_fixture: true,
            updated_at: MOCK_CAND_A.updated_at,
          },
          {
            id: MOCK_CAND_B.id,
            full_name: MOCK_CAND_B.full_name,
            headline: MOCK_CAND_B.headline,
            location: MOCK_CAND_B.location,
            cv_filename: null,
            extraction_status: 'saved',
            profile_confirmed: true,
            is_synthetic_fixture: true,
            updated_at: MOCK_CAND_B.updated_at,
          },
        ]);
      }

      if (url.endsWith('/api/startups')) {
        return ok([MOCK_STARTUP_SARVAM, MOCK_STARTUP_HOPP]);
      }
      if ((url.endsWith('/api/candidates/1') || url.endsWith('/api/candidates/2')) && method === 'DELETE') {
        const delId = url.endsWith('/api/candidates/1') ? 1 : 2;
        return ok({
          deleted_candidate_ids: [delId],
          deleted_cv_files: 0,
          message: `Deleted candidate profile ${delId}.`,
        });
      }
      if (url.endsWith('/api/candidates/1')) {
        return ok(MOCK_CAND_A);
      }
      if (url.endsWith('/api/candidates/2')) {
        return ok(MOCK_CAND_B);
      }
      if (url.includes('/api/candidates/1/founders') || url.endsWith('/api/candidates/1/matches/calculate')) {
        return ok(MOCK_MATCHES_A);
      }
      if (url.endsWith('/api/candidates/1/discover-startups') && method === 'GET') {
        if (candidateADiscovery) {
          return ok(candidateADiscovery);
        }
        return ok({
          candidate_id: 1,
          run_id: null,
          status: 'not_run',
          cached: false,
          stale_for_profile: false,
          keys_configured: true,
          gemini_configured: true,
          queries: [],
          discovered_startups: [],
          needs_verification: [],
          provider_meta: {},
          created_at: null,
        });
      }
      if (url.endsWith('/api/candidates/2/discover-startups') && method === 'GET') {
        return ok({
          candidate_id: 2,
          run_id: 72,
          status: 'completed',
          cached: true,
          stale_for_profile: false,
          keys_configured: true,
          queries: ['DevDock official website product about team recent announcement'],
          discovered_startups: [],
          needs_verification: [
            {
              name: 'DevDock',
              source_title: 'DevDock',
              source_url: 'https://www.indiaaccelerator.co/portfolio-brands/',
              source_snippet: 'DevDock builds a TypeScript API schema workspace.',
              relevance_score: 9,
              relevance_reason: 'Matches your skills: TypeScript, React; aligns with target areas: developer tools.',
              catalogue_sources: [
                { name: 'India Accelerator Portfolio Brands', url: 'https://www.indiaaccelerator.co/portfolio-brands/' },
              ],
              verification_status: 'needs_verification',
              verification_reason: 'No matching official company website or product evidence was found.',
              verification_urls: ['https://inc42.com/buzz/devdock'],
            },
          ],
          provider_meta: {},
          created_at: '2026-12-07T12:00:00Z',
        });
      }
      if (url.endsWith('/api/candidates/1/discover-startups') && method === 'POST') {
        candidateADiscovery = {
          candidate_id: 1,
          run_id: 71,
          status: 'completed',
          cached: false,
          stale_for_profile: false,
          keys_configured: true,
          queries: ['VectorPulse AI official website product about team recent announcement'],
          discovered_startups: [
            {
              slug: 'vectorpulse-ai',
              name: 'VectorPulse AI',
              website_url: 'https://vectorpulse.in',
              one_liner: 'Python & FastAPI inference proxy startup in Bengaluru.',
              sector: 'AI Infrastructure',
              stage: 'Seed',
              city: 'Bengaluru',
              careers_url: 'https://vectorpulse.in/careers',
              tech_stack_tags: ['python', 'fastapi', 'vllm'],
              problem_tags: ['llm-inference'],
              is_explicitly_hiring: false,
              hiring_source_url: 'https://vectorpulse.in/careers',
              hiring_roles: [],
              founders: [
                {
                  full_name: 'Siddharth Rao',
                  role: 'Founder & CEO',
                  bio_summary: 'Founder of VectorPulse AI.',
                  background_tags: ['python', 'vllm'],
                  source_url: 'https://vectorpulse.in/about',
                  email: null,
                  email_source_url: null,
                  linkedin_url: null,
                  x_url: null,
                  github_url: null,
                },
              ],
              signals: [],
              source_urls: ['https://vectorpulse.in'],
              why_them_score: 88.0,
              why_me_score: 74.0,
              why_now_score: 62.0,
              contribution_potential: 78.9,
              signal_freshness: 62.0,
              overall_rank_score: 75.2,
              research_status: 'thesis_supported',
              why_them_summary: 'VectorPulse AI aligns with LLM inference.',
              why_me_summary: 'Matches FastAPI Quantized LLM Inference Proxy.',
              why_now_summary: 'Product Launch: vLLM proxy.',
              evidence_warnings: [],
              email_available: false,
              email_actionability_label: 'Not yet discovered',
              already_in_db: false,
              saved_startup_id: null,
              discovered_at: '2026-12-07T12:00:00Z',
            },
          ],
          provider_meta: {
            duplicate_existing_skipped: ['Sarvam AI'],
            source_catalogue_total_records: 195,
            source_catalogue_relevant_company_count: 2,
            source_catalogue_sources: [
              { id: 'startupbootcamp', name: 'Startupbootcamp Portfolio', url: 'https://www.startupbootcamp.in/portfolio', extracted_records: 20, startup_records: 20 },
              { id: 'india_accelerator', name: 'India Accelerator Portfolio Brands', url: 'https://www.indiaaccelerator.co/portfolio-brands/', extracted_records: 65, startup_records: 65 },
              { id: 'indiaai_compendium', name: 'IndiaAI Impact Startups Compendium', url: 'https://d19ob9sqegt2wc.cloudfront.net/stage/uploads/India_s_AI_Impact_Startups_Compendium_Report_Design_For_Web_4089ae98f7.pdf', extracted_records: 110, startup_records: 97 },
            ],
            gemini_enrichment_status: 'provider_unavailable',
            gemini_notice: 'Gemini AI enrichment is temporarily unavailable (HTTP 503); showing source-grounded Tavily leads.',
            tavily_raw_result_count: 2,
            tavily_total_raw_result_count: 2,
            tavily_candidate_source_hits: 1,
            tavily_rejected_count: 1,
            tavily_result_diagnostics: [],
            tavily_verification_result_diagnostics: [
              {
                query: 'Indian LLM inference startups Bengaluru Python FastAPI',
                title: 'VectorPulse AI',
                domain: 'vectorpulse.in',
                url: 'https://vectorpulse.in',
                snippet: 'Python and vLLM inference infrastructure.',
                accepted: true,
                rejection_reason: null,
              },
              {
                query: 'Indian LLM inference startups Bengaluru Python FastAPI',
                title: 'Startup event',
                domain: 'reactday.in',
                url: 'https://reactday.in/jobs',
                snippet: 'An event jobs listing.',
                accepted: false,
                rejection_reason: 'event_or_conference_result',
              },
            ],
          },
          needs_verification: [],
          created_at: '2026-12-07T12:00:00Z',
        };
        return ok(candidateADiscovery);
      }
      if (url.endsWith('/api/candidates/1/discover-startups/save') && method === 'POST') {
        return ok({
          saved_startup_id: 99,
          already_existed: false,
          name: 'VectorPulse AI',
          slug: 'vectorpulse-ai',
        });
      }
      if (url.includes('/api/candidates/2/founders') || url.endsWith('/api/candidates/2/matches/calculate')) {
        return ok(MOCK_MATCHES_B);
      }
      if (url.endsWith('/api/founders/1')) {
        const detail: FounderDetail = {
          ...MOCK_STARTUP_SARVAM.founders[0],
          startup: MOCK_STARTUP_SARVAM,
          signals: MOCK_STARTUP_SARVAM.signals,
        };
        return ok(detail);
      }
      if (url.endsWith('/api/theses/101')) {
        return ok(MOCK_THESIS_101);
      }
      if (url.endsWith('/api/theses/101/score-breakdown')) {
        return ok({
          thesis_id: 101,
          candidate_id: 1,
          founder_id: 1,
          startup_id: 1,
          reference_date: '2026-12-05',
          why_them_score: 94.0,
          why_me_score: 73.53,
          why_now_score: 64.97,
          contribution_potential: 80.69,
          signal_freshness: 64.97,
          overall_rank_score: 77.53,
          research_status: 'thesis_supported',
          evidence_warnings: ['NO_FOUNDER_EMAIL_ON_RECORD'],
          score_breakdown: MOCK_THESIS_101.score_breakdown,
        });
      }
      if (url.endsWith('/api/founders/1/discover-email') && method === 'POST') {
        return ok({
          founder_id: 1,
          email: null,
          email_publicly_listed: false,
          email_source_url: null,
          email_discovery_status: 'not_found',
          email_discovery_provider: 'public_web_discovery',
          email_discovery_notes: 'Checked 2 public source(s): no personal founder email published.',
          checked_urls: ['https://www.sarvam.ai/about-us'],
          discovered_at: '2026-12-07T13:00:00Z',
        });
      }
      if (url.endsWith('/api/candidates/1/letters/batch') && method === 'POST') {
        return ok([
          { ...currentLetter, id: 1, thesis_id: 101, subject: 'Latest Sarvam Draft', updated_at: '2026-12-07T12:00:00Z' },
          { ...currentLetter, id: 2, thesis_id: 102, subject: 'Hoppscotch Draft', updated_at: '2026-12-07T12:01:00Z' },
        ], 201);
      }
      if (url.endsWith('/api/candidates/1/letters') && method === 'GET') {
        return ok([
          { ...currentLetter, id: 10, thesis_id: 101, subject: 'Old Sarvam Draft', updated_at: '2026-12-05T09:00:00Z' },
          { ...currentLetter, id: 1, thesis_id: 101, subject: 'Latest Sarvam Draft', updated_at: '2026-12-07T12:00:00Z' },
          { ...currentLetter, id: 2, thesis_id: 102, subject: 'Hoppscotch Draft', updated_at: '2026-12-06T12:00:00Z' },
        ]);
      }
      if (url.endsWith('/api/letters/1') && method === 'DELETE') {
        return ok(undefined, 204);
      }
      if (url.endsWith('/api/letters/1') && method === 'GET') {
        return ok(currentLetter);
      }
      if (url.endsWith('/api/letters/1') && method === 'PATCH') {
        const parsed = JSON.parse(String(init?.body ?? '{}'));
        if (overrides?.onPatchLetter) {
          currentLetter = overrides.onPatchLetter(parsed.body ?? currentLetter.body);
        }
        return ok(currentLetter);
      }
      if (url.endsWith('/api/letters/1/audit')) {
        return ok({
          letter_id: 1,
          traceability_note: 'Evidence binding verifies traceability to a stored database record.',
          all_claims_bound: currentLetter.flagged_claims.length === 0,
          human_reviewed: currentLetter.human_reviewed,
          email_readiness_status: currentLetter.email_readiness_status,
          readiness_blockers: ['Candidate test_email ownership is not verified.'],
          claim_bindings: currentLetter.claim_bindings,
          flagged_claims: currentLetter.flagged_claims,
        });
      }
      if (url.endsWith('/api/letters/1/readiness')) {
        return ok({
          letter_id: 1,
          thesis_id: 101,
          research_status: 'thesis_supported',
          email_readiness_status: currentLetter.email_readiness_status,
          all_claims_bound: currentLetter.flagged_claims.length === 0,
          flagged_claim_count: currentLetter.flagged_claims.length,
          human_reviewed: currentLetter.human_reviewed,
          candidate_test_email: 'candidate-test-a@example.invalid',
          candidate_test_email_verified: false,
          founder_email_status: 'missing',
          readiness_blockers: ['Candidate test_email ownership is not verified.'],
          note: 'Founder-directed sending is disabled.',
        });
      }
      if (url.endsWith('/api/letters/1/export')) {
        const parsed = JSON.parse(String(init?.body ?? '{}'));
        return ok({
          letter_id: 1,
          mode: parsed.mode ?? 'copy',
          recommended_channel: currentLetter.recommended_channel,
          email_readiness_status: currentLetter.email_readiness_status,
          readiness_warnings: ['Candidate test_email ownership is not verified.'],
          subject: currentLetter.subject,
          body: currentLetter.body,
          citations_text: '[C1] (valid) public_signals#1',
          event_id: 99,
        });
      }
      if (url.endsWith('/api/candidates/1/log') && method === 'GET') {
        return ok(eventsList);
      }
      if (url.endsWith('/api/theses/101/events') && method === 'POST') {
        const parsed = JSON.parse(String(init?.body ?? '{}'));
        const created: RelationshipEvent = {
          id: eventsList.length + 1,
          thesis_id: 101,
          letter_id: null,
          event_type: parsed.event_type,
          notes: parsed.notes,
          follow_up_date: parsed.follow_up_date ?? null,
          metadata_json: {},
          is_synthetic_fixture: true,
          occurred_at: '2026-12-06T08:00:00Z',
        };
        eventsList.unshift(created);
        return ok(created, 201);
      }

      return ok({});
    });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchCalls };
}

describe('WHYME.NOW Editorial Frontend', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('aggregates startup coordinates deterministically from backend matches', () => {
    const points = aggregateStartupPoints(MOCK_MATCHES_A);
    expect(points).toHaveLength(2);
    expect(points[0].startupName).toBe('Sarvam AI');
    expect(points[0].x).toBe(64.97);
    expect(points[0].y).toBe(80.69);
  });

  it('renders Welcome page at / with 3 top-level nav items and sample demo picker', async () => {
    installMockFetch();
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/WHYME/i)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Stop searching for openings/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Profile' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Discover' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Outreach' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Upload your resume/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Your story/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Find your people/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Make your move/i })).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /Explore a demo/i })[0]);
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    expect(screen.getByText('Aarav Kulkarni')).toBeInTheDocument();
    expect(screen.getByText('Diya Nair')).toBeInTheDocument();
    expect(screen.queryByText(/Try Sparse Demo/i)).not.toBeInTheDocument();
  });

  it('renders Signal Field with Discover sub-nav, score guide, and candidate switching', async () => {
    const { fetchCalls } = installMockFetch();
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/field']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Signal Field' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Founder Matches' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Research Dossiers' })).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByRole('img', { name: /Signal Field: How well you could contribute/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getAllByText('Dr. Vivek Raghavan').length).toBeGreaterThan(0);
    expect(screen.getAllByText('77.5').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/FastAPI Quantized LLM Inference Proxy/i).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /How scores work/i }));
    expect(screen.getByText(/Vertical Axis · How well you could contribute/i)).toBeInTheDocument();

    // Switch candidate to Profile B (Diya Nair) and verify fresh calculation + swapped scores/explanations
    await user.click(screen.getByRole('button', { name: 'Switch active profile' }));
    await user.click(screen.getByRole('option', { name: /Diya Nair/i }));

    await waitFor(() => {
      expect(screen.getAllByText('51.4').length).toBeGreaterThan(0);
    });
    expect(
      screen.getAllByText(/OpenAPI Schema Diff & Collection Runner/i).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('77.5')).not.toBeInTheDocument();
    expect(
      fetchCalls.some(
        (c) => c.method === 'POST' && c.url.endsWith('/api/candidates/2/matches/calculate'),
      ),
    ).toBe(true);

    // Switch back to Profile A (Aarav Kulkarni) and verify Profile A's scores & proof explanations return
    await user.click(screen.getByRole('button', { name: 'Switch active profile' }));
    await user.click(screen.getByRole('option', { name: /Aarav Kulkarni/i }));

    await waitFor(() => {
      expect(screen.getAllByText('77.5').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('51.4')).not.toBeInTheDocument();

    // Remove Aarav Kulkarni from the dropdown list via the dustbin button
    await user.click(screen.getByRole('button', { name: 'Switch active profile' }));
    await user.click(screen.getByRole('button', { name: /Delete Aarav Kulkarni from dropdown/i }));
    await waitFor(() => {
      expect(screen.queryByRole('option', { name: /Aarav Kulkarni/i })).not.toBeInTheDocument();
    });
  });

  it('clears previous candidate matches instead of showing stale results if recalculation fails on switch', async () => {
    installMockFetch({ failMatchCalcForCandidate: 2 });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/field']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('77.5').length).toBeGreaterThan(0);
    });

    await user.click(screen.getByRole('button', { name: 'Switch active profile' }));
    await user.click(screen.getByRole('option', { name: /Diya Nair/i }));

    await waitFor(() => {
      expect(screen.getByText(/Simulated match calculation error/i)).toBeInTheDocument();
    });
    expect(screen.queryByText('77.5')).not.toBeInTheDocument();
    expect(screen.queryByText(/FastAPI Quantized LLM Inference Proxy/i)).not.toBeInTheDocument();
  });

  it('pins a ranked match to display concise Selected Opportunity details without raw update lines', async () => {
    installMockFetch();
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/field']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Ranked founder matches \(2\)/i)).toBeInTheDocument();
    });

    // Ranked table omits raw "Update (YYYY-MM-DD): ..." clutter
    expect(screen.queryByText(/Update \(2026-11-07\):/i)).not.toBeInTheDocument();

    const pinButtons = screen.getAllByRole('button', { name: /^Pin$/i });
    await user.click(pinButtons[0]);

    const aside = screen.getByLabelText('Selected opportunity details');
    expect(aside).toHaveTextContent('Selected Opportunity');
    expect(aside).toHaveTextContent('Sarvam AI');
    expect(aside).toHaveTextContent('1. Why this company?');
    expect(aside).toHaveTextContent('2. Why you?');
    expect(aside).toHaveTextContent('3. How recent is this?');
    expect(aside).toHaveTextContent('Verified openings');
    expect(aside).toHaveTextContent('Backend Engineer - API Team');
    expect(aside).toHaveTextContent('Founders to reach out to');
    expect(aside).toHaveTextContent('Dr. Vivek Raghavan');

    await user.click(screen.getByRole('button', { name: /Clear selected opportunity/i }));
    expect(aside).toHaveTextContent('No startup pinned');
  });

  it('renders Founder Dossier with exact Sarvam sources and Three-Why narrative', async () => {
    installMockFetch();

    render(
      <MemoryRouter initialEntries={['/founders/1']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dr. Vivek Raghavan' })).toBeInTheDocument();
    });

    expect(screen.getByText(/No direct founder email is publicly listed/i)).toBeInTheDocument();
    expect(screen.getByText(/Backend Engineer - API Team/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Launched Sarvam Token Factory Inference Stack/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('link', { name: /Founder bio source/i })).toHaveAttribute(
      'href',
      'https://www.sarvam.ai/about-us',
    );
    expect(screen.getByRole('link', { name: /Primary source/i })).toHaveAttribute(
      'href',
      'https://www.sarvam.ai/blogs/sarvam-token-factory',
    );
  });

  it('renders personalised email built from common ground, supports editing, discovery, and sending', async () => {
    installMockFetch({
      onPatchLetter: (newBody) => ({
        ...MOCK_LETTER_1,
        body: newBody,
        flagged_claims: newBody.includes('9ms')
          ? [
              {
                sentence_index: 2,
                text_span: newBody,
                reason_code: 'MODIFIED_METRIC_OR_NUMBER',
                message: 'Introduced number(s)/metric(s) not present in bound evidence: 9ms.',
              },
            ]
          : [],
        email_readiness_status: 'draft_only',
      }),
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/letters/1']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Email to Dr\. Vivek Raghavan/i })).toBeInTheDocument();
    });

    // Shows "What you have in common" instead of "Check email facts"
    expect(screen.getByRole('heading', { name: /What you have in common/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Check email facts/i })).not.toBeInTheDocument();
    expect(screen.getByText('FastAPI Quantized LLM Inference Proxy')).toBeInTheDocument();

    // Proper email composer header fields (From, To with Not searched badge, Find/Check Email buttons)
    expect(screen.getByLabelText(/^From$/i)).toHaveValue('aarav.fixture@example.invalid');
    expect(screen.getByLabelText(/^To$/i)).toBeInTheDocument();
    expect(screen.getByText('Not searched')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Check Email/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Find Email/i }));
    await waitFor(() => {
      expect(screen.getAllByText('No public email found').length).toBeGreaterThan(0);
    });

    const bodyArea = screen.getByDisplayValue(/420ms to 180ms/i);
    await user.clear(bodyArea);
    await user.type(bodyArea, 'Reduced latency to 9ms in production.');
    await user.click(screen.getByRole('button', { name: /Save Edits/i }));

    await waitFor(() => {
      expect(screen.getByText(/Introduced number\(s\)\/metric\(s\)/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Mark as Sent/i }));
    await waitFor(() => {
      expect(screen.getByText(/Sent · Logged in History/i)).toBeInTheDocument();
    });
  });

  it('renders guided Identity Lab review and rejects non-PDF upload on the client', async () => {
    installMockFetch();
    const user = userEvent.setup({ applyAccept: false });

    render(
      <MemoryRouter initialEntries={['/identity?start=upload']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Build your professional identity/i })).toBeInTheDocument();
    });

    // Projects tab shows shipped project proof
    await user.click(screen.getByRole('button', { name: /Projects \(1\)/i }));
    expect(screen.getByText(/FastAPI Quantized LLM Inference Proxy/i)).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Choose a PDF file to upload/i) as HTMLInputElement;
    const badFile = new File(['hello'], 'resume.txt', { type: 'text/plain' });
    await user.upload(fileInput, badFile);

    await waitFor(() => {
      expect(screen.getByText(/Please choose a PDF \(\.pdf\) resume/i)).toBeInTheDocument();
    });
  });

  it('logs a new coffee chat event in Relationship Log', async () => {
    installMockFetch();
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/log']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Replies, follow-ups & coffee chats/i })).toBeInTheDocument();
    });

    const notesBox = screen.getByPlaceholderText(/Summary of founder reply/i);
    await user.type(notesBox, 'Scheduled 15-min technical chat on inference latency.');
    await user.click(screen.getByRole('button', { name: /Log Event/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Scheduled 15-min technical chat on inference latency.'),
      ).toBeInTheDocument();
    });
  });

  it('renders Email Drafts with latest drafts at top, removes old duplicates, and deletes drafts', async () => {
    installMockFetch();
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/letters']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Latest drafts \(2\)/i })).toBeInTheDocument();
    });

    // Keeps only latest draft per founder (removes old duplicate "Old Sarvam Draft")
    expect(screen.queryByText('Old Sarvam Draft')).not.toBeInTheDocument();
    expect(screen.getByText('Latest Sarvam Draft')).toBeInTheDocument();
    expect(screen.getByText('Hoppscotch Draft')).toBeInTheDocument();

    // Latest drafts section renders above "Start a new email draft"
    const latestHeading = screen.getByRole('heading', { name: /Latest drafts \(2\)/i });
    const startHeading = screen.getByRole('heading', { name: /Start a new email draft/i });
    expect(latestHeading.compareDocumentPosition(startHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Remove draft 1$/i }));
    await waitFor(() => {
      expect(screen.queryByText('Latest Sarvam Draft')).not.toBeInTheDocument();
    });

    // Multi-company selection allows generating personalised drafts for multiple founders
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThanOrEqual(2);
    await user.click(checkboxes[1]);
    expect(screen.getByRole('button', { name: /Generate 2 drafts/i })).toBeInTheDocument();
  });

  it('runs candidate-specific live startup discovery, saves startups to DB, and switches per candidate', async () => {
    installMockFetch();
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/field']}>
        <WorkspaceProvider>
          <AppRoutes />
        </WorkspaceProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Discover Startups/i })).toBeInTheDocument();
    });
    expect(
      screen.getByRole('heading', { name: /Newly discovered startups for Aarav Kulkarni/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Discover Startups/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'VectorPulse AI' })).toBeInTheDocument();
      expect(screen.getByText(/Gemini AI enrichment is temporarily unavailable/i)).toBeInTheDocument();
      expect(screen.getByText('Tavily source snippet')).toBeInTheDocument();
      expect(screen.getByText(/Tavily verification diagnostics: 2 raw results/i)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'New verified discoveries' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Existing researched startups' })).toBeInTheDocument();
    });
    expect(
      screen.getByText('VectorPulse AI official website product about team recent announcement'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Existing companies skipped: 1/i)).toBeInTheDocument();

    // Save discovered startup to database
    await user.click(screen.getByRole('button', { name: /Save to Database/i }));
    await waitFor(() => {
      expect(screen.getByText(/Saved to Database/i)).toBeInTheDocument();
    });

    // Switch candidate to Profile B and verify Profile B's cached discovery swaps in cleanly
    await user.click(screen.getByRole('button', { name: 'Switch active profile' }));
    await user.click(screen.getByRole('option', { name: /Diya Nair/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Potential discoveries needing verification' })).toBeInTheDocument();
    });
    expect(
      screen.getByRole('heading', { name: /Newly discovered startups for Diya Nair/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'VectorPulse AI' })).not.toBeInTheDocument();
    expect(screen.getByText('DevDock')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Existing researched startups' })).toBeInTheDocument();
    expect(screen.getByText(/Why it matches Diya Nair: Matches your skills/i)).toBeInTheDocument();

    // Return to Profile A and verify its saved candidate-specific discovery is restored.
    await user.click(screen.getByRole('button', { name: 'Switch active profile' }));
    await user.click(screen.getByRole('option', { name: /Aarav Kulkarni/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'VectorPulse AI' })).toBeInTheDocument();
    });
    expect(
      screen.getByRole('heading', { name: /Newly discovered startups for Aarav Kulkarni/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'DevDock India' })).not.toBeInTheDocument();
  });
});
