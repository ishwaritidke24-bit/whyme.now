from dataclasses import dataclass
from pathlib import Path
import re
import tempfile
import uuid

import fitz  # PyMuPDF
from fastapi import UploadFile

from app.config import settings


SAFE_ORIGINAL_NAME_RE = re.compile(r"[^A-Za-z0-9._\- ]+")
PDF_MAGIC_PREFIX = b"%PDF-"


class CVUploadValidationError(Exception):
    """Raised when an uploaded CV fails security, size, or PDF validity checks."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass(frozen=True)
class ValidatedPDFUpload:
    original_filename: str
    stored_filename: str
    stored_path: Path
    size_bytes: int
    page_count: int


def sanitize_original_filename(filename: str | None) -> str:
    """Strip path traversal components and control characters for display-only metadata."""
    base = Path((filename or "uploaded_cv.pdf").replace("\x00", "")).name
    cleaned = SAFE_ORIGINAL_NAME_RE.sub("_", base).strip()
    return cleaned[:200] or "uploaded_cv.pdf"


async def read_bounded_upload_bytes(upload: UploadFile, max_bytes: int) -> bytes:
    """Read uploaded bytes in chunks, failing immediately if exceeding max_bytes."""
    chunks: list[bytes] = []
    total = 0
    chunk_size = 256 * 1024
    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise CVUploadValidationError(
                f"CV file exceeds the maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
                status_code=413,
            )
        chunks.append(chunk)
    return b"".join(chunks)


def validate_and_store_pdf(
    raw_bytes: bytes,
    original_filename: str | None,
    upload_dir: Path | str | None = None,
    max_bytes: int | None = None,
    max_pages: int | None = None,
) -> ValidatedPDFUpload:
    """
    Validate actual PDF structure using magic bytes + PyMuPDF and persist under a safe UUID name.
    Temporary validation files are always cleaned up on failure or after staging.
    """
    limit_bytes = max_bytes if max_bytes is not None else settings.max_cv_upload_bytes
    limit_pages = max_pages if max_pages is not None else settings.max_cv_pages
    safe_display_name = sanitize_original_filename(original_filename)

    if not safe_display_name.lower().endswith(".pdf"):
        raise CVUploadValidationError(
            "Unsupported file type. Only PDF (.pdf) CV uploads are accepted.",
            status_code=415,
        )

    if not raw_bytes:
        raise CVUploadValidationError("Uploaded PDF file is empty.", status_code=400)

    if len(raw_bytes) > limit_bytes:
        raise CVUploadValidationError(
            f"CV file exceeds the maximum allowed size of {limit_bytes // (1024 * 1024)} MB.",
            status_code=413,
        )

    # Check actual PDF magic header (allowing minor leading whitespace only before %PDF-)
    header_slice = raw_bytes[:1024].lstrip()
    if not header_slice.startswith(PDF_MAGIC_PREFIX):
        raise CVUploadValidationError(
            "File content is not a valid PDF document (invalid PDF signature).",
            status_code=400,
        )

    target_dir = Path(upload_dir or settings.cv_upload_dir)
    target_dir.mkdir(parents=True, exist_ok=True)

    temp_path: Path | None = None
    doc: fitz.Document | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            suffix=".pdf",
            prefix="whyme_stage_",
            dir=target_dir,
            delete=False,
        ) as tmp:
            tmp.write(raw_bytes)
            temp_path = Path(tmp.name)

        try:
            doc = fitz.open(str(temp_path), filetype="pdf")
        except Exception as exc:
            raise CVUploadValidationError(
                "Corrupt or unreadable PDF document.",
                status_code=400,
            ) from exc

        if doc.is_encrypted or doc.needs_pass:
            raise CVUploadValidationError(
                "Encrypted or password-protected PDFs are not supported. Please upload an unlocked PDF.",
                status_code=400,
            )

        page_count = doc.page_count
        if page_count <= 0:
            raise CVUploadValidationError("PDF contains zero readable pages.", status_code=400)

        if page_count > limit_pages:
            raise CVUploadValidationError(
                f"PDF has {page_count} pages, exceeding the maximum limit of {limit_pages} pages.",
                status_code=400,
            )

        # Force lightweight page access to surface malformed xref/stream errors early
        for page_index in range(page_count):
            _ = doc.load_page(page_index)

        doc.close()
        doc = None

        stored_filename = f"{uuid.uuid4().hex}.pdf"
        stored_path = target_dir / stored_filename
        temp_path.replace(stored_path)
        temp_path = None

        return ValidatedPDFUpload(
            original_filename=safe_display_name,
            stored_filename=stored_filename,
            stored_path=stored_path,
            size_bytes=len(raw_bytes),
            page_count=page_count,
        )
    finally:
        if doc is not None:
            try:
                doc.close()
            except Exception:
                pass
        if temp_path is not None and temp_path.exists():
            try:
                temp_path.unlink()
            except OSError:
                pass


def delete_stored_cv_file(stored_filename: str | None, upload_dir: Path | str | None = None) -> bool:
    """Safely remove a server-side stored CV file, preventing path traversal."""
    if not stored_filename:
        return False
    # Only allow plain safe filenames generated by uuid4().hex + .pdf
    if "/" in stored_filename or "\\" in stored_filename or ".." in stored_filename:
        return False
    target_dir = Path(upload_dir or settings.cv_upload_dir).resolve()
    candidate_path = (target_dir / stored_filename).resolve()
    if candidate_path.parent != target_dir:
        return False
    if candidate_path.exists() and candidate_path.is_file():
        candidate_path.unlink()
        return True
    return False
