from datetime import date
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.database import build_engine, get_db, init_db
from app.fixtures.synthetic_candidates import load_synthetic_candidate_fixtures
from app.main import create_app
from app.models import CandidateProfile, Startup
from app.seed import seed_curated_database


@pytest.fixture()
def discovery_env(tmp_path: Path):
    db_path = tmp_path / "discovery_test.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    engine = build_engine(db_url)
    init_db(engine)
    SessionTesting = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    with SessionTesting() as db:
        seed_curated_database(db)
        fixtures = load_synthetic_candidate_fixtures(db)
        fixture_ids = [f.id for f in fixtures]

    app = create_app()

    def override_get_db():
        with SessionTesting() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client, SessionTesting, fixture_ids

    engine.dispose()


class _FakeResponse:
    def __init__(self, status_code: int, payload: dict) -> None:
        self.status_code = status_code
        self._payload = payload
        self.text = ""

    def json(self) -> dict:
        return self._payload


def _use_test_catalogue(
    monkeypatch: pytest.MonkeyPatch,
    *companies: tuple[str, str],
) -> None:
    source_url = "https://trusted.example/portfolio"
    records = [
        {
            "name": name,
            "source_id": "test_catalogue",
            "source_title": name,
            "source_url": source_url,
            "catalogue_url": source_url,
            "description": description,
            "industry": "AI Infrastructure; Developer Tools",
            "location": "India",
            "website_url": None,
            "entity_type": "startup",
        }
        for name, description in companies
    ]
    catalogue = {
        "sources": [
            {
                "id": "test_catalogue",
                "name": "Test Portfolio",
                "url": source_url,
                "extracted_records": len(records),
                "startup_records": len(records),
            }
        ],
        "records": records,
    }
    monkeypatch.setattr(
        "app.services.startup_discovery._load_startup_source_catalogue",
        lambda: catalogue,
    )


