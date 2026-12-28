"""Document extraction, overlapping chunking, and per-user BM25 RAG retrieval."""

from __future__ import annotations

import io
import math
import re
from collections import Counter
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import AppError
from app.models.document import Document, DocumentChunk
from app.schemas.document import DocumentSource

_TOKEN_RE = re.compile(r"[a-z0-9]{2,}", re.IGNORECASE)
_STOP_WORDS = frozenset(
    {
        "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
        "have", "has", "had", "not", "but", "what", "when", "where", "which", "who",
        "how", "why", "can", "could", "will", "would", "should", "into", "about",
        "your", "our", "their", "they", "them", "you", "she", "him", "his", "her",
        "its", "also", "more", "some", "than", "then", "there", "been", "being",
        "does", "did", "all", "any", "each", "other", "tell", "give", "show", "use",
    }
)


@dataclass(frozen=True, slots=True)
class ExtractedPage:
    page_number: int | None
    text: str


@dataclass(frozen=True, slots=True)
class TextChunk:
    chunk_index: int
    page_number: int | None
    content: str
    token_count: int


def extract_document_pages(
    *,
    ext: str,
    data: bytes,
    settings: Settings,
) -> tuple[list[ExtractedPage], int | None]:
    """Extract clean text pages from PDF or UTF-8 text-based files."""
    if ext == ".pdf":
        from pypdf import PdfReader

        try:
            reader = PdfReader(io.BytesIO(data))
        except Exception as exc:
            raise AppError(
                "Could not parse PDF file. It may be corrupted or encrypted.",
                code="PDF_PARSE_ERROR",
                status_code=400,
            ) from exc

        if reader.is_encrypted:
            raise AppError(
                "Encrypted/password-protected PDFs are not supported yet.",
                code="PDF_ENCRYPTED",
                status_code=400,
            )

        total_pages = len(reader.pages)
        if total_pages > settings.max_pdf_pages:
            raise AppError(
                f"PDF exceeds maximum allowed page count ({settings.max_pdf_pages} pages).",
                code="PDF_TOO_MANY_PAGES",
                status_code=400,
            )

        pages: list[ExtractedPage] = []
        for idx, page in enumerate(reader.pages, start=1):
            raw = page.extract_text() or ""
            cleaned = _normalize_text(raw)
            if cleaned:
                pages.append(ExtractedPage(page_number=idx, text=cleaned))
        return pages, total_pages

    # Text / Markdown / CSV / JSON
    try:
        decoded = data.decode("utf-8")
    except UnicodeDecodeError:
        decoded = data.decode("latin-1", errors="replace")

    cleaned = _normalize_text(decoded)
    return ([ExtractedPage(page_number=None, text=cleaned)] if cleaned else []), None


