from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import sessionmaker

from app.database import build_engine, get_db, init_db
from app.fixtures.synthetic_candidates import load_synthetic_candidate_fixtures
from app.main import create_app
from app.models import CandidateProfile, CandidateProof, Founder, PublicSignal, Startup
from app.seed import seed_curated_database
from app.services.email_delivery import EmailTransportResult, get_default_email_transport
from app.services.three_why_engine import evaluate_contact_thesis


FIXED_REF_DATE = date(2026, 12, 5)


class FakeAcceptedTransport:
    def __init__(self) -> None:
        self.sent_messages: list[dict[str, str]] = []

    def send(self, *, to_email: str, subject: str, body: str) -> EmailTransportResult:
        self.sent_messages.append({"to_email": to_email, "subject": subject, "body": body})
        return EmailTransportResult(
            transport_mode="mock_smtp",
            accepted_by_smtp=True,
            status="accepted_by_smtp",
            message=(
                f"Mock SMTP accepted message for relay to {to_email}. "
                "SMTP acceptance does not guarantee final inbox delivery."
            ),
        )


class FakeRefusedTransport:
    def send(self, *, to_email: str, subject: str, body: str) -> EmailTransportResult:
        return EmailTransportResult(
            transport_mode="mock_smtp",
            accepted_by_smtp=False,
            status="smtp_recipient_refused",
            message="Mock SMTP refused recipient.",
        )


@pytest.fixture()
def m3_env(tmp_path: Path):
    db_path = tmp_path / "m3_test.db"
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
        yield client, app, SessionTesting, fixture_ids

    engine.dispose()