def test_discovery_returns_503_when_api_keys_missing_while_curated_db_works(
    discovery_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _, fixture_ids = discovery_env
    cand_a_id = fixture_ids[0]

    monkeypatch.setattr(settings, "gemini_api_key", None)
    monkeypatch.setattr(settings, "tavily_api_key", None)

    resp = client.post(f"/api/candidates/{cand_a_id}/discover-startups", json={})
    assert resp.status_code == 503
    assert "TAVILY_API_KEY" in resp.json()["detail"]

    # Existing curated database remains fully functional
    curated = client.post(f"/api/candidates/{cand_a_id}/matches/calculate")
    assert curated.status_code == 200
    assert len(curated.json()) == 25


def test_discovery_pipeline_deduplicates_anti_hallucination_caches_and_saves(
    discovery_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, SessionTesting, fixture_ids = discovery_env
    cand_a_id, cand_b_id, _ = fixture_ids
    _use_test_catalogue(
        monkeypatch,
        ("Sarvam AI", "Foundation AI models for Indian languages."),
        ("VectorPulse AI", "Python, FastAPI and vLLM inference routing infrastructure."),
    )

    monkeypatch.setattr(settings, "gemini_api_key", "fake-gemini-key")
    monkeypatch.setattr(settings, "tavily_api_key", "fake-tavily-key")
    monkeypatch.setattr(settings, "gemini_model", "gemini-3.5-flash-lite")

    call_log: list[str] = []

    def fake_httpx_post(url: str, **kwargs):
        call_log.append(url)
        if ":generateContent" in url:
            body_text = kwargs["json"]["contents"][0]["parts"][0]["text"]
            if "Generate exactly" in body_text:
                return _FakeResponse(
                    200,
                    {
                        "candidates": [
                            {
                                "content": {
                                    "parts": [
                                        {
                                            "text": (
                                                '{"queries": ['
                                                '"Indian LLM inference startups Bengaluru Python FastAPI",'
                                                '"vLLM PyTorch AI infrastructure startups India founders",'
                                                '"Indian voice AI engineering blogs recent product launch",'
                                                '"AI developer tools startups Bengaluru Seed Series A careers",'
                                                '"Distributed inference GPU startups India founder bio"'
                                                '], "rationale": "Tailored to AI/Python backend"}'
                                            )
                                        }
                                    ]
                                }
                            }
                        ]
                    },
                )
            # Structuring response includes a duplicate and a new source-grounded startup.
            return _FakeResponse(
                200,
                {
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": (
                                            '{"startups": ['
                                            '{"name": "Sarvam AI", "website_url": "https://www.sarvam.ai", '
                                            '"one_liner": "Duplicate curated company", "sector": "AI", '
                                            '"stage": "Series B", "city": "Bengaluru", '
                                            '"founders": [{"full_name": "Vivek Raghavan", "role": "Co-Founder", "bio_summary": "Co-founder at Sarvam AI.", "source_url": "https://www.sarvam.ai"}], '
                                            '"source_urls": ["https://www.sarvam.ai"]},'
                                            '{"name": "VectorPulse AI", "website_url": "https://vectorpulse.in", '
                                            '"one_liner": "Low-latency Python and vLLM inference routing engine built in Bengaluru.", '
                                            '"sector": "AI Infrastructure", "stage": "Seed", "city": "Bengaluru", '
                                            '"careers_url": "https://vectorpulse.in/careers", '
                                            '"tech_stack_tags": ["python", "fastapi", "vllm", "pytorch"], '
                                            '"problem_tags": ["llm-inference", "ai-infrastructure"], '
                                            '"is_explicitly_hiring": true, '
                                            '"hiring_roles": [{"title": "Careers", "location": "Bengaluru", "source_url": "https://vectorpulse.in/careers"}], '
                                            '"founders": [{"full_name": "Siddharth Rao", "role": "Founder & CEO", '
                                            '"bio_summary": "Founder building Python and vLLM GPU inference engines in Bengaluru.", '
                                            '"background_tags": ["llm", "python", "ai-infrastructure"], '
                                            '"source_url": "https://vectorpulse.in/about", '
                                            '"email": "siddharth@vectorpulse.in", "email_source_url": "https://vectorpulse.in/about"}], '
                                            '"signals": [{"signal_type": "product_launch", "title": "Launched vLLM Router v2", '
                                            '"summary": "New FastAPI + vLLM inference router for Indian AI teams.", '
                                            '"signal_tags": ["vllm", "python", "fastapi"], '
                                            '"source_url": "https://vectorpulse.in/blog/vllm-router", '
                                            '"source_published_at": "2026-11-20", "is_hiring_signal": false}], '
                                            '"source_urls": ["https://vectorpulse.in", "https://vectorpulse.in/blog/vllm-router", "https://hallucinated.example/fake"]}'
                                            ']}'
                                        )
                                    }
                                ]
                            }
                        }
                    ]
                },
            )

        if url.endswith("/search"):
            return _FakeResponse(
                200,
                {
                    "results": [
                        {
                            "title": "Sarvam AI Official",
                            "url": "https://www.sarvam.ai",
                            "content": "Sarvam AI Bengaluru sovereign AI.",
                        },
                        {
                            "title": "VectorPulse AI — FastAPI & vLLM Inference",
                            "url": "https://vectorpulse.in",
                            "content": (
                                "VectorPulse builds Python and vLLM inference infrastructure in Bengaluru. "
                                "Founder & CEO Siddharth Rao launched a new inference router. "
                                "Careers page at /careers."
                            ),
                            "published_date": "2026-11-20",
                        },
                        {
                            "title": "VectorPulse Blog — vLLM Inference Router v2",
                            "url": "https://vectorpulse.in/blog/vllm-router",
                            "content": "Launched vLLM Router v2 with FastAPI and vLLM.",
                            "published_date": "2026-11-20",
                        },
                    ]
                },
            )

        if url.endswith("/extract"):
            return _FakeResponse(
                200,
                {
                    "results": [
                        {
                            "url": "https://vectorpulse.in",
                            "raw_content": (
                                "Founded by Siddharth Rao in Bengaluru. See /about. "
                                "Careers page at /careers. No email listed."
                            ),
                        }
                    ]
                },
            )

        raise AssertionError(f"Unexpected URL called: {url}")

    with patch(
        "app.services.startup_discovery.httpx.get",
        return_value=_FakeResponse(200, {"supportedGenerationMethods": ["generateContent"]}),
    ), patch("app.services.startup_discovery.httpx.post", side_effect=fake_httpx_post):
        disc_resp = client.post(
            f"/api/candidates/{cand_a_id}/discover-startups",
            json={"max_queries": 3},
        )

    assert disc_resp.status_code == 200
    data = disc_resp.json()
    assert data["cached"] is False
    assert len(data["queries"]) == 1
    assert len(data["discovered_startups"]) == 1
    assert len([call for call in call_log if ":generateContent" in call]) == 1
    assert len([call for call in call_log if call.endswith("/search")]) == 1

    st = data["discovered_startups"][0]
    assert st["name"] == "VectorPulse AI"
    # Anti-hallucination checks:
    # 1. Guessed email NOT present in Tavily text was stripped
    assert st["founders"][0]["email"] is None
    assert st["founders"][0]["source_url"] == "https://vectorpulse.in"
    # 2. Generic "Careers" title was NOT counted as an active job vacancy
    assert st["is_explicitly_hiring"] is False
    assert st["hiring_roles"] == []
    assert st["careers_url"] == "https://vectorpulse.in/careers"
    # 3. Hallucinated source URL was stripped; grounded URLs preserved
    assert "https://hallucinated.example/fake" not in st["source_urls"]
    assert "https://vectorpulse.in" in st["source_urls"]
    assert "https://trusted.example/portfolio" in st["source_urls"]
    assert st["signals"][0]["source_published_at"] == "2026-11-20"
    # 4. Three-Why candidate-specific scores calculated cleanly
    assert st["why_me_score"] > 0
    assert st["overall_rank_score"] > 0

    # Cache hit on second request without force_refresh -> zero new external HTTP calls
    prev_calls = len(call_log)
    with patch("app.services.startup_discovery.httpx.post", side_effect=fake_httpx_post):
        cached_resp = client.post(f"/api/candidates/{cand_a_id}/discover-startups", json={})
    assert cached_resp.status_code == 200
    assert cached_resp.json()["cached"] is True
    assert len(call_log) == prev_calls

    # Save discovered startup for Candidate A -> appears in Candidate A's matches ONLY (not Candidate B's!)
    save_resp = client.post(
        f"/api/candidates/{cand_a_id}/discover-startups/save",
        json={"startup_slug": st["slug"], "run_id": data["run_id"]},
    )
    assert save_resp.status_code == 200
    assert save_resp.json()["already_existed"] is False

    matches_a = client.get(f"/api/candidates/{cand_a_id}/founders").json()
    assert any(
        m["startup"]["name"] == "VectorPulse AI" and m["startup"]["discovery_source"] == "live_web_discovery"
        for m in matches_a
    )

    matches_b = client.post(
        f"/api/candidates/{cand_b_id}/matches/calculate",
        json={"reference_date": date(2026, 12, 5).isoformat()},
    ).json()
    assert not any(m["startup"]["name"] == "VectorPulse AI" for m in matches_b)