def _normalize_text(text: str) -> str:
    text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def chunk_pages(
    pages: list[ExtractedPage],
    *,
    chunk_size: int = 900,
    overlap: int = 150,
    max_chunks: int = 500,
) -> list[TextChunk]:
    """Split extracted pages into overlapping chunks while preserving page citations."""
    chunks: list[TextChunk] = []
    safe_overlap = min(overlap, max(0, chunk_size // 3))

    for page in pages:
        text = page.text
        if not text:
            continue
        start = 0
        length = len(text)
        while start < length and len(chunks) < max_chunks:
            end = min(start + chunk_size, length)
            if end < length:
                # Prefer breaking at paragraph, sentence, or whitespace boundary
                window = text[start:end]
                for sep in ("\n\n", "\n", ". ", " "):
                    pos = window.rfind(sep)
                    if pos >= int(chunk_size * 0.55):
                        end = start + pos + len(sep)
                        break

            piece = text[start:end].strip()
            if piece:
                chunks.append(
                    TextChunk(
                        chunk_index=len(chunks),
                        page_number=page.page_number,
                        content=piece,
                        token_count=max(1, len(piece) // 4),
                    )
                )
            if end >= length:
                break
            next_start = max(end - safe_overlap, start + 1)
            start = next_start

        if len(chunks) >= max_chunks:
            break

    return chunks


def _tokenize(text: str) -> list[str]:
    return [tok.lower() for tok in _TOKEN_RE.findall(text) if tok.lower() not in _STOP_WORDS]


def retrieve_relevant_chunks(
    db: Session,
    *,
    owner_id: str,
    query: str,
    document_ids: list[str] | None = None,
    top_k: int = 4,
) -> list[DocumentSource]:
    """Pure-Python BM25 + exact-phrase retriever strictly scoped to `owner_id`."""
    stmt = (
        select(DocumentChunk, Document.filename)
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(
            DocumentChunk.user_id == owner_id,
            Document.user_id == owner_id,
            Document.status == "ready",
        )
    )
    if document_ids:
        stmt = stmt.where(DocumentChunk.document_id.in_(document_ids))

    rows = list(db.execute(stmt).all())
    if not rows:
        return []

    query_tokens = _tokenize(query)
    normalized_query = " ".join(query.strip().lower().split())

    # If explicit documents are attached with a very broad prompt ("summarize this"),
    # fall back gracefully to the opening chunks of the selected documents.
    if not query_tokens and document_ids:
        selected = sorted(rows, key=lambda r: (r[1], r[0].chunk_index))[:top_k]
        return [
            DocumentSource(
                document_id=chunk.document_id,
                filename=filename,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                score=1.0,
                excerpt=_make_excerpt(chunk.content),
            )
            for chunk, filename in selected
        ]

    doc_tokens_list = [_tokenize(chunk.content) for chunk, _filename in rows]
    doc_freqs: Counter[str] = Counter()
    for tokens in doc_tokens_list:
        for unique_tok in set(tokens):
            doc_freqs[unique_tok] += 1

    num_docs = len(rows)
    avg_dl = sum(len(t) for t in doc_tokens_list) / max(1, num_docs)
    k1 = 1.5
    b = 0.75

    scored: list[tuple[float, DocumentChunk, str]] = []
    unique_query = set(query_tokens)

    for (chunk, filename), tokens in zip(rows, doc_tokens_list, strict=True):
        if not tokens:
            continue
        tf = Counter(tokens)
        dl = len(tokens)
        score = 0.0
        for term in unique_query:
            freq = tf.get(term, 0)
            if freq == 0:
                continue
            df = doc_freqs[term]
            idf = math.log(1.0 + (num_docs - df + 0.5) / (df + 0.5))
            denom = freq + k1 * (1.0 - b + b * (dl / max(1.0, avg_dl)))
            score += idf * (freq * (k1 + 1.0)) / denom

        # Small boost for exact multi-word phrase matches
        if len(normalized_query) >= 6 and normalized_query in chunk.content.lower():
            score += 2.0

        # Filename match boost
        fn_lower = filename.lower()
        if any(term in fn_lower for term in unique_query):
            score += 0.35

        if score > 0:
            scored.append((score, chunk, filename))

    # For explicitly attached docs (e.g. "summarize this PDF" where no keywords match),
    # return the earliest chunks so Gemini still reads the document instead of nothing.
    if not scored and document_ids:
        fallback = sorted(rows, key=lambda r: (r[1], r[0].chunk_index))[:top_k]
        return [
            DocumentSource(
                document_id=chunk.document_id,
                filename=filename,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                score=0.5,
                excerpt=_make_excerpt(chunk.content),
            )
            for chunk, filename in fallback
        ]

    scored.sort(key=lambda item: item[0], reverse=True)
    top_hits = scored[:top_k]

    return [
        DocumentSource(
            document_id=chunk.document_id,
            filename=filename,
            chunk_index=chunk.chunk_index,
            page_number=chunk.page_number,
            score=round(score, 3),
            excerpt=_make_excerpt(chunk.content),
        )
        for score, chunk, filename in top_hits
    ]


def _make_excerpt(text: str, max_len: int = 240) -> str:
    flat = " ".join(text.split())
    return f"{flat[:max_len].rstrip()}…" if len(flat) > max_len else flat


def build_rag_prompt_context(
    db: Session,
    *,
    owner_id: str,
    sources: list[DocumentSource],
) -> str:
    """Format full text of retrieved chunks for grounded Gemini answering."""
    if not sources:
        return ""

    chunk_keys = {(s.document_id, s.chunk_index) for s in sources}
    doc_ids = list({s.document_id for s in sources})
    rows = db.execute(
        select(DocumentChunk).where(
            DocumentChunk.user_id == owner_id,
            DocumentChunk.document_id.in_(doc_ids),
        )
    ).scalars().all()
    content_map = {(r.document_id, r.chunk_index): r.content for r in rows if (r.document_id, r.chunk_index) in chunk_keys}

    blocks: list[str] = []
    for idx, source in enumerate(sources, start=1):
        full_text = content_map.get((source.document_id, source.chunk_index), source.excerpt)
        loc = f", p. {source.page_number}" if source.page_number is not None else ""
        blocks.append(f"[Source {idx}: {source.filename}{loc}]\n{full_text}")

    return (
        "Relevant excerpts from the user's private uploaded documents:\n\n"
        + "\n\n---\n\n".join(blocks)
        + "\n\nUse these excerpts to ground your answer and cite sources inline like "
        "[filename.pdf, p. 1] when referencing them. If the excerpts do not contain the "
        "answer, state that clearly rather than inventing facts."
    )
