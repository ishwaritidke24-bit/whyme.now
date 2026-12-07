from dataclasses import dataclass, field
from datetime import datetime, timezone
import html
import re
from typing import Optional
from urllib.parse import urljoin, urlparse

import httpx

from app.config import settings
from app.models import Founder, Startup


EMAIL_EXTRACT_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,24}\b")
MAILTO_RE = re.compile(r"mailto:([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,24})", re.IGNORECASE)

GENERIC_PREFIXES = {
    "hello", "info", "team", "support", "contact", "careers", "jobs", "founders",
    "hi", "press", "sales", "security", "dpo", "privacy", "noreply", "no-reply",
    "legal", "admin", "billing", "marketing", "hr", "recruiting", "talent", "ops",
    "office", "feedback", "partners", "media", "eng", "engineering", "help", "mail",
    "notifications", "newsletter", "community", "events", "abuse", "postmaster",
}

EXCLUDED_DOMAINS = {
    "example.com", "example.org", "example.net", "example.invalid",
    "users.noreply.github.com", "noreply.github.com", "sentry.io",
    "wixpress.com", "cloudflare.com", "w3.org", "schema.org",
    "googleusercontent.com", "googleapis.com",
}

ASSET_EXTS = (".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".css", ".js", ".woff", ".woff2")


@dataclass
class DiscoveryAttemptResult:
    found: bool
    email: Optional[str]
    source_url: Optional[str]
    provider: str  # public_web_discovery | apollo_api
    checked_urls: list[str] = field(default_factory=list)
    notes: str = ""
    checked_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


def _founder_name_tokens(full_name: str) -> tuple[str, str, list[str]]:
    cleaned = re.sub(r"^(?:dr|mr|ms|mrs|prof)\.?\s+", "", full_name.strip(), flags=re.IGNORECASE)
    parts = [re.sub(r"[^a-z]", "", p.lower()) for p in cleaned.split() if len(re.sub(r"[^a-z]", "", p.lower())) >= 2]
    if not parts:
        return "", "", []
    first = parts[0]
    last = parts[-1] if len(parts) > 1 else ""
    return first, last, parts


def _is_valid_personal_candidate(email: str) -> bool:
    low = email.strip().lower()
    if "@" not in low or len(low) > 254:
        return False
    local, domain = low.split("@", 1)
    if not local or not domain or "." not in domain:
        return False
    if domain in EXCLUDED_DOMAINS or any(domain.endswith(ext) for ext in ASSET_EXTS):
        return False
    if "noreply" in local or local in GENERIC_PREFIXES:
        return False
    if re.fullmatch(r"\d+(?:\.\d+)*x", local):
        return False
    return True


def _matches_founder_identity(email: str, founder_name: str, *, is_personal_profile: bool = False) -> bool:
    if not _is_valid_personal_candidate(email):
        return False
    local, _ = email.strip().lower().split("@", 1)
    local_alpha = re.sub(r"[^a-z]", "", local)
    first, last, parts = _founder_name_tokens(founder_name)
    if not first:
        return False

    if len(first) >= 3 and first in local_alpha:
        return True
    if len(last) >= 3 and last in local_alpha:
        return True
    if first and last:
        initials_combo = f"{first[0]}{last[0]}"
        if local_alpha == initials_combo or local_alpha == f"{first[0]}{last}" or local_alpha == f"{first}{last[0]}":
            return True
    if is_personal_profile and any(len(p) >= 3 and p in local_alpha for p in parts):
        return True
    return False


def _extract_emails_from_text(text: str) -> list[str]:
    unescaped = html.unescape(text)
    found: list[str] = []
    for match in MAILTO_RE.findall(unescaped) + EMAIL_EXTRACT_RE.findall(unescaped):
        low = match.strip().lower()
        if low not in found and _is_valid_personal_candidate(low):
            found.append(low)
    return found


def _extract_github_username(github_url: Optional[str]) -> Optional[str]:
    if not github_url:
        return None
    parsed = urlparse(github_url.strip())
    if "github.com" not in (parsed.hostname or "").lower():
        return None
    parts = [p for p in parsed.path.split("/") if p]
    if not parts:
        return None
    if parts[0].lower() in {"orgs", "topics", "features", "marketplace", "explore"}:
        return None
    return parts[0]


def _extract_domain(website_url: Optional[str]) -> Optional[str]:
    if not website_url:
        return None
    parsed = urlparse(website_url.strip())
    host = (parsed.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    return host or None


def _build_public_urls(founder: Founder, startup: Startup) -> list[str]:
    urls: list[str] = []

    def _add(u: Optional[str]) -> None:
        if not u:
            return
        cleaned = u.strip()
        if cleaned.startswith(("http://", "https://")) and cleaned not in urls:
            urls.append(cleaned)

    _add(founder.source_url)
    if startup.website_url:
        base = startup.website_url.rstrip("/")
        _add(base)
        for path in ("/about", "/about-us", "/team", "/contact", "/privacy-policy"):
            _add(urljoin(base + "/", path.lstrip("/")))
    for extra in list(startup.source_urls or [])[:4]:
        _add(extra)
    return urls


def _discover_from_github_api(
    http: httpx.Client,
    founder: Founder,
    checked_urls: list[str],
) -> Optional[tuple[str, str]]:
    username = _extract_github_username(founder.github_url) or _extract_github_username(founder.source_url)
    if not username:
        return None

    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "WHYME.NOW/0.4",
    }
    user_api_url = f"https://api.github.com/users/{username}"
    profile_html_url = f"https://github.com/{username}"
    checked_urls.append(profile_html_url)
    try:
        resp = http.get(user_api_url, headers=headers)
        if resp.status_code == 200:
            data = resp.json()
            raw_email = data.get("email")
            if isinstance(raw_email, str) and _is_valid_personal_candidate(raw_email):
                return raw_email.strip().lower(), profile_html_url
            blog_url = data.get("blog")
            if isinstance(blog_url, str) and blog_url.strip():
                normalized_blog = (
                    blog_url.strip()
                    if blog_url.strip().startswith(("http://", "https://"))
                    else f"https://{blog_url.strip()}"
                )
                if normalized_blog not in checked_urls:
                    checked_urls.append(normalized_blog)
                try:
                    blog_resp = http.get(normalized_blog, headers={"User-Agent": "WHYME.NOW/0.4"})
                    if blog_resp.status_code < 400:
                        for cand in _extract_emails_from_text(blog_resp.text):
                            if _matches_founder_identity(cand, founder.full_name, is_personal_profile=True):
                                return cand, normalized_blog
                except httpx.HTTPError:
                    pass
    except httpx.HTTPError:
        pass

    # Check recent public push commits for explicit author email belonging to this founder
    events_url = f"https://api.github.com/users/{username}/events/public?per_page=10"
    try:
        ev_resp = http.get(events_url, headers=headers)
        if ev_resp.status_code == 200 and isinstance(ev_resp.json(), list):
            first, last, _ = _founder_name_tokens(founder.full_name)
            for ev in ev_resp.json():
                if ev.get("type") != "PushEvent":
                    continue
                for commit in (ev.get("payload") or {}).get("commits") or []:
                    author = commit.get("author") or {}
                    c_email = str(author.get("email") or "").strip().lower()
                    c_name = str(author.get("name") or "").strip().lower()
                    if not c_email or not _is_valid_personal_candidate(c_email):
                        continue
                    name_ok = (first and first in c_name) or (last and last in c_name)
                    if name_ok or _matches_founder_identity(c_email, founder.full_name, is_personal_profile=True):
                        commit_url = str(commit.get("url") or profile_html_url).replace(
                            "https://api.github.com/repos/", "https://github.com/"
                        ).replace("/commits/", "/commit/")
                        return c_email, commit_url
    except httpx.HTTPError:
        pass

    return None


def discover_email_with_apollo(
    founder: Founder,
    startup: Startup,
    *,
    api_key: Optional[str] = None,
    base_url: Optional[str] = None,
    client: Optional[httpx.Client] = None,
) -> tuple[Optional[DiscoveryAttemptResult], Optional[str]]:
    """
    Optional Apollo /api/v1/people/match email lookup.
    Activated ONLY when APOLLO_API_KEY is configured; never fabricates addresses.
    """
    token = (api_key if api_key is not None else settings.apollo_api_key) or ""
    token = token.strip()
    if not token:
        return None, None

    first, last, _ = _founder_name_tokens(founder.full_name)
    domain = _extract_domain(startup.website_url)
    if not first or not domain:
        return None, "Insufficient founder name or company domain for Apollo lookup."

    target_base = (base_url or settings.apollo_base_url).rstrip("/")
    endpoint = f"{target_base}/api/v1/people/match"
    payload = {
        "first_name": first.title(),
        "last_name": last.title() if last else "",
        "domain": domain,
    }
    if founder.linkedin_url:
        payload["linkedin_url"] = founder.linkedin_url

    headers = {
        "Content-Type": "application/json",
        "Cache-Control": "no-cache",
        "x-api-key": token,
    }

    close_client = False
    http = client
    if http is None:
        http = httpx.Client(timeout=12.0)
        close_client = True

    try:
        resp = http.post(endpoint, headers=headers, json=payload)
    except httpx.HTTPError as exc:
        return None, f"Apollo request failed ({exc.__class__.__name__})."
    finally:
        if close_client:
            http.close()

    if resp.status_code in {401, 402, 403}:
        return None, f"Apollo API denied access on configured key/plan (HTTP {resp.status_code})."
    if resp.status_code >= 400:
        return None, f"Apollo API returned HTTP {resp.status_code}."

    try:
        data = resp.json()
    except ValueError:
        return None, "Apollo returned invalid JSON."

    person = data.get("person") if isinstance(data, dict) else None
    email = person.get("email") if isinstance(person, dict) else None
    if isinstance(email, str) and _is_valid_personal_candidate(email):
        return (
            DiscoveryAttemptResult(
                found=True,
                email=email.strip().lower(),
                source_url=endpoint,
                provider="apollo_api",
                checked_urls=[endpoint],
                notes="Discovered via Apollo People Match API.",
            ),
            None,
        )

    return None, "Apollo returned no verified work email for this founder."


def discover_founder_public_email(
    founder: Founder,
    startup: Startup,
    *,
    http_client: Optional[httpx.Client] = None,
    allow_apollo_fallback: bool = True,
) -> DiscoveryAttemptResult:
    """
    Search credible public sources (GitHub profile/commits, founder URL, official company pages)
    for a verbatim published founder email, optionally falling back to Apollo if APOLLO_API_KEY is configured.
    Never guesses email patterns or fabricates addresses.
    """
    checked_urls: list[str] = []
    close_client = False
    http = http_client
    if http is None:
        http = httpx.Client(
            timeout=6.0,
            follow_redirects=True,
            headers={"User-Agent": "WHYME.NOW/0.4 (+local-research)"},
        )
        close_client = True

    try:
        # 1. Founder GitHub public profile, blog, & commit metadata
        gh_hit = _discover_from_github_api(http, founder, checked_urls)
        if gh_hit is not None:
            email, src = gh_hit
            return DiscoveryAttemptResult(
                found=True,
                email=email,
                source_url=src,
                provider="public_web_discovery",
                checked_urls=checked_urls,
                notes=f"Found published founder email on {src}.",
            )

        # 2. Linked founder page & official company pages
        candidate_urls = _build_public_urls(founder, startup)
        for url in candidate_urls:
            if url in checked_urls:
                continue
            checked_urls.append(url)
            try:
                resp = http.get(url)
            except httpx.HTTPError:
                continue
            if resp.status_code >= 400:
                continue
            ct = (resp.headers.get("content-type") or "").lower()
            if ct and "html" not in ct and "json" not in ct and "text" not in ct:
                continue
            for email in _extract_emails_from_text(resp.text):
                if _matches_founder_identity(email, founder.full_name, is_personal_profile=(url == founder.source_url)):
                    return DiscoveryAttemptResult(
                        found=True,
                        email=email,
                        source_url=url,
                        provider="public_web_discovery",
                        checked_urls=checked_urls,
                        notes=f"Found published founder email on {url}.",
                    )

        # 3. Optional Apollo API fallback (activated ONLY when APOLLO_API_KEY is configured)
        apollo_note: Optional[str] = None
        if allow_apollo_fallback and (settings.apollo_api_key or "").strip():
            apollo_hit, apollo_note = discover_email_with_apollo(
                founder,
                startup,
                client=http if http_client is not None else None,
            )
            if apollo_hit is not None:
                apollo_hit.checked_urls = checked_urls + apollo_hit.checked_urls
                return apollo_hit

        checked_preview = ", ".join(checked_urls[:5]) + ("..." if len(checked_urls) > 5 else "")
        note = f"Checked {len(checked_urls)} public source(s) ({checked_preview}): no personal founder email published."
        if apollo_note:
            note = f"{note} {apollo_note}"
        return DiscoveryAttemptResult(
            found=False,
            email=None,
            source_url=None,
            provider="public_web_discovery",
            checked_urls=checked_urls,
            notes=note[:395],
        )
    finally:
        if close_client:
            http.close()