def test_gemini_503_falls_back_to_profile_queries_and_tavily_evidence(
    discovery_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _, fixture_ids = discovery_env
    cand_a_id, cand_b_id, _ = fixture_ids
    _use_test_catalogue(
        monkeypatch,
        ("VectorPulse AI", "Python FastAPI and vLLM inference infrastructure."),
        ("DevDock", "TypeScript React API workspace and developer tools for product teams."),
    )
    monkeypatch.setattr(settings, "gemini_api_key", "fake-gemini-key")
    monkeypatch.setattr(settings, "tavily_api_key", "fake-tavily-key")

    calls: list[str] = []

    def fake_post(url: str, **kwargs):
        calls.append(url)
        if ":generateContent" in url:
            return _FakeResponse(
                503,
                {"error": {"message": "model temporarily unavailable"}},
            )
        query = kwargs["json"]["query"].lower()
        if url.endswith("/search"):
            if any(term in query for term in ("typescript", "devdock", "developer tools")):
                return _FakeResponse(
                    200,
                    {
                        "results": [
                            {
                                "title": "DevDock TypeScript API workspace",
                                "url": "https://devdock.in",
                                "content": "DevDock builds a TypeScript API schema workspace.",
                            }
                        ]
                    },
                )
            return _FakeResponse(
                200,
                {
                    "results": [
                        {
                            "title": "VectorPulse Python inference",
                            "url": "https://vectorpulse.in",
                            "content": "VectorPulse builds Python FastAPI and vLLM inference tools.",
                        }
                    ]
                },
            )
        raise AssertionError(f"Unexpected provider request: {url}")

    results = []
    with patch(
        "app.services.startup_discovery.httpx.get",
        return_value=_FakeResponse(200, {"supportedGenerationMethods": ["generateContent"]}),
    ), patch("app.services.startup_discovery.httpx.post", side_effect=fake_post):
        for candidate_id in (cand_a_id, cand_b_id):
            response = client.post(
                f"/api/candidates/{candidate_id}/discover-startups",
                json={"force_refresh": True, "max_queries": 1},
            )
            assert response.status_code == 200
            results.append(response.json())

    result_a, result_b = results
    query_a = " ".join(result_a["queries"]).lower()
    query_b = " ".join(result_b["queries"]).lower()
    assert "vectorpulse ai official website" in query_a
    assert "devdock official website" in query_b
    assert "devdock" not in query_a
    assert "vectorpulse" not in query_b
    assert result_a["provider_meta"]["source_catalogue_relevant_company_count"] >= 1
    assert result_b["provider_meta"]["source_catalogue_relevant_company_count"] >= 1
    assert result_a["candidate_id"] == cand_a_id
    assert result_b["candidate_id"] == cand_b_id
    assert result_a["provider_meta"]["tavily_search_calls"] == 1
    assert result_b["provider_meta"]["tavily_search_calls"] == 1
    assert result_a["provider_meta"]["gemini_enrichment_status"] == "provider_unavailable"
    assert "HTTP 503" in result_a["provider_meta"]["gemini_notice"]
    assert "https://vectorpulse.in" in result_a["discovered_startups"][0]["source_urls"]
    assert "https://trusted.example/portfolio" in result_a["discovered_startups"][0]["source_urls"]
    assert "https://devdock.in" in result_b["discovered_startups"][0]["source_urls"]
    assert "https://trusted.example/portfolio" in result_b["discovered_startups"][0]["source_urls"]
    assert result_a["discovered_startups"][0]["founders"] == []
    assert result_a["discovered_startups"][0]["is_explicitly_hiring"] is False
    assert result_a["discovered_startups"][0]["stage"] == "Not stated in Tavily results"
    assert len([url for url in calls if url.endswith("/search")]) == 2
    assert len([url for url in calls if ":generateContent" in url]) == 2


@pytest.mark.parametrize(
    ("status_code", "message", "api_status"),
    [
        (401, "authentication failed", 502),
        (403, "permission denied", 502),
        (429, "rate limit or quota reached", 429),
    ],
)
def test_gemini_provider_failures_are_reported_without_retry(
    status_code: int,
    message: str,
    api_status: int,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services.startup_discovery import (
        DiscoveryUpstreamError,
        GeminiDiscoveredStartupsPayload,
        _call_gemini_json,
    )

    monkeypatch.setattr(settings, "gemini_model", "gemini-3.5-flash-lite")
    post_calls = 0

    def rate_limited(*args, **kwargs):
        nonlocal post_calls
        post_calls += 1
        return _FakeResponse(status_code, {"error": {"message": "provider test error"}})

    with patch("app.services.startup_discovery.httpx.post", side_effect=rate_limited):
        with pytest.raises(DiscoveryUpstreamError) as error:
            _call_gemini_json(
                gemini_key="fake-key",
                prompt="Return a JSON object.",
                schema_cls=GeminiDiscoveredStartupsPayload,
            )
    assert error.value.status_code == api_status
    assert f"HTTP {status_code}" in error.value.message
    assert message in error.value.message
    assert post_calls == 1


def test_gemini_model_verification_rejects_models_without_generate_content(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services.startup_discovery import DiscoveryUpstreamError, verify_gemini_model

    monkeypatch.setattr(settings, "gemini_model", "embedding-model")
    with patch(
        "app.services.startup_discovery.httpx.get",
        return_value=_FakeResponse(200, {"supportedGenerationMethods": ["embedContent"]}),
    ):
        with pytest.raises(DiscoveryUpstreamError, match="does not support generateContent"):
            verify_gemini_model(gemini_key="fake-key")


def test_missing_founder_details_remain_missing_in_discovery_result(discovery_env) -> None:
    _, SessionTesting, fixture_ids = discovery_env
    from app.services.startup_discovery import DiscoveredStartupDraft, _score_discovered_startup

    with SessionTesting() as db:
        candidate = db.get(CandidateProfile, fixture_ids[0])
        assert candidate is not None
        draft = DiscoveredStartupDraft(
            name="Aster Vector Systems",
            website_url="https://astervector.example",
            one_liner="A product description grounded in collected company sources.",
            sector="AI Infrastructure",
            stage="Seed",
            city="Bengaluru",
            founders=[],
            source_urls=["https://astervector.example"],
        )
        result = _score_discovered_startup(
            candidate=candidate,
            draft=draft,
            reference_date=date(2026, 12, 5),
        )
    assert result["founders"] == []
    assert "NO_VERIFIED_FOUNDER_INFORMATION" in result["evidence_warnings"]


def test_tavily_fallback_does_not_present_jobs_or_events_as_startups(discovery_env) -> None:
    _, SessionTesting, fixture_ids = discovery_env
    from app.services.startup_discovery import _build_tavily_only_previews, _existing_startup_index

    diagnostics = []
    with SessionTesting() as db:
        candidate = db.get(CandidateProfile, fixture_ids[1])
        assert candidate is not None
        previews, _ = _build_tavily_only_previews(
            candidate=candidate,
            existing_index=_existing_startup_index(db),
            result_diagnostics=diagnostics,
            raw_hits=[
                {
                    "host": "reactday.in",
                    "url": "https://reactday.in/jobs",
                    "title": "React Day Bangalore",
                    "content": "Frontend jobs at React Day Bangalore.",
                    "query": "TypeScript React startups Bengaluru",
                },
                {
                    "host": "devdock.in",
                    "url": "https://devdock.in",
                    "title": "DevDock TypeScript API workspace",
                    "content": "DevDock builds a TypeScript API schema workspace.",
                    "query": "TypeScript React startups Bengaluru",
                },
            ],
        )
    assert [item["name"] for item in previews] == ["DevDock TypeScript API workspace"]


def test_deterministic_queries_are_short_distinct_profile_and_location_specific(discovery_env) -> None:
    _, SessionTesting, fixture_ids = discovery_env
    from app.services.startup_discovery import build_deterministic_candidate_queries

    with SessionTesting() as db:
        candidate_a = db.get(CandidateProfile, fixture_ids[0])
        candidate_b = db.get(CandidateProfile, fixture_ids[1])
        assert candidate_a is not None and candidate_b is not None
        queries_a = build_deterministic_candidate_queries(candidate_a, 3)
        queries_b = build_deterministic_candidate_queries(candidate_b, 3)
        candidate_b.preferred_locations = ["Chennai"]
        queries_b_chennai = build_deterministic_candidate_queries(candidate_b, 3)

    assert len(queries_a) == len(set(queries_a)) == 3
    assert len(queries_b) == len(set(queries_b)) == 3
    joined_a = " ".join(queries_a).lower()
    joined_b = " ".join(queries_b).lower()
    assert "ai infrastructure and llm startups" in queries_a[0].lower()
    assert "rag, inference and ai developer tools" in queries_a[1].lower()
    assert "apis and backend products" in queries_a[2].lower()
    assert all(term in joined_a for term in ("python", "fastapi"))
    assert "developer tools and api startups" in queries_b[0].lower()
    assert "saas startups building developer-facing products" in queries_b[1].lower()
    assert "react and typescript" in queries_b[2].lower()
    assert all("chennai" in query.lower() for query in queries_b_chennai)
    assert "typescript" not in joined_a
    assert "fastapi quantized llm inference proxy" not in joined_a
    assert "openapi schema diff" not in joined_b
    assert all(len(query) <= 180 for query in queries_a + queries_b)


def test_source_catalogue_counts_and_startup_entity_filter() -> None:
    from app.services.startup_discovery import (
        _load_startup_source_catalogue,
        _merge_catalogue_company_records,
    )

    catalogue = _load_startup_source_catalogue()
    counts = {
        source["id"]: source["extracted_records"]
        for source in catalogue["sources"]
    }
    assert counts == {
        "startupbootcamp": 20,
        "india_accelerator": 65,
        "indiaai_compendium": 110,
    }
    assert next(
        source for source in catalogue["sources"]
        if source["id"] == "indiaai_compendium"
    )["startup_records"] == 97
    merged = _merge_catalogue_company_records(catalogue)
    assert merged
    assert all(record["entity_type"] == "startup" for record in merged)
    assert all(record.get("catalogue_sources") for record in merged)


def test_catalogue_ranking_uses_selected_candidate_skills_and_projects(
    discovery_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, SessionTesting, fixture_ids = discovery_env
    _use_test_catalogue(
        monkeypatch,
        ("VectorPulse", "Python FastAPI vLLM inference for backend AI infrastructure."),
        ("WebCraft", "TypeScript React API tools for frontend product engineering."),
    )
    from app.services.startup_discovery import (
        _existing_startup_index,
        _load_startup_source_catalogue,
        _rank_startup_catalogue_for_candidate,
    )

    with SessionTesting() as db:
        candidate_a = db.get(CandidateProfile, fixture_ids[0])
        candidate_b = db.get(CandidateProfile, fixture_ids[1])
        assert candidate_a is not None and candidate_b is not None
        leads_a, _, _, _ = _rank_startup_catalogue_for_candidate(
            candidate=candidate_a,
            catalogue=_load_startup_source_catalogue(),
            existing_index=_existing_startup_index(db),
        )
        leads_b, _, _, _ = _rank_startup_catalogue_for_candidate(
            candidate=candidate_b,
            catalogue=_load_startup_source_catalogue(),
            existing_index=_existing_startup_index(db),
        )

    assert leads_a[0]["name"] == "VectorPulse"
    assert leads_b[0]["name"] == "WebCraft"
    assert "fastapi" in leads_a[0]["relevance_reason"].lower()
    assert "typescript" in leads_b[0]["relevance_reason"].lower()
    assert leads_a[0]["relevance_reason"] != leads_b[0]["relevance_reason"]


def test_secondary_startup_lead_requires_official_stage_two_verification(
    discovery_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _, fixture_ids = discovery_env
    candidate_id = fixture_ids[1]
    _use_test_catalogue(
        monkeypatch,
        ("AcmeCloud", "TypeScript API products for developer teams and web applications."),
    )
    monkeypatch.setattr(settings, "gemini_api_key", None)
    monkeypatch.setattr(settings, "tavily_api_key", "fake-tavily-key")
    search_payloads: list[dict] = []

    def fake_tavily_search(url: str, **kwargs):
        assert url.endswith("/search")
        payload = kwargs["json"]
        search_payloads.append(payload)
        if "official website" in payload["query"].lower():
            return _FakeResponse(
                200,
                {
                    "results": [
                        {
                            "title": "AcmeCloud Official Product",
                            "url": "https://acmecloud.in/product",
                            "content": "AcmeCloud is a company building API products for developer teams.",
                        }
                    ]
                },
            )
        return _FakeResponse(
            200,
            {
                "results": [
                    {
                        "title": "AcmeCloud raises funding to build developer APIs | Inc42",
                        "url": "https://inc42.com/buzz/acmecloud-funding",
                        "content": "AcmeCloud is building API products for software teams.",
                    },
                    {
                        "title": "Another startup mentioned | Inc42",
                        "url": "https://inc42.com/buzz/another-company",
                        "content": "A separate company profile.",
                    }
                ]
            },
        )

    with patch("app.services.startup_discovery.httpx.post", side_effect=fake_tavily_search):
        response = client.post(
            f"/api/candidates/{candidate_id}/discover-startups",
            json={"force_refresh": True, "max_queries": 1},
        )

    assert response.status_code == 200
    data = response.json()
    assert len(search_payloads) == 1
    assert all(payload["max_results"] == 5 for payload in search_payloads)
    assert "acmecloud official website" in data["queries"][0].lower()
    assert data["provider_meta"]["tavily_discovery_raw_result_count"] == 0
    assert data["provider_meta"]["tavily_verification_raw_result_count"] == 1
    assert data["provider_meta"]["tavily_duplicate_result_count"] == 0
    assert data["provider_meta"]["verified_company_count"] == 1
    assert data["discovered_startups"][0]["name"] == "AcmeCloud"
    assert "https://acmecloud.in/product" in data["discovered_startups"][0]["source_urls"]
    assert "https://trusted.example/portfolio" in data["discovered_startups"][0]["source_urls"]
    assert data["needs_verification"] == []
    assert data["provider_meta"]["tavily_result_diagnostics"] == []
    assert data["provider_meta"]["tavily_verification_result_diagnostics"][0]["accepted"] is True


def test_secondary_lead_without_official_evidence_is_needs_verification(
    discovery_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _, fixture_ids = discovery_env
    candidate_id = fixture_ids[0]
    _use_test_catalogue(
        monkeypatch,
        ("Acme AI", "Python-based inference software and AI infrastructure products."),
    )
    monkeypatch.setattr(settings, "gemini_api_key", None)
    monkeypatch.setattr(settings, "tavily_api_key", "fake-tavily-key")

    def fake_tavily_search(url: str, **kwargs):
        query = kwargs["json"]["query"].lower()
        if "official website" in query:
            return _FakeResponse(
                200,
                {
                    "results": [
                        {
                            "title": "Acme AI product profile | YourStory",
                            "url": "https://yourstory.com/companies/acme-ai",
                            "content": "Acme AI develops a product for machine learning teams.",
                        }
                    ]
                },
            )
        return _FakeResponse(
            200,
            {
                "results": [
                    {
                        "title": "Acme AI raises funding | YourStory",
                        "url": "https://yourstory.com/companies/acme-ai-funding",
                        "content": "Acme AI builds inference software for Indian teams.",
                    }
                ]
            },
        )

    with patch("app.services.startup_discovery.httpx.post", side_effect=fake_tavily_search):
        response = client.post(
            f"/api/candidates/{candidate_id}/discover-startups",
            json={"force_refresh": True, "max_queries": 1},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["discovered_startups"] == []
    assert len(data["needs_verification"]) == 1
    assert data["needs_verification"][0]["name"] == "Acme AI"
    assert data["needs_verification"][0]["verification_status"] == "needs_verification"
    assert "official" in data["needs_verification"][0]["verification_reason"].lower()
    assert data["needs_verification"][0]["source_url"] == "https://trusted.example/portfolio"
    assert data["needs_verification"][0]["verification_urls"] == ["https://yourstory.com/companies/acme-ai"]
    assert data["provider_meta"]["tavily_verification_result_diagnostics"][0]["rejection_reason"] == (
        "secondary_source_not_official"
    )


def test_discovery_records_raw_tavily_results_and_each_rejection_reason(
    discovery_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _, fixture_ids = discovery_env
    candidate_id = fixture_ids[1]
    _use_test_catalogue(
        monkeypatch,
        ("DevDock", "TypeScript API schema workspace and developer tools."),
    )
    monkeypatch.setattr(settings, "gemini_api_key", None)
    monkeypatch.setattr(settings, "tavily_api_key", "fake-tavily-key")
    monkeypatch.setattr(settings, "discovery_max_extract_urls", 0)

    def fake_tavily_search(url: str, **kwargs):
        assert url.endswith("/search")
        return _FakeResponse(
            200,
            {
                "results": [
                    {
                        "title": "DevDock Engineering Blog",
                        "url": "https://devdock.in/blog/engineering",
                        "content": "DevDock builds API developer tools for TypeScript teams.",
                    },
                    {
                        "title": "India startup funding report",
                        "url": "https://inc42.com/buzz/startup-report",
                        "content": "An editorial roundup of Indian startups.",
                    },
                    {
                        "title": "openapi-react-query | OpenAPI TypeScript",
                        "url": "https://openapi-ts.dev/openapi-react-query",
                        "content": "Install this package to query generated API types.",
                    },
                ]
            },
        )

    with patch("app.services.startup_discovery.httpx.post", side_effect=fake_tavily_search):
        response = client.post(
            f"/api/candidates/{candidate_id}/discover-startups",
            json={"force_refresh": True, "max_queries": 1},
        )

    assert response.status_code == 200
    data = response.json()
    meta = data["provider_meta"]
    assert data["gemini_configured"] is False
    assert meta["gemini_enrichment_status"] == "not_configured"
    assert meta["tavily_raw_result_count"] == 3
    assert meta["tavily_verification_raw_result_count"] == 3
    assert meta["tavily_total_raw_result_count"] == 3
    assert meta["tavily_candidate_source_hits"] == 1
    assert meta["tavily_rejected_count"] == 2
    diagnostics = meta["tavily_result_diagnostics"]
    verification_diagnostics = meta["tavily_verification_result_diagnostics"]
    assert diagnostics == []
    assert all(
        item["accepted"] or item["rejection_reason"]
        for item in verification_diagnostics
    )
    assert verification_diagnostics[0]["accepted"] is True
    assert verification_diagnostics[0]["domain"] == "devdock.in"
    assert verification_diagnostics[0]["url"] == "https://devdock.in/blog/engineering"
    assert verification_diagnostics[0]["snippet"].startswith("DevDock builds")
    assert verification_diagnostics[1]["rejection_reason"] == "secondary_source_not_official"
    assert verification_diagnostics[2]["rejection_reason"] == "software_package_or_documentation"
    assert "https://devdock.in/blog/engineering" in data["discovered_startups"][0]["source_urls"]


def test_tavily_diagnostic_classifier_explains_non_startup_sources() -> None:
    from app.services.startup_discovery import (
        _candidate_company_source_rejection_reason,
        _company_name_from_result,
        _has_company_product_evidence,
    )

    assert _candidate_company_source_rejection_reason(
        "DevDock Engineering Blog",
        "https://devdock.in/blog/engineering",
        "DevDock builds a TypeScript API schema workspace.",
    ) is None
    assert _candidate_company_source_rejection_reason(
        "Frontend Developer Jobs in Bangalore: How to Land One",
        "https://greatfrontend.com/blog/frontend-developer-jobs-in-bangalore",
        "This guide gives interview practice advice.",
    ) == "job_listing_or_career_advice"
    assert _candidate_company_source_rejection_reason(
        "Top TypeScript Development Companies in India",
        "https://gilzor.com/insights/typescript-companies",
        "Gilzor provides custom web development services to clients.",
    ) == "software_services_agency_not_startup"
    assert _candidate_company_source_rejection_reason(
        "Course: LLM Serving Stack Mastery",
        "https://runelab.ai/en/course/llm-serving",
        "The curriculum teaches FastAPI, vLLM and Kubernetes.",
    ) == "editorial_or_educational_page_without_company_evidence"
    zenteiq_source = {
        "title": "ZenteiQ: Scientific Intelligence Infrastructure",
        "url": "https://zenteiq.com",
        "content": (
            "Together, we are developing Scientific AI and foundation models "
            "that help industries design, simulate, optimize, and accelerate innovation."
        ),
    }
    assert _candidate_company_source_rejection_reason(
        zenteiq_source["title"], zenteiq_source["url"], zenteiq_source["content"]
    ) is None
    assert _has_company_product_evidence(zenteiq_source)
    assert _company_name_from_result(
        "Best Developer Tools Startups in Bangalore (2026) | Seedtable",
        "https://seedtable.com/best-developer-tools-startups-in-bangalore",
    ) is None
    assert _company_name_from_result(
        "Aditya Raj - Frontend Engineer 2 in Bengaluru",
        "https://tal.club/meet/aditya-raj",
    ) is None


def test_verification_rejects_unrelated_domain_even_with_matching_page_text(
    discovery_env,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _, fixture_ids = discovery_env
    candidate_id = fixture_ids[1]
    _use_test_catalogue(
        monkeypatch,
        ("AcmeCloud", "TypeScript API products for developer teams."),
    )
    monkeypatch.setattr(settings, "gemini_api_key", None)
    monkeypatch.setattr(settings, "tavily_api_key", "fake-tavily-key")

    def fake_tavily_search(url: str, **kwargs):
        query = kwargs["json"]["query"].lower()
        if "official website" in query:
            return _FakeResponse(
                200,
                {
                    "results": [
                        {
                            "title": "AcmeCloud Official API Product",
                            "url": "https://unrelatedco.com/products/acmecloud",
                            "content": "AcmeCloud is a company building API products for developer teams.",
                        }
                    ]
                },
            )
        return _FakeResponse(
            200,
            {
                "results": [
                    {
                        "title": "AcmeCloud raises funding | Inc42",
                        "url": "https://inc42.com/buzz/acmecloud-funding",
                        "content": "AcmeCloud builds API products for software teams.",
                    }
                ]
            },
        )

    with patch("app.services.startup_discovery.httpx.post", side_effect=fake_tavily_search):
        response = client.post(
            f"/api/candidates/{candidate_id}/discover-startups",
            json={"force_refresh": True, "max_queries": 1},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["discovered_startups"] == []
    assert data["needs_verification"][0]["name"] == "AcmeCloud"
    rejected = data["provider_meta"]["tavily_verification_result_diagnostics"][0]
    assert rejected["accepted"] is False
    assert rejected["rejection_reason"] == "official_domain_does_not_match_company_name"


@pytest.mark.parametrize(
    ("status_code", "message", "api_status"),
    [
        (401, "authentication failed", 502),
        (403, "permission denied", 502),
        (429, "rate limit or quota reached", 429),
    ],
)
def test_tavily_provider_failures_are_clear_and_not_retried(
    status_code: int,
    message: str,
    api_status: int,
) -> None:
    from app.services.startup_discovery import DiscoveryUpstreamError, _tavily_search

    post_calls = 0

    def failed_request(*args, **kwargs):
        nonlocal post_calls
        post_calls += 1
        return _FakeResponse(status_code, {"detail": "provider test error"})

    with patch("app.services.startup_discovery.httpx.post", side_effect=failed_request):
        with pytest.raises(DiscoveryUpstreamError) as error:
            _tavily_search(tavily_key="fake-key", query="test", max_results=1)
    assert error.value.status_code == api_status
    assert f"HTTP {status_code}" in error.value.message
    assert message in error.value.message
    assert post_calls == 1
