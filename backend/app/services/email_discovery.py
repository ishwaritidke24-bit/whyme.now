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
HREF_RE = re.compile(r"""href\s*=\s*["']([^"'#]+)["']""", re.IGNORECASE)

GENERIC_PREFIXES = {
    "hello", "info", "team", "support", "contact", "careers", "jobs", "founders",
    "hi", "press", "sales", "security", "dpo", "privacy", "noreply", "no-reply",
    "legal", "admin", "billing", "marketing", "hr", "recruiting", "talent", "ops",
    "office", "feedback", "partners", "media", "eng", "engineering", "help", "mail",
    "notifications", "newsletter", "community", "events", "abuse", "postmaster",
    "compliance", "investors", "ir", "partnerships", "pr",
}

EXCLUDED_DOMAINS = {
    "example.com", "example.org", "example.net", "example.invalid",
    "users.noreply.github.com", "noreply.github.com", "sentry.io",
    "wixpress.com", "cloudflare.com", "w3.org", "schema.org",
    "googleusercontent.com", "googleapis.com", "github.com", "linkedin.com",
}

ASSET_EXTS = (".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".css", ".js", ".woff", ".woff2", ".pdf")

INTERESTING_LINK_HINTS = (
    "about", "team", "people", "founder", "leadership", "contact",
    "press", "media", "podcast", "interview", "speaker", "bio", "privacy",
)

# Circuit breaker so known plan/permission restrictions never trigger repeated retries
_apollo_blocked_reason: Optional[str] = None


@dataclass
class DiscoveryAttemptResult:
    found: bool
    email: Optional[str]
    source_url: Optional[str]
    provider: str  # public_web_discovery | apollo_api
    checked_urls: list[str] = field(default_factory=list)
    notes: str = ""
    checked_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


def reset_apollo_circuit_breaker() -> None:
    """Reset runtime Apollo restriction guard (primarily for tests)."""
    global _apollo_blocked_reason
    _apollo_blocked_reason = None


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
        for path in (
            "/about",
            "/about-us",
            "/team",
            "/people",
            "/leadership",
            "/company",
            "/contact",
            "/press",
            "/blog",
            "/privacy-policy",
            "/privacy",
        ):
            _add(urljoin(base + "/", path.lstrip("/")))
    for extra in list(startup.source_urls or [])[:6]:
        _add(extra)
    return urls


def _extract_follow_up_links(base_url: str, html_text: str, founder_name: str, company_domain: Optional[str]) -> list[str]:
    first, last, _ = _founder_name_tokens(founder_name)
    discovered: list[str] = []
    for raw_href in HREF_RE.findall(html_text):
        href = html.unescape(raw_href).strip()
        if not href or href.startswith(("mailto:", "tel:", "javascript:")):
            continue
        abs_url = urljoin(base_url, href)
        parsed = urlparse(abs_url)
        if parsed.scheme not in {"http", "https"}:
            continue
        low = abs_url.lower()
        if any(low.endswith(ext) for ext in ASSET_EXTS):
            continue
        host = (parsed.hostname or "").lower()
        if host.startswith("www."):
            host = host[4:]
        same_domain = bool(company_domain and host == company_domain)
        has_hint = any(h in low for h in INTERESTING_LINK_HINTS)
        has_founder = bool((first and len(first) >= 3 and first in low) or (last and len(last) >= 3 and last in low))
        is_github_profile = "github.com/" in low and (has_founder or (company_domain and company_domain.split(".")[0] in low))
        if (same_domain and (has_hint or has_founder)) or is_github_profile:
            if abs_url not in discovered:
                discovered.append(abs_url)
        if len(discovered) >= 4:
            break
    return discovered


def _scan_personal_site(
    http: httpx.Client,
    blog_url: str,
    founder: Founder,
    checked_urls: list[str],
) -> Optional[tuple[str, str]]:
    normalized = blog_url.strip()
    if not normalized.startswith(("http://", "https://")):
        normalized = f"https://{normalized}"
    candidates = [normalized]
    base = normalized.rstrip("/")
    for sub in ("/about", "/contact"):
        candidates.append(urljoin(base + "/", sub.lstrip("/")))
    for url in candidates[:3]:
        if url in checked_urls:
            continue
        checked_urls.append(url)
        try:
            resp = http.get(url, headers={"User-Agent": "WHYME.NOW/0.4"})
            if resp.status_code < 400:
                for cand in _extract_emails_from_text(resp.text):
                    if _matches_founder_identity(cand, founder.full_name, is_personal_profile=True):
                        return cand, url
        except httpx.HTTPError:
            continue
    return None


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
    if profile_html_url not in checked_urls:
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
                site_hit = _scan_personal_site(http, blog_url, founder, checked_urls)
                if site_hit is not None:
                    return site_hit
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
                        commit_url = (
                            str(commit.get("url") or profile_html_url)
                            .replace("https://api.github.com/repos/", "https://github.com/")
                            .replace("/commits/", "/commit/")
                        )
                        return c_email, commit_url
    except httpx.HTTPError:
        pass

    return None


def _discover_from_package_registries(
    http: httpx.Client,
    founder: Founder,
    startup: Startup,
    checked_urls: list[str],
) -> Optional[tuple[str, str]]:
    """Inspect official PyPI and npm package metadata for published founder/maintainer emails."""
    slug_candidates: list[str] = []
    dom = _extract_domain(startup.website_url)
    for raw in [startup.slug, dom.split(".")[0] if dom else ""]:
        clean = re.sub(r"[^a-z0-9\-]", "", (raw or "").lower())
        if clean and clean not in slug_candidates:
            slug_candidates.append(clean)

    for pkg in slug_candidates[:2]:
        pypi_url = f"https://pypi.org/pypi/{pkg}/json"
        if pypi_url not in checked_urls:
            checked_urls.append(pypi_url)
        try:
            r = http.get(pypi_url)
            if r.status_code == 200:
                info = r.json().get("info") or {}
                blob = " ".join(
                    str(info.get(k) or "")
                    for k in ("author", "author_email", "maintainer", "maintainer_email")
                )
                for email in _extract_emails_from_text(blob):
                    if _matches_founder_identity(email, founder.full_name, is_personal_profile=True):
                        return email, pypi_url
        except (httpx.HTTPError, ValueError):
            pass

        npm_url = f"https://registry.npmjs.org/{pkg}"
        if npm_url not in checked_urls:
            checked_urls.append(npm_url)
        try:
            r = http.get(npm_url)
            if r.status_code == 200:
                data = r.json()
                maintainers = data.get("maintainers") or []
                for m in maintainers:
                    if not isinstance(m, dict):
                        continue
                    m_email = str(m.get("email") or "").strip().lower()
                    m_name = str(m.get("name") or "").strip().lower()
                    first, last, _ = _founder_name_tokens(founder.full_name)
                    name_hit = (first and first in m_name) or (last and last in m_name)
                    if m_email and _is_valid_personal_candidate(m_email) and (
                        name_hit or _matches_founder_identity(m_email, founder.full_name, is_personal_profile=True)
                    ):
                        return m_email, npm_url
        except (httpx.HTTPError, ValueError):
            pass

    return None


def _discover_from_hn_discussions(
    http: httpx.Client,
    founder: Founder,
    startup: Startup,
    checked_urls: list[str],
) -> Optional[tuple[str, str]]:
    """Inspect public Hacker News Launch/Show HN posts & founder interviews via Algolia JSON API."""
    query = f'"{founder.full_name}" {startup.name}'
    api_url = "https://hn.algolia.com/api/v1/search"
    try:
        r = http.get(api_url, params={"query": query, "hitsPerPage": 5})
        if r.status_code != 200:
            return None
        hits = r.json().get("hits") or []
        for hit in hits[:3]:
            obj_id = hit.get("objectID")
            hn_url = f"https://news.ycombinator.com/item?id={obj_id}" if obj_id else api_url
            text_blob = f"{hit.get('story_text') or ''} {hit.get('comment_text') or ''}"
            if text_blob.strip():
                if hn_url not in checked_urls:
                    checked_urls.append(hn_url)
                for email in _extract_emails_from_text(text_blob):
                    if _matches_founder_identity(email, founder.full_name, is_personal_profile=True):
                        return email, hn_url
    except (httpx.HTTPError, ValueError):
        pass
    return None


def _classify_apollo_error(status_code: int, body_text: str) -> tuple[str, str]:
    low = body_text.lower()
    if status_code == 401:
        return "authentication_failed", f"Authentication failed (HTTP {status_code})."
    if status_code == 402:
        return "credits_exhausted", f"Credits exhausted (HTTP {status_code})."
    if status_code == 403 or "free plan" in low or "permission" in low or "upgrade" in low:
        return "api_permission_restricted", f"API permission restricted on current plan/key (HTTP {status_code})."
    if "credit" in low or "insufficient" in low:
        return "credits_exhausted", f"Credits exhausted (HTTP {status_code})."
    return "http_error", f"Apollo API returned HTTP {status_code}."


def discover_email_with_apollo(
    founder: Founder,
    startup: Startup,
    *,
    api_key: Optional[str] = None,
    base_url: Optional[str] = None,
    client: Optional[httpx.Client] = None,
    enabled: Optional[bool] = None,
) -> tuple[Optional[DiscoveryAttemptResult], Optional[str]]:
    """
    Optional Apollo /api/v1/people/match email-only lookup.
    Activated ONLY when apollo_api_enabled=True AND APOLLO_API_KEY is configured.
    Uses ONLY founder first_name, last_name, and company domain; never requests phone numbers.
    """
    global _apollo_blocked_reason

    is_enabled = settings.apollo_api_enabled if enabled is None else enabled
    if not is_enabled:
        return None, None
    if _apollo_blocked_reason:
        return None, _apollo_blocked_reason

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
        "reveal_personal_emails": False,
        "reveal_phone_number": False,
    }

    headers = {
        "Content-Type": "application/json",
        "Cache-Control": "no-cache",
        "x-api-key": token,
    }

    close_client = False
    http = client
    if http is None:
        http = httpx.Client(timeout=15.0)
        close_client = True

    try:
        resp = http.post(endpoint, headers=headers, json=payload)
    except httpx.HTTPError as exc:
        return None, f"Apollo request failed ({exc.__class__.__name__})."
    finally:
        if close_client:
            http.close()

    if resp.status_code >= 400:
        code, msg = _classify_apollo_error(resp.status_code, resp.text[:400])
        if code in {"api_permission_restricted", "authentication_failed"}:
            _apollo_blocked_reason = msg
        return None, msg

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
                notes=f"Email found via Apollo People Match ({domain}).",
            ),
            None,
        )

    return None, "No email returned by Apollo People Match (HTTP 200)."