def test_deterministic_ranking_and_contrasting_profiles_on_same_database(m3_env) -> None:
    client, _, _, fixture_ids = m3_env
    cand_a_id, cand_b_id, cand_c_id = fixture_ids

    res_a1 = client.post(
        f"/api/candidates/{cand_a_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    )
    res_a2 = client.post(
        f"/api/candidates/{cand_a_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    )
    assert res_a1.status_code == 200
    assert res_a2.status_code == 200
    matches_a = res_a1.json()
    assert matches_a == res_a2.json()  # Reproducible with fixed reference date
    assert len(matches_a) == 25  # All 25 curated founders ranked

    res_b = client.post(
        f"/api/candidates/{cand_b_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    )
    assert res_b.status_code == 200
    matches_b = res_b.json()

    top3_a_startups = [m["startup"]["slug"] for m in matches_a[:3]]
    top3_b_startups = [m["startup"]["slug"] for m in matches_b[:3]]
    assert top3_a_startups != top3_b_startups
    assert any(s in top3_a_startups for s in ("sarvam-ai", "truefoundry", "composio", "maxim-ai", "neysa"))
    assert any(s in top3_b_startups for s in ("hoppscotch", "chatwoot", "signoz", "composio", "clearfeed", "maxim-ai"))

    # Sparse Fixture C has no concrete shipped proofs
    res_c = client.post(
        f"/api/candidates/{cand_c_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    )
    matches_c = res_c.json()
    assert all(m["research_status"] != "thesis_supported" for m in matches_c)
    assert any("NO_CONCRETE_SHIPPED_PROOF" in m["evidence_warnings"] for m in matches_c)

    # Filter ranked founders endpoint
    filtered = client.get(
        f"/api/candidates/{cand_a_id}/founders?is_explicitly_hiring=true&city=Bengaluru"
    )
    assert filtered.status_code == 200
    assert all(m["startup"]["is_explicitly_hiring"] is True for m in filtered.json())


def test_single_and_two_proof_score_normalization(m3_env) -> None:
    _, _, SessionTesting, _ = m3_env
    with SessionTesting() as db:
        startup = db.query(Startup).filter_by(slug="sarvam-ai").first()
        founder = startup.founders[0]

        cand_one = CandidateProfile(
            full_name="[Synthetic] Single Proof",
            target_industries=["AI Infrastructure & Speech"],
            stated_goals=["Build sovereign voice inference"],
            target_stages=["Series B"],
            is_synthetic_fixture=True,
        )
        db.add(cand_one)
        db.flush()
        p1 = CandidateProof(
            candidate_id=cand_one.id,
            proof_type="experience",
            title="Inference Systems Intern",
            description="Built Python PyTorch LLM TTS inference API on GPU",
            tech_tags=["python", "pytorch", "inference", "llm", "tts", "gpu", "api"],
            domain_tags=["ai-infrastructure"],
            impact_note="Cut latency by 40%.",
            evidence_status="externally_corroborated",
        )
        db.add(p1)
        db.flush()
        db.refresh(cand_one)

        thesis_one = evaluate_contact_thesis(cand_one, startup, founder, reference_date=FIXED_REF_DATE)
        matched_one = thesis_one["score_breakdown"]["why_me"]["matched_proofs"]
        assert len(matched_one) == 1
        # Normalized: single proof MUST NOT be penalized by 0.65
        assert thesis_one["why_me_score"] == pytest.approx(matched_one[0]["proof_score"], abs=0.01)

        # Add a second, lower-scoring proof -> 0.65 * top1 + 0.35 * top2
        p2 = CandidateProof(
            candidate_id=cand_one.id,
            proof_type="skill",
            title="python",
            description="Python scripting",
            tech_tags=["python"],
            evidence_status="candidate_provided",
        )
        db.add(p2)
        db.flush()
        db.refresh(cand_one)

        thesis_two = evaluate_contact_thesis(cand_one, startup, founder, reference_date=FIXED_REF_DATE)
        matched_two = thesis_two["score_breakdown"]["why_me"]["matched_proofs"]
        assert len(matched_two) == 2
        expected_two = round(0.65 * matched_two[0]["proof_score"] + 0.35 * matched_two[1]["proof_score"], 2)
        assert thesis_two["why_me_score"] == pytest.approx(expected_two, abs=0.01)


def test_missing_interests_missing_signals_undated_stale_future_and_no_double_penalty(m3_env) -> None:
    _, _, SessionTesting, _ = m3_env
    with SessionTesting() as db:
        # 1. Missing candidate interests does NOT collapse Why Me or Why Now
        startup = db.query(Startup).filter_by(slug="signoz").first()
        founder = startup.founders[0]
        cand_no_interests = CandidateProfile(
            full_name="[Synthetic] No Interests",
            target_industries=[],
            technical_interests=[],
            stated_interests=[],
            stated_goals=[],
            target_stages=[],
            is_synthetic_fixture=True,
        )
        db.add(cand_no_interests)
        db.flush()
        db.add(
            CandidateProof(
                candidate_id=cand_no_interests.id,
                proof_type="project",
                title="ClickHouse OpenTelemetry Collector",
                description="Go and TypeScript observability pipeline for ClickHouse",
                tech_tags=["go", "clickhouse", "opentelemetry", "typescript"],
                evidence_status="candidate_confirmed",
            )
        )
        db.flush()
        db.refresh(cand_no_interests)

        res_no_int = evaluate_contact_thesis(cand_no_interests, startup, founder, reference_date=FIXED_REF_DATE)
        assert "MISSING_CANDIDATE_INTERESTS" in res_no_int["evidence_warnings"]
        assert res_no_int["why_me_score"] > 50.0
        assert res_no_int["why_now_score"] > 50.0
        assert res_no_int["overall_rank_score"] > 35.0

        # 2. Hoppscotch has only an undated signal -> why_now_score == 0, does not zero-collapse Why Me
        hopp = db.query(Startup).filter_by(slug="hoppscotch").first()
        hopp_founder = hopp.founders[0]
        cand_ts = CandidateProfile(
            full_name="[Synthetic] TS Dev",
            target_industries=["Developer Tools & APIs"],
            stated_goals=["Build open-source API tools"],
            target_stages=["Seed"],
            is_synthetic_fixture=True,
        )
        db.add(cand_ts)
        db.flush()
        db.add(
            CandidateProof(
                candidate_id=cand_ts.id,
                proof_type="oss",
                title="TypeScript GraphQL Inspector",
                description="REST and GraphQL API testing CLI",
                tech_tags=["typescript", "graphql", "rest", "api"],
                evidence_status="candidate_confirmed",
            )
        )
        db.flush()
        db.refresh(cand_ts)

        res_undated = evaluate_contact_thesis(cand_ts, hopp, hopp_founder, reference_date=FIXED_REF_DATE)
        assert res_undated["why_now_score"] == 0.0
        assert "UNDATED_SIGNAL_EXCLUDED" in res_undated["evidence_warnings"]
        assert "NO_DATED_WHY_NOW_SIGNAL" in res_undated["evidence_warnings"]
        assert res_undated["why_me_score"] > 50.0
        assert res_undated["contribution_potential"] > 50.0

        # 3. Pixxel's dated signal is 2025-01-14 (>690 days before 2026-12-05) -> stale warning
        pixxel = db.query(Startup).filter_by(slug="pixxel").first()
        res_stale = evaluate_contact_thesis(cand_ts, pixxel, pixxel.founders[0], reference_date=FIXED_REF_DATE)
        assert "STALE_SIGNAL_WARNING" in res_stale["evidence_warnings"]
        assert res_stale["research_status"] == "signal_stale_warning"

        # 4. Startup with zero signals -> NO_DATED_WHY_NOW_SIGNAL, contribution_potential preserved
        no_sig_startup = Startup(
            slug="synthetic-nosig",
            name="Synthetic NoSig",
            one_liner="TypeScript API platform",
            sector="Developer Tools & APIs",
            stage="Seed",
            city="Bengaluru",
            website_url="https://signoz.io",
            tech_stack_tags=["typescript", "api"],
            problem_tags=["api-testing"],
            source_urls=["https://signoz.io"],
            evidence_status="publicly_sourced",
            review_status="pending_review",
            captured_at=FIXED_REF_DATE,
            is_synthetic_fixture=True,
        )
        db.add(no_sig_startup)
        db.flush()
        no_sig_founder = Founder(
            startup_id=no_sig_startup.id,
            slug="founder-nosig",
            full_name="Test Founder",
            role="CEO",
            bio_summary="Founder building API tools",
            source_url="https://signoz.io",
            captured_at=FIXED_REF_DATE,
            evidence_status="publicly_sourced",
            review_status="pending_review",
        )
        db.add(no_sig_founder)
        db.flush()
        db.refresh(no_sig_startup)

        res_nosig = evaluate_contact_thesis(cand_ts, no_sig_startup, no_sig_founder, reference_date=FIXED_REF_DATE)
        assert res_nosig["why_now_score"] == 0.0
        assert res_nosig["contribution_potential"] > 50.0
        penalties = res_nosig["score_breakdown"]["overall_rank"]["penalties_applied"]
        # pending_review applied ONCE even though both startup & founder are pending_review
        assert penalties["pending_source_review"] == 3.0
        assert penalties["signal_missing_or_stale"] == 8.0

        # 5. Future signal (> reference_date) is excluded; pending_review signal doesn't double-penalize
        fut_sig = PublicSignal(
            startup_id=no_sig_startup.id,
            signal_type="product_launch",
            title="Future Signal",
            summary="Dated in the future relative to reference_date.",
            source_url="https://signoz.io",
            source_published_at=date(2026, 12, 20),
            captured_at=date(2026, 12, 20),
            confidence="high",
            review_status="pending_review",
        )
        valid_pending_sig = PublicSignal(
            startup_id=no_sig_startup.id,
            signal_type="product_launch",
            title="Recent Pending Signal",
            summary="Dated 5 days before reference_date, pending review.",
            source_url="https://signoz.io",
            source_published_at=date(2026, 11, 30),
            captured_at=FIXED_REF_DATE,
            confidence="high",
            review_status="pending_review",
        )
        db.add_all([fut_sig, valid_pending_sig])
        db.flush()
        db.refresh(no_sig_startup)

        res_fut = evaluate_contact_thesis(cand_ts, no_sig_startup, no_sig_founder, reference_date=FIXED_REF_DATE)
        assert "FUTURE_SIGNAL_DATE_EXCLUDED" in res_fut["evidence_warnings"]
        assert res_fut["primary_signal_id"] == valid_pending_sig.id
        # Because primary signal already got 0.80 review multiplier, rank penalty must NOT double-charge pending_source_review
        assert "pending_source_review" not in res_fut["score_breakdown"]["overall_rank"]["penalties_applied"]

        # 6. Missing founder email must NOT alter research rank score
        rank_without_email = res_fut["overall_rank_score"]
        no_sig_founder.email = "test.founder@signoz.io"
        no_sig_founder.email_publicly_listed = True
        no_sig_founder.founder_ownership_confirmed = True
        db.flush()
        res_with_email = evaluate_contact_thesis(cand_ts, no_sig_startup, no_sig_founder, reference_date=FIXED_REF_DATE)
        assert res_with_email["overall_rank_score"] == rank_without_email


def _verify_candidate_test_email(client: TestClient, app, candidate_id: int) -> None:
    mock_transport = FakeAcceptedTransport()
    prev = app.dependency_overrides.get(get_default_email_transport)
    app.dependency_overrides[get_default_email_transport] = lambda: mock_transport
    try:
        req = client.post(f"/api/candidates/{candidate_id}/test-email/request-verification")
        assert req.status_code == 200
        assert req.json()["accepted_by_smtp"] is True
        body = mock_transport.sent_messages[-1]["body"]
        code = body.split("verification code is: ")[1].splitlines()[0].strip()
        conf = client.post(
            f"/api/candidates/{candidate_id}/test-email/confirm",
            json={"verification_code": code},
        )
        assert conf.status_code == 200
        assert conf.json()["test_email_verified"] is True
    finally:
        if prev is None:
            app.dependency_overrides.pop(get_default_email_transport, None)
        else:
            app.dependency_overrides[get_default_email_transport] = prev


def test_letter_generator_claim_auditor_rebind_and_human_review_workflow(m3_env) -> None:
    client, app, SessionTesting, fixture_ids = m3_env
    cand_a_id = fixture_ids[0]

    matches = client.post(
        f"/api/candidates/{cand_a_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()

    # Pick Smallest AI (is_explicitly_hiring = False) to test hiring-claim protection & full audit
    smallest_match = next(m for m in matches if m["startup"]["slug"] == "smallest-ai")
    thesis_id = smallest_match["thesis_id"]

    # Fetch thesis & score breakdown endpoints
    thesis_detail = client.get(f"/api/theses/{thesis_id}").json()
    assert thesis_detail["why_now_signal_ids"]
    assert thesis_detail["why_me_proof_ids"]
    breakdown = client.get(f"/api/theses/{thesis_id}/score-breakdown").json()
    assert breakdown["score_breakdown"]["reference_date"] == FIXED_REF_DATE.isoformat()

    # Regenerate thesis
    regen = client.post(f"/api/theses/{thesis_id}/regenerate", json={"reference_date": FIXED_REF_DATE.isoformat()})
    assert regen.status_code == 200

    # Generate grounded outreach letter (before test_email ownership is verified -> draft_only)
    gen_resp = client.post(f"/api/theses/{thesis_id}/letters")
    assert gen_resp.status_code == 201
    letter = gen_resp.json()
    assert len(letter["claim_bindings"]) == 4
    assert letter["flagged_claims"] == []
    assert letter["email_readiness_status"] == "draft_only"
    assert "not assuming an open role" in letter["body"].lower()
    assert all(b["attribution_status"] == "valid" for b in letter["claim_bindings"])

    letter_id = letter["id"]

    # Introduce modified metric + unsupported tech skill + hiring claim without hiring source + new unbound sentence
    tampered_body = letter["body"].replace("180ms", "12ms")
    tampered_body += " Also I mastered Rust and noticed you are hiring backend interns."
    edit_resp = client.patch(
        f"/api/letters/{letter_id}",
        json={"body": tampered_body},
    )
    assert edit_resp.status_code == 200
    edited = edit_resp.json()
    assert edited["email_readiness_status"] == "draft_only"
    assert edited["human_reviewed"] is False

    reason_codes = {f["reason_code"] for f in edited["flagged_claims"]}
    assert "MODIFIED_METRIC_OR_NUMBER" in reason_codes
    assert "UNSUPPORTED_HIRING_CLAIM" in reason_codes
    assert "UNSUPPORTED_TECH_SKILL" in reason_codes
    assert any(b["attribution_status"] == "invalidated_by_edit" for b in edited["claim_bindings"])

    # Human review sign-off must be blocked while claims are flagged/unbound
    bad_review = client.post(f"/api/letters/{letter_id}/review", json={"human_reviewed": True})
    assert bad_review.status_code == 400

    # Restore clean body + add a new factual sentence referencing candidate's ClickHouse proof, then bind it
    clean_sentences = letter["body"] + "\n\nI also processed 40,000 synthetic log events/min in staging."
    edit_clean = client.patch(f"/api/letters/{letter_id}", json={"body": clean_sentences}).json()
    assert any(f["reason_code"] == "UNBOUND_FACTUAL_SENTENCE" for f in edit_clean["flagged_claims"])

    with SessionTesting() as db:
        cand_proofs = db.query(CandidateProof).filter_by(candidate_id=cand_a_id, proof_type="experience").all()
        exp_proof_id = cand_proofs[0].id

    rebind = client.post(
        f"/api/letters/{letter_id}/bind-claim",
        json={"sentence_index": 4, "evidence_table": "candidate_proofs", "evidence_id": exp_proof_id},
    )
    assert rebind.status_code == 200
    rebind_data = rebind.json()
    assert rebind_data["all_claims_bound"] is True
    assert rebind_data["flagged_claims"] == []
    # Still blocked from SMTP test send until candidate test_email ownership is verified
    assert rebind_data["email_readiness_status"] == "draft_only"

    _verify_candidate_test_email(client, app, cand_a_id)
    readiness_verified = client.get(f"/api/letters/{letter_id}/readiness").json()
    assert readiness_verified["candidate_test_email_verified"] is True
    assert readiness_verified["email_readiness_status"] == "review_required"

    # Explicit human review advances to ready_for_candidate_test_send
    review_ok = client.post(f"/api/letters/{letter_id}/review", json={"human_reviewed": True})
    assert review_ok.status_code == 200
    assert review_ok.json()["email_readiness_status"] == "ready_for_candidate_test_send"

    readiness = client.get(f"/api/letters/{letter_id}/readiness").json()
    assert readiness["email_readiness_status"] == "ready_for_candidate_test_send"
    assert readiness["all_claims_bound"] is True
    assert readiness["human_reviewed"] is True


def test_claim_auditor_rejects_unsupported_contextual_additions_with_unchanged_numbers(m3_env) -> None:
    client, _, _, fixture_ids = m3_env
    cand_a_id = fixture_ids[0]
    matches = client.post(
        f"/api/candidates/{cand_a_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()
    thesis_id = matches[0]["thesis_id"]
    letter = client.post(f"/api/theses/{thesis_id}/letters").json()
    letter_id = letter["id"]

    # Keep 420ms and 180ms IDENTICAL, but sneak in unsupported environment/latency category qualifiers
    sneaky_body = letter["body"].replace(
        "reduced response latency from 420ms to 180ms in local test runs.",
        "reduced p99 ttfb latency from 420ms to 180ms in production at enterprise scale.",
    )
    edited = client.patch(f"/api/letters/{letter_id}", json={"body": sneaky_body}).json()
    assert edited["email_readiness_status"] == "draft_only"
    contextual_flags = [
        f for f in edited["flagged_claims"] if f["reason_code"] == "UNSUPPORTED_CONTEXTUAL_ADDITION"
    ]
    assert len(contextual_flags) == 1
    msg = contextual_flags[0]["message"].lower()
    assert "production" in msg
    assert "p99" in msg
    assert "enterprise" in msg


def test_candidate_only_test_send_safety_mock_transport_and_export(m3_env) -> None:
    client, app, SessionTesting, fixture_ids = m3_env
    cand_a_id = fixture_ids[0]

    matches = client.post(
        f"/api/candidates/{cand_a_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()
    thesis_id = matches[0]["thesis_id"]

    # Give a founder an explicit email in test DB to verify founder-destination rejection
    with SessionTesting() as db:
        founder = db.get(Founder, matches[0]["founder"]["id"])
        founder.email = "founder.direct@sarvam.ai"
        founder.email_publicly_listed = True
        founder.founder_ownership_confirmed = True
        db.commit()

    # Candidate cannot set test_email to a founder address
    r_set_founder = client.patch(
        f"/api/candidates/{cand_a_id}/preferences",
        json={"test_email": "founder.direct@sarvam.ai"},
    )
    assert r_set_founder.status_code == 403

    letter = client.post(f"/api/theses/{thesis_id}/letters").json()
    letter_id = letter["id"]
    client.post(f"/api/letters/{letter_id}/review", json={"human_reviewed": True})

    # 1. Unverified test_email blocks test-send while local preview & Copy/Export remain available
    r_unverified = client.post(
        f"/api/letters/{letter_id}/test-send",
        json={"destination_email": "candidate-test-a@example.invalid"},
    )
    assert r_unverified.status_code == 403
    assert "not verified" in r_unverified.json()["detail"].lower()

    preview = client.get(f"/api/letters/{letter_id}")
    assert preview.status_code == 200
    export_resp = client.post(f"/api/letters/{letter_id}/export", json={"mode": "copy"})
    assert export_resp.status_code == 200
    assert "[C1]" in export_resp.json()["citations_text"]

    # 2. Unconfigured SMTP cannot falsely confirm test-email ownership
    req_unconf = client.post(f"/api/candidates/{cand_a_id}/test-email/request-verification")
    assert req_unconf.status_code == 200
    assert req_unconf.json()["accepted_by_smtp"] is False
    assert req_unconf.json()["test_email_verified"] is False

    # Wrong code rejected
    bad_confirm = client.post(
        f"/api/candidates/{cand_a_id}/test-email/confirm",
        json={"verification_code": "WRONGCODE"},
    )
    assert bad_confirm.status_code == 400

    # Complete verification via mock SMTP challenge
    _verify_candidate_test_email(client, app, cand_a_id)

    # Changing test_email resets ownership verification
    changed = client.patch(
        f"/api/candidates/{cand_a_id}/preferences",
        json={"test_email": "candidate-test-a-new@example.invalid"},
    )
    assert changed.status_code == 200
    assert changed.json()["test_email_verified"] is False
    # Restore & verify candidate-test-a@example.invalid
    client.patch(
        f"/api/candidates/{cand_a_id}/preferences",
        json={"test_email": "candidate-test-a@example.invalid"},
    )
    _verify_candidate_test_email(client, app, cand_a_id)

    # 3. Reject founder address on test-send
    r_founder = client.post(
        f"/api/letters/{letter_id}/test-send",
        json={"destination_email": "founder.direct@sarvam.ai"},
    )
    assert r_founder.status_code == 403
    assert "Founder-directed sending is disabled" in r_founder.json()["detail"]

    # 4. Reject arbitrary non-candidate email
    r_other = client.post(
        f"/api/letters/{letter_id}/test-send",
        json={"destination_email": "random.thirdparty@example.invalid"},
    )
    assert r_other.status_code == 403

    # 5. Default SMTP unconfigured: must NOT claim accepted_by_smtp or delivery
    r_unconfigured = client.post(
        f"/api/letters/{letter_id}/test-send",
        json={"destination_email": "candidate-test-a@example.invalid"},
    )
    assert r_unconfigured.status_code == 200
    unconf_data = r_unconfigured.json()
    assert unconf_data["accepted_by_smtp"] is False
    assert unconf_data["status"] == "test_delivery_unavailable"

    # 6. Mock transport refusal must report accepted_by_smtp=False
    app.dependency_overrides[get_default_email_transport] = lambda: FakeRefusedTransport()
    r_refused = client.post(
        f"/api/letters/{letter_id}/test-send",
        json={"destination_email": "candidate-test-a@example.invalid"},
    )
    assert r_refused.status_code == 200
    assert r_refused.json()["accepted_by_smtp"] is False
    assert r_refused.json()["status"] == "smtp_recipient_refused"

    # 7. Mock transport acceptance reports accepted_by_smtp=True (never "delivered")
    mock_ok = FakeAcceptedTransport()
    app.dependency_overrides[get_default_email_transport] = lambda: mock_ok
    r_ok = client.post(
        f"/api/letters/{letter_id}/test-send",
        json={"destination_email": "candidate-test-a@example.invalid"},
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["accepted_by_smtp"] is True
    assert r_ok.json()["status"] == "accepted_by_smtp"
    assert "does not guarantee final inbox delivery" in r_ok.json()["message"]
    assert len(mock_ok.sent_messages) == 1
    assert mock_ok.sent_messages[0]["to_email"] == "candidate-test-a@example.invalid"

    # 8. Relationship log recorded events + allows logging reply/coffee chat
    ev_resp = client.post(
        f"/api/theses/{thesis_id}/events",
        json={"event_type": "coffee_chat_scheduled", "notes": "15-min intro scheduled", "is_synthetic_fixture": True},
    )
    assert ev_resp.status_code == 201
    log_resp = client.get(f"/api/candidates/{cand_a_id}/log")
    assert log_resp.status_code == 200
    event_types = [e["event_type"] for e in log_resp.json()]
    assert "test_email_accepted_by_smtp" in event_types
    assert "test_delivery_unavailable" in event_types
    assert "draft_copied" in event_types
    assert "coffee_chat_scheduled" in event_types


def test_sarvam_source_precision_recalculated_ranking_and_natural_prose(m3_env) -> None:
    client, _, _, fixture_ids = m3_env
    cand_a_id = fixture_ids[0]

    startups = client.get("/api/startups").json()
    sarvam = next(s for s in startups if s["slug"] == "sarvam-ai")
    assert sarvam["careers_url"] == "https://www.sarvam.ai/careers"
    assert sarvam["hiring_source_url"] == "https://jobs.ashbyhq.com/sarvam/f46a00ea-a25b-478d-92b9-7a2deb129f5b"
    assert sarvam["hiring_captured_at"] == "2026-12-06"
    assert sarvam["is_explicitly_hiring"] is True
    assert sarvam["listed_hiring_roles"] == ["Backend Engineer - API Team (Bengaluru)"]
    assert sarvam["hiring_role_records"][0]["source_url"] == (
        "https://jobs.ashbyhq.com/sarvam/f46a00ea-a25b-478d-92b9-7a2deb129f5b"
    )
    assert sarvam["hiring_role_records"][0]["captured_at"] == "2026-12-06"

    for founder in sarvam["founders"]:
        assert founder["source_url"] == "https://www.sarvam.ai/about-us"

    token_sig = next(s for s in sarvam["signals"] if "Token Factory" in s["title"])
    assert token_sig["source_url"] == "https://www.sarvam.ai/blogs/sarvam-token-factory"
    assert token_sig["source_published_at"] == "2026-11-07"

    hiring_sig = next(s for s in sarvam["signals"] if s["is_hiring_signal"])
    assert hiring_sig["source_url"] == "https://jobs.ashbyhq.com/sarvam/f46a00ea-a25b-478d-92b9-7a2deb129f5b"
    assert hiring_sig["captured_at"] == "2026-12-06"
    assert hiring_sig["source_published_at"] is None

    # Verify recalculated Why Now & Overall Rank for 2026-11-07 relative to 2026-12-05 (28 days old)
    matches = client.post(
        f"/api/candidates/{cand_a_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()
    sarvam_match = next(m for m in matches if m["startup"]["slug"] == "sarvam-ai")
    expected_why_now = round(100.0 * (2.0 ** (-28.0 / 45.0)), 2)
    assert sarvam_match["why_now_score"] == pytest.approx(expected_why_now, abs=0.01)
    assert sarvam_match["overall_rank_score"] == pytest.approx(
        round(0.30 * sarvam_match["why_them_score"] + 0.45 * sarvam_match["why_me_score"] + 0.25 * expected_why_now, 2),
        abs=0.01,
    )

    # Verify generated email bindings & natural language (no raw slug lists)
    letter = client.post(f"/api/theses/{sarvam_match['thesis_id']}/letters").json()
    assert "ai-infrastructure-speech" not in letter["body"]
    assert "2026-11-07" in letter["body"]
    assert letter["flagged_claims"] == []
    bindings_by_id = {b["claim_id"]: b for b in letter["claim_bindings"]}
    assert bindings_by_id["C1"]["bound_snapshot"]["source_url"] == "https://www.sarvam.ai/blogs/sarvam-token-factory"
    assert bindings_by_id["C1"]["bound_snapshot"]["source_published_at"] == "2026-11-07"
    assert bindings_by_id["C2"]["bound_snapshot"]["source_url"] == "https://www.sarvam.ai/about-us"
    assert bindings_by_id["C4"]["bound_snapshot"]["hiring_source_url"] == (
        "https://jobs.ashbyhq.com/sarvam/f46a00ea-a25b-478d-92b9-7a2deb129f5b"
    )
    assert bindings_by_id["C4"]["bound_snapshot"]["hiring_captured_at"] == "2026-12-06"


def test_otp_hashing_expiry_one_time_use_and_rate_limiting(m3_env) -> None:
    client, app, SessionTesting, fixture_ids = m3_env
    cand_a_id = fixture_ids[0]

    mock_transport = FakeAcceptedTransport()
    app.dependency_overrides[get_default_email_transport] = lambda: mock_transport

    # 1. Request OTP: stored hashed in DB, plaintext NOT in DB or API response
    req1 = client.post(f"/api/candidates/{cand_a_id}/test-email/request-verification")
    assert req1.status_code == 200
    body1 = mock_transport.sent_messages[-1]["body"]
    code1 = body1.split("verification code is: ")[1].splitlines()[0].strip()
    assert code1 not in req1.text

    with SessionTesting() as db:
        prof = db.get(CandidateProfile, cand_a_id)
        assert prof.test_email_verification_hash is not None
        assert "$" in prof.test_email_verification_hash
        assert code1 not in prof.test_email_verification_hash
        # Force expiry into the past to verify deterministic expiry check
        prof.test_email_verification_expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()

    expired_resp = client.post(
        f"/api/candidates/{cand_a_id}/test-email/confirm",
        json={"verification_code": code1},
    )
    assert expired_resp.status_code == 400
    assert "expired" in expired_resp.json()["detail"].lower()

    # 2. Request second OTP and confirm once -> one-time use blocks replay
    req2 = client.post(f"/api/candidates/{cand_a_id}/test-email/request-verification")
    assert req2.status_code == 200
    code2 = mock_transport.sent_messages[-1]["body"].split("verification code is: ")[1].splitlines()[0].strip()

    ok_resp = client.post(
        f"/api/candidates/{cand_a_id}/test-email/confirm",
        json={"verification_code": code2},
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["test_email_verified"] is True

    replay_resp = client.post(
        f"/api/candidates/{cand_a_id}/test-email/confirm",
        json={"verification_code": code2},
    )
    assert replay_resp.status_code == 400

    # 3. Request third OTP and exceed max verify attempts (5) -> 429 & invalidates code
    req3 = client.post(f"/api/candidates/{cand_a_id}/test-email/request-verification")
    assert req3.status_code == 200
    code3 = mock_transport.sent_messages[-1]["body"].split("verification code is: ")[1].splitlines()[0].strip()

    for _ in range(4):
        bad = client.post(
            f"/api/candidates/{cand_a_id}/test-email/confirm",
            json={"verification_code": "BAD00000"},
        )
        assert bad.status_code == 400
    fifth_bad = client.post(
        f"/api/candidates/{cand_a_id}/test-email/confirm",
        json={"verification_code": "BAD00000"},
    )
    assert fifth_bad.status_code == 429

    # Even the real code3 is now invalidated after lockout
    after_lockout = client.post(
        f"/api/candidates/{cand_a_id}/test-email/confirm",
        json={"verification_code": code3},
    )
    assert after_lockout.status_code == 400

    # 4. 4th OTP request within the 15-min window hits request rate limit (429)
    req4 = client.post(f"/api/candidates/{cand_a_id}/test-email/request-verification")
    assert req4.status_code == 429


def test_list_and_delete_candidate_letters(m3_env) -> None:
    client, _app, _SessionTesting, fixture_ids = m3_env
    cand_a_id = fixture_ids[0]
    matches = client.post(
        f"/api/candidates/{cand_a_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()
    thesis_id = matches[0]["thesis_id"]

    older = client.post(f"/api/theses/{thesis_id}/letters").json()
    newer = client.post(f"/api/theses/{thesis_id}/letters").json()

    listed = client.get(f"/api/candidates/{cand_a_id}/letters")
    assert listed.status_code == 200
    rows = listed.json()
    assert [r["id"] for r in rows[:2]] == [newer["id"], older["id"]]

    deleted = client.delete(f"/api/letters/{older['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/letters/{older['id']}").status_code == 404
    remaining_ids = [r["id"] for r in client.get(f"/api/candidates/{cand_a_id}/letters").json()]
    assert newer["id"] in remaining_ids
    assert older["id"] not in remaining_ids


def test_dynamic_differentiation_across_two_distinct_profiles(m3_env) -> None:
    """Two candidates with genuinely different resumes/skills must receive meaningfully different rankings and drafts."""
    client, _app, _SessionTesting, fixture_ids = m3_env
    ai_cand_id, ts_cand_id = fixture_ids[0], fixture_ids[1]

    ai_matches = client.post(
        f"/api/candidates/{ai_cand_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()
    ts_matches = client.post(
        f"/api/candidates/{ts_cand_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()

    ai_top_slugs = [m["startup"]["slug"] for m in ai_matches[:5]]
    ts_top_slugs = [m["startup"]["slug"] for m in ts_matches[:5]]
    assert ai_top_slugs != ts_top_slugs

    ai_sarvam = next(m for m in ai_matches if m["startup"]["slug"] == "sarvam-ai")
    ts_sarvam = next(m for m in ts_matches if m["startup"]["slug"] == "sarvam-ai")
    assert ai_sarvam["overall_rank_score"] > ts_sarvam["overall_rank_score"]

    ai_hopp = next(m for m in ai_matches if m["startup"]["slug"] == "hoppscotch")
    ts_hopp = next(m for m in ts_matches if m["startup"]["slug"] == "hoppscotch")
    assert ts_hopp["overall_rank_score"] > ai_hopp["overall_rank_score"]


def test_batch_multi_company_outreach_and_truzelo_verification(m3_env, monkeypatch) -> None:
    import httpx
    from app.config import settings
    from app.services.truzelo_client import verify_email_with_truzelo

    client, _app, SessionTesting, fixture_ids = m3_env
    cand_a_id = fixture_ids[0]
    matches = client.post(
        f"/api/candidates/{cand_a_id}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()

    # Pick 2 distinct startups for batch outreach
    seen_startups: set[int] = set()
    chosen_theses: list[int] = []
    for m in matches:
        if m["startup"]["id"] not in seen_startups:
            seen_startups.add(m["startup"]["id"])
            chosen_theses.append(m["thesis_id"])
        if len(chosen_theses) == 2:
            break

    batch_resp = client.post(
        f"/api/candidates/{cand_a_id}/letters/batch",
        json={"thesis_ids": chosen_theses},
    )
    assert batch_resp.status_code == 201
    drafts = batch_resp.json()
    assert len(drafts) == 2
    assert drafts[0]["subject"] != drafts[1]["subject"]
    assert drafts[0]["body"] != drafts[1]["body"]
    assert drafts[0]["sender_email"] == "aarav.kulkarni.fixture@example.invalid"

    # Patch composer sender_email & recipient_email individually
    patch_resp = client.patch(
        f"/api/letters/{drafts[0]['id']}",
        json={"sender_email": "custom.sender@example.invalid", "recipient_email": "edited@example.invalid"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["sender_email"] == "custom.sender@example.invalid"
    assert patch_resp.json()["recipient_email"] == "edited@example.invalid"

    # Truzelo verification client maps safe vs catch_all honestly (never labels catch_all as Safe)
    def _mock_handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("authorization") == "Bearer test_secret_key"
        import json as _json
        email = _json.loads(request.content.decode("utf-8"))["email"]
        if email == "abhishek@truefoundry.com":
            return httpx.Response(200, json={"email": email, "status": "safe", "score": 99, "sendable": "yes", "catchAll": False, "reason": "Mailbox accepts mail."})
        return httpx.Response(200, json={"email": email, "status": "catch_all", "score": 68, "sendable": "risky", "catchAll": True, "reason": "Domain accepts all addresses."})

    with httpx.Client(transport=httpx.MockTransport(_mock_handler)) as mock_http:
        safe_res = verify_email_with_truzelo("abhishek@truefoundry.com", api_key="test_secret_key", client=mock_http)
        assert safe_res.verification_status == "safe"
        assert safe_res.deliverability_checked == "mx_valid"
        catch_res = verify_email_with_truzelo("karan@composio.dev", api_key="test_secret_key", client=mock_http)
        assert catch_res.verification_status == "catch_all"
        assert catch_res.deliverability_checked == "smtp_inconclusive"

    # Endpoint refuses to verify missing / non-public founder emails (400)
    with SessionTesting() as db:
        from sqlalchemy import select
        from app.models import Founder
        no_email_founder = db.scalar(select(Founder).where(Founder.email.is_(None)))
        assert no_email_founder is not None
        no_email_id = no_email_founder.id
        with_email_founder = db.scalar(select(Founder).where(Founder.email == "abhishek@truefoundry.com"))
        with_email_id = with_email_founder.id

    monkeypatch.setattr(settings, "truzelo_api_key", "test_secret_key")
    err_resp = client.post(f"/api/founders/{no_email_id}/verify-email")
    assert err_resp.status_code == 400
    assert "no discovered founder email" in err_resp.json()["detail"].lower()

    # Endpoint persists Truzelo result cleanly when mocked
    def _mock_truzelo_call(email: str):
        return safe_res

    monkeypatch.setattr("app.api.intelligence.verify_email_with_truzelo", _mock_truzelo_call)
    ok_verify = client.post(f"/api/founders/{with_email_id}/verify-email")
    assert ok_verify.status_code == 200
    assert ok_verify.json()["email_verification_status"] == "safe"
    assert ok_verify.json()["email_verification_score"] == 99


def test_public_source_email_discovery_rules_and_endpoint(m3_env, monkeypatch) -> None:
    import httpx
    from app.config import settings
    from app.models import Founder, Startup

    client, _app, SessionTesting, _fixture_ids = m3_env
    with SessionTesting() as db:
        from sqlalchemy import select
        sarvam_founder = db.scalar(select(Founder).where(Founder.email.is_(None)))
        assert sarvam_founder is not None
        assert sarvam_founder.email_discovery_status == "not_searched"
        f_id = sarvam_founder.id
        f_name = sarvam_founder.full_name
        first_token = f_name.replace("Dr.", "").strip().split()[0].lower()

    # Mock HTTP transport so unit test verifies filtering (generic addresses ignored, founder match accepted)
    def _fake_public_web(request: httpx.Request) -> httpx.Response:
        if "about-us" in str(request.url):
            return httpx.Response(
                200,
                headers={"content-type": "text/html"},
                text=f"<html>Contact support@examplecompany.in or {first_token}@sarvam.ai</html>",
            )
        return httpx.Response(404)

    monkeypatch.setattr(settings, "apollo_api_key", None)
    original_client_cls = httpx.Client

    def _patched_discovery(founder: Founder, startup: Startup, **kwargs):
        from app.services.email_discovery import discover_founder_public_email as _real_fn
        with original_client_cls(transport=httpx.MockTransport(_fake_public_web)) as mock_http:
            return _real_fn(founder, startup, http_client=mock_http)

    monkeypatch.setattr("app.api.intelligence.discover_founder_public_email", _patched_discovery)
    disc = client.post(f"/api/founders/{f_id}/discover-email")
    assert disc.status_code == 200
    body = disc.json()
    assert body["email_discovery_status"] == "found"
    assert body["email"] == f"{first_token}@sarvam.ai"
    assert body["email_discovery_provider"] == "public_web_discovery"


def test_apollo_payload_email_only_and_status_classification() -> None:
    import json as _json
    import httpx
    from app.models import Founder, Startup
    from app.services.email_discovery import (
        discover_email_with_apollo,
        reset_apollo_circuit_breaker,
    )

    reset_apollo_circuit_breaker()
    founder = Founder(full_name="Soham Ganatra", role="Co-Founder & CEO", bio_summary="CEO", source_url="https://composio.dev", captured_at=FIXED_REF_DATE)
    startup = Startup(name="Composio", slug="composio", one_liner="Agent tools", sector="AI", stage="Seed", city="Bengaluru", website_url="https://composio.dev", captured_at=FIXED_REF_DATE)

    captured_payload: dict = {}
    call_count = 0

    def _restricted_handler(request: httpx.Request) -> httpx.Response:
        nonlocal captured_payload, call_count
        call_count += 1
        assert request.headers.get("x-api-key") == "dummy_apollo_key"
        captured_payload = _json.loads(request.content.decode("utf-8"))
        return httpx.Response(403, json={"error": "The api/v1/people/match API is not included in your Free plan."})

    with httpx.Client(transport=httpx.MockTransport(_restricted_handler)) as mock_http:
        # Disabled by default -> zero HTTP calls made
        disabled_res, disabled_msg = discover_email_with_apollo(founder, startup, api_key="dummy_apollo_key", client=mock_http)
        assert disabled_res is None and disabled_msg is None
        assert call_count == 0

        # When explicitly enabled -> sends email-only payload and records 403 circuit breaker
        res, err_msg = discover_email_with_apollo(founder, startup, api_key="dummy_apollo_key", client=mock_http, enabled=True)
        assert res is None
        assert err_msg is not None and "permission restricted" in err_msg.lower()
        assert call_count == 1
        assert captured_payload == {
            "first_name": "Soham",
            "last_name": "Ganatra",
            "domain": "composio.dev",
            "reveal_personal_emails": False,
            "reveal_phone_number": False,
        }

        # Second call does not retry the known 403 restriction
        res2, err_msg2 = discover_email_with_apollo(founder, startup, api_key="dummy_apollo_key", client=mock_http, enabled=True)
        assert res2 is None and err_msg2 == err_msg
        assert call_count == 1
    reset_apollo_circuit_breaker()


def test_email_prioritization_startup_diversity_and_profile_differentiation(m3_env) -> None:
    client, _app, _SessionTesting, fixture_ids = m3_env
    cand_ai, cand_ts = fixture_ids[0], fixture_ids[1]

    ai_matches = client.post(
        f"/api/candidates/{cand_ai}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()
    ts_matches = client.post(
        f"/api/candidates/{cand_ts}/matches/calculate",
        json={"reference_date": FIXED_REF_DATE.isoformat()},
    ).json()

    # 1. Startups with discovered emails rank before startups without discovered emails
    first_no_email_idx = next(
        i for i, m in enumerate(ai_matches) if not m["startup_email_available"]
    )
    assert all(m["startup_email_available"] for m in ai_matches[:first_no_email_idx])
    assert len(ai_matches) == 25  # Startups without emails appear lower, never hidden

    # 2. Startup diversity: top slots represent distinct companies before repeating a second founder
    top_actionable_startups = [m["startup"]["slug"] for m in ai_matches[:5]]
    assert len(set(top_actionable_startups)) == 5

    # 3. Safe verification preference: TrueFoundry's Safe founder leads TrueFoundry ahead of Catch-all peers when relevant,
    #    while Profile B (Frontend/TS) still ranks Maxim AI / Composio ahead of TrueFoundry based on candidate relevance
    assert ai_matches[0]["startup"]["slug"] == "truefoundry"
    assert ai_matches[0]["email_actionability_label"] == "Email verified safe"
    assert ts_matches[0]["startup"]["slug"] != "truefoundry"
    assert [m["startup"]["slug"] for m in ai_matches[:4]] != [m["startup"]["slug"] for m in ts_matches[:4]]
