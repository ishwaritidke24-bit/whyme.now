from email.message import EmailMessage
import smtplib
from typing import Any, Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import ContactThesis, Founder, OutreachLetter, RelationshipEvent
from app.services.claim_auditor import audit_letter_in_memory


class EmailTransportResult:
    def __init__(
        self,
        *,
        transport_mode: str,
        delivered: bool,
        status: str,
        message: str,
    ) -> None:
        self.transport_mode = transport_mode
        self.delivered = delivered
        self.status = status
        self.message = message


class EmailTransport(Protocol):
    def send(self, *, to_email: str, subject: str, body: str) -> EmailTransportResult:
        ...


class SMTPEmailTransport:
    """Real SMTP transport that reports delivered=True ONLY when SMTP accepts the recipient."""

    def send(self, *, to_email: str, subject: str, body: str) -> EmailTransportResult:
        if not settings.smtp_host:
            return EmailTransportResult(
                transport_mode="unconfigured",
                delivered=False,
                status="test_delivery_unavailable",
                message=(
                    "SMTP transport is not configured. Use Copy/Export Draft to review locally; "
                    "no email was delivered."
                ),
            )

        from_addr = settings.smtp_from_email or settings.smtp_username or to_email
        msg = EmailMessage()
        msg["Subject"] = f"[WHYME.NOW Candidate Test] {subject}"
        msg["From"] = from_addr
        msg["To"] = to_email
        msg.set_content(body)

        try:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as client:
                if settings.smtp_use_tls:
                    client.starttls()
                if settings.smtp_username and settings.smtp_password:
                    client.login(settings.smtp_username, settings.smtp_password)
                refused = client.send_message(msg)
                if refused:
                    return EmailTransportResult(
                        transport_mode="smtp",
                        delivered=False,
                        status="smtp_recipient_refused",
                        message=f"SMTP server refused recipient: {list(refused.keys())}.",
                    )
            return EmailTransportResult(
                transport_mode="smtp",
                delivered=True,
                status="accepted_by_smtp",
                message=f"SMTP transport confirmed acceptance for candidate test email {to_email}.",
            )
        except Exception as exc:
            return EmailTransportResult(
                transport_mode="smtp",
                delivered=False,
                status="smtp_delivery_failed",
                message=f"SMTP transport failed before delivery confirmation: {exc}",
            )


def get_default_email_transport() -> EmailTransport:
    return SMTPEmailTransport()


class TestSendPolicyError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def send_candidate_test_email(
    db: Session,
    letter: OutreachLetter,
    thesis: ContactThesis,
    destination_email: str,
    transport: EmailTransport,
) -> dict[str, Any]:
    """
    Strictly enforce candidate-only test sending:
      1. Founder-directed sending is strictly forbidden.
      2. Destination must exactly match candidate_profile.test_email.
      3. Email readiness must be ready_for_candidate_test_send (audit clean + human reviewed).
      4. Never reports delivered=True unless transport actually confirms acceptance.
    """
    candidate = thesis.candidate
    norm_dest = destination_email.strip().lower()

    # Reject any destination matching a curated founder email
    founder_emails = {
        e.strip().lower()
        for e in db.scalars(select(Founder.email).where(Founder.email.is_not(None))).all()
        if e
    }
    if norm_dest in founder_emails:
        raise TestSendPolicyError(
            "Founder-directed sending is disabled. Destination matches a founder record and is blocked.",
            status_code=403,
        )

    if not candidate.test_email:
        raise TestSendPolicyError(
            "No candidate-owned test_email is configured on this profile. Set test_email in Identity Lab first.",
            status_code=400,
        )

    if norm_dest != candidate.test_email.strip().lower():
        raise TestSendPolicyError(
            f"Candidate-only enforcement: destination {norm_dest!r} does not match configured candidate test_email {candidate.test_email!r}.",
            status_code=403,
        )

    audit = audit_letter_in_memory(db, letter, thesis)
    letter.claim_bindings = audit["claim_bindings"]
    letter.flagged_claims = audit["flagged_claims"]
    letter.email_readiness_status = audit["email_readiness_status"]

    if audit["email_readiness_status"] != "ready_for_candidate_test_send":
        raise TestSendPolicyError(
            f"Letter is not ready for candidate test send ({audit['email_readiness_status']}): "
            + "; ".join(audit["readiness_blockers"]),
            status_code=400,
        )

    result = transport.send(to_email=norm_dest, subject=letter.subject, body=letter.body)

    event_type = "test_email_accepted" if result.delivered else "test_delivery_unavailable"
    event = RelationshipEvent(
        thesis_id=thesis.id,
        letter_id=letter.id,
        event_type=event_type,
        notes=result.message,
        metadata_json={
            "destination_email": norm_dest,
            "transport_mode": result.transport_mode,
            "delivered": result.delivered,
            "status": result.status,
        },
        is_synthetic_fixture=candidate.is_synthetic_fixture,
    )
    db.add(event)
    db.commit()
    db.refresh(event)

    return {
        "letter_id": letter.id,
        "destination_email": norm_dest,
        "transport_mode": result.transport_mode,
        "delivered": result.delivered,
        "status": result.status,
        "message": result.message,
        "event_id": event.id,
    }


def export_letter_draft(
    db: Session,
    letter: OutreachLetter,
    thesis: ContactThesis,
    mode: str = "copy",
) -> dict[str, Any]:
    """
    Separate copy/export pathway from sending. Never records delivery; logs copy/export event
    alongside exact readiness warnings and citation ledger.
    """
    audit = audit_letter_in_memory(db, letter, thesis)
    letter.claim_bindings = audit["claim_bindings"]
    letter.flagged_claims = audit["flagged_claims"]
    letter.email_readiness_status = audit["email_readiness_status"]

    citation_lines: list[str] = []
    for b in letter.claim_bindings:
        citation_lines.append(
            f"[{b.get('claim_id')}] ({b.get('attribution_status')}) "
            f"{b.get('evidence_table')}#{b.get('evidence_id')} "
            f"[{b.get('evidence_classification')}] -> {b.get('text_span')}"
        )
    citations_text = "\n".join(citation_lines)

    event_type = "draft_copied" if mode == "copy" else "draft_exported"
    event = RelationshipEvent(
        thesis_id=thesis.id,
        letter_id=letter.id,
        event_type=event_type,
        notes=f"Draft exported via {mode} (readiness: {letter.email_readiness_status}). No email was sent.",
        metadata_json={
            "mode": mode,
            "email_readiness_status": letter.email_readiness_status,
            "readiness_blockers": audit["readiness_blockers"],
        },
        is_synthetic_fixture=thesis.candidate.is_synthetic_fixture,
    )
    db.add(event)
    db.commit()
    db.refresh(event)

    return {
        "letter_id": letter.id,
        "mode": mode,
        "recommended_channel": letter.recommended_channel,
        "email_readiness_status": letter.email_readiness_status,
        "readiness_warnings": audit["readiness_blockers"],
        "subject": letter.subject,
        "body": letter.body,
        "citations_text": citations_text,
        "event_id": event.id,
    }
