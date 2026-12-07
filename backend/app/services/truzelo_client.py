from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

import httpx

from app.config import settings


TRUZELO_SAFE = "safe"
TRUZELO_CATCH_ALL = "catch_all"
TRUZELO_RISKY = "risky"
TRUZELO_INVALID = "invalid"
TRUZELO_UNKNOWN = "unknown"
TRUZELO_NOT_FOUND = "not_found"


class TruzeloConfigurationError(RuntimeError):
    """Raised when TRUZELO_API_KEY is missing or verification cannot be executed."""


class TruzeloApiError(RuntimeError):
    """Raised when Truzelo returns an unexpected API error or network failure."""


@dataclass
class TruzeloVerifyResult:
    email: str
    verification_status: str  # safe | catch_all | risky | invalid | unknown
    deliverability_checked: str  # mx_valid | smtp_inconclusive | invalid | none
    score: Optional[int]
    sendable: str
    catch_all: bool
    reason: str
    checked_at: datetime


def map_deliverability_to_verification_status(
    email: Optional[str],
    deliverability_checked: str,
) -> str:
    """Map legacy DB deliverability codes into honest user-facing verification labels."""
    if not email or not email.strip():
        return TRUZELO_NOT_FOUND
    if deliverability_checked == "mx_valid":
        return TRUZELO_SAFE
    if deliverability_checked == "smtp_inconclusive":
        return TRUZELO_CATCH_ALL
    if deliverability_checked == "invalid":
        return TRUZELO_INVALID
    return TRUZELO_UNKNOWN


def normalize_truzelo_payload(email: str, data: dict) -> TruzeloVerifyResult:
    """
    Normalize Truzelo /api/verify JSON into honest non-inflated verification status.
    Catch-all domains are NEVER promoted to Safe or Verified.
    """
    raw_status = str(data.get("status") or "unknown").strip().lower()
    is_catch_all = bool(data.get("catchAll") or data.get("is_catch_all") or raw_status == "catch_all")
    raw_score = data.get("score") if data.get("score") is not None else data.get("overall_score")
    score = int(raw_score) if isinstance(raw_score, (int, float)) else None
    sendable = str(data.get("sendable") or ("yes" if raw_status == "safe" else "unknown")).lower()
    reason = str(data.get("reason") or "").strip()[:290]

    if is_catch_all:
        status = TRUZELO_CATCH_ALL
        deliverability = "smtp_inconclusive"
        if not reason:
            reason = "Domain accepts all addresses (catch-all); individual mailbox cannot be confirmed."
    elif raw_status == "safe" and sendable == "yes":
        status = TRUZELO_SAFE
        deliverability = "mx_valid"
        if not reason:
            reason = "Mailbox exists and accepts mail."
    elif raw_status in {"invalid", "disabled", "disposable", "spamtrap"}:
        status = TRUZELO_INVALID
        deliverability = "invalid"
        if not reason:
            reason = f"Address classified as {raw_status}."
    elif raw_status in {"risky", "role", "inbox_full"}:
        status = TRUZELO_RISKY
        deliverability = "smtp_inconclusive"
        if not reason:
            reason = f"Address classified as {raw_status}."
    else:
        status = TRUZELO_UNKNOWN
        deliverability = "none"
        if not reason:
            reason = "Verification returned inconclusive status."

    checked_at = datetime.now(timezone.utc)
    raw_checked = data.get("checked_at")
    if isinstance(raw_checked, str) and raw_checked:
        try:
            checked_at = datetime.fromisoformat(raw_checked.replace("Z", "+00:00"))
        except ValueError:
            pass

    return TruzeloVerifyResult(
        email=email,
        verification_status=status,
        deliverability_checked=deliverability,
        score=score,
        sendable=sendable,
        catch_all=is_catch_all,
        reason=reason,
        checked_at=checked_at,
    )


def verify_email_with_truzelo(
    email: str,
    *,
    mode: str = "quick",
    api_key: Optional[str] = None,
    base_url: Optional[str] = None,
    client: Optional[httpx.Client] = None,
) -> TruzeloVerifyResult:
    """
    Verify an already-discovered public founder email using Truzelo POST /api/verify.
    Uses Authorization: Bearer header so credentials never appear in URLs or logs.
    """
    token = (api_key if api_key is not None else settings.truzelo_api_key) or ""
    token = token.strip()
    if not token:
        raise TruzeloConfigurationError(
            "TRUZELO_API_KEY is not configured in the server environment."
        )

    target_base = (base_url or settings.truzelo_base_url).rstrip("/")
    url = f"{target_base}/api/verify"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    payload = {"email": email.strip(), "mode": mode}

    close_client = False
    http = client
    if http is None:
        http = httpx.Client(timeout=20.0)
        close_client = True

    try:
        resp = http.post(url, headers=headers, json=payload)
    except httpx.HTTPError as exc:
        raise TruzeloApiError(f"Truzelo request failed: {exc.__class__.__name__}") from exc
    finally:
        if close_client:
            http.close()

    if resp.status_code >= 400:
        detail = f"Truzelo returned HTTP {resp.status_code}"
        try:
            err_body = resp.json()
            if isinstance(err_body, dict) and err_body.get("reason"):
                detail = f"{detail}: {err_body['reason']}"
        except Exception:
            pass
        raise TruzeloApiError(detail)

    try:
        body = resp.json()
    except ValueError as exc:
        raise TruzeloApiError("Truzelo returned invalid JSON.") from exc

    if not isinstance(body, dict):
        raise TruzeloApiError("Unexpected Truzelo response structure.")

    return normalize_truzelo_payload(email.strip(), body)