def discover_founder_public_email(
    founder: Founder,
    startup: Startup,
    *,
    http_client: Optional[httpx.Client] = None,
    allow_apollo_fallback: bool = True,
) -> DiscoveryAttemptResult:
    """
    Search credible public sources (GitHub profiles/commits, personal websites, official company
    team/about/press/privacy pages, PyPI/npm package metadata, and public Launch HN discussions)
    for a verbatim published founder email.
    Apollo is used only as an optional fallback when APOLLO_API_ENABLED=true and permitted.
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

    company_domain = _extract_domain(startup.website_url)

    try:
        # 1. Founder GitHub profile, personal website/blog, & public commits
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

        # 2. Official company pages, linked founder bio URL, and 1-hop credible links
        queue = _build_public_urls(founder, startup)
        seen_queue = set(queue)
        idx = 0
        while idx < len(queue) and len(checked_urls) < 16:
            url = queue[idx]
            idx += 1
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
            if "html" in ct and len(queue) < 18:
                for follow in _extract_follow_up_links(url, resp.text, founder.full_name, company_domain):
                    if follow not in seen_queue:
                        seen_queue.add(follow)
                        queue.append(follow)

        # 3. Official PyPI / npm package manifests for the startup
        pkg_hit = _discover_from_package_registries(http, founder, startup, checked_urls)
        if pkg_hit is not None:
            email, src = pkg_hit
            return DiscoveryAttemptResult(
                found=True,
                email=email,
                source_url=src,
                provider="public_web_discovery",
                checked_urls=checked_urls,
                notes=f"Found published founder email in package metadata ({src}).",
            )

        # 4. Public Hacker News Launch / Show HN / founder discussions
        hn_hit = _discover_from_hn_discussions(http, founder, startup, checked_urls)
        if hn_hit is not None:
            email, src = hn_hit
            return DiscoveryAttemptResult(
                found=True,
                email=email,
                source_url=src,
                provider="public_web_discovery",
                checked_urls=checked_urls,
                notes=f"Found published founder email in public discussion ({src}).",
            )

        # 5. Optional Apollo fallback (STRICTLY disabled unless APOLLO_API_ENABLED=true)
        apollo_note: Optional[str] = None
        if (
            allow_apollo_fallback
            and settings.apollo_api_enabled
            and (settings.apollo_api_key or "").strip()
        ):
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
