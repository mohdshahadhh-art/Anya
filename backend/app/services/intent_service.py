"""Pure-Python Multinomial Naive Bayes + n-gram intent classifier.

Zero external ML runtime dependencies, sub-millisecond inference, deterministic,
and calibrated confidence probabilities across 8 ANYA assistant intents.
"""

from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass

_WORD_RE = re.compile(r"[a-z0-9_+#.]{2,}", re.IGNORECASE)

INTENT_LABELS: tuple[str, ...] = (
    "code_help",
    "explanation",
    "document_qa",
    "image_analysis",
    "writing_editing",
    "planning_architecture",
    "greeting_chitchat",
    "general_question",
)

# Curated training corpus covering realistic ANYA user prompts.
_TRAINING_SAMPLES: tuple[tuple[str, str], ...] = (
    # code_help
    ("write a python function to sort a list of dictionaries", "code_help"),
    ("debug this typescript type error in my react component", "code_help"),
    ("fix null pointer exception stack trace in java", "code_help"),
    ("refactor this javascript async await loop with promises", "code_help"),
    ("sql query to join two tables and group by date", "code_help"),
    ("implement binary search algorithm in c++", "code_help"),
    ("why is my fastapi endpoint returning 422 validation error", "code_help"),
    ("write unit tests with pytest fixtures and monkeypatch", "code_help"),
    ("convert this callback code into clean react hooks", "code_help"),
    ("regex pattern to validate email addresses in python", "code_help"),
    ("docker compose file for postgres and backend api", "code_help"),
    ("git rebase conflict how to resolve and push safely", "code_help"),
    ("optimize this slow pandas dataframe loop", "code_help"),
    ("css flexbox grid center div vertically and horizontally", "code_help"),
    ("add error handling try catch in node express route", "code_help"),
    ("write a bash or powershell script to rename files", "code_help"),
    # explanation
    ("explain how oauth2 refresh token rotation works", "explanation"),
    ("what is the difference between tcp and udp", "explanation"),
    ("how does garbage collection work in python", "explanation"),
    ("explain quantum computing simply for a beginner", "explanation"),
    ("why do we use indexes in relational databases", "explanation"),
    ("what are microservices and when should i avoid them", "explanation"),
    ("describe the concept of recursion with an example", "explanation"),
    ("explain server sent events versus websockets", "explanation"),
    ("what is argon2id password hashing and why is it secure", "explanation"),
    ("compare rest api graphql and grpc tradeoffs", "explanation"),
    ("teach me big o notation time complexity", "explanation"),
    ("how do transformers attention layers work in llms", "explanation"),
    ("explain cors preflight options requests", "explanation"),
    ("what does eventual consistency mean in distributed systems", "explanation"),
    # document_qa
    ("summarize the uploaded pdf report key findings", "document_qa"),
    ("what does the attached document say about refund policy", "document_qa"),
    ("find the launch date mentioned in my file notes", "document_qa"),
    ("cite the page number where budget figures appear", "document_qa"),
    ("extract action items from this meeting transcript markdown", "document_qa"),
    ("compare clauses in my uploaded contract pdf", "document_qa"),
    ("search my library documents for project codename", "document_qa"),
    ("list all deadlines inside the attached csv file", "document_qa"),
    ("according to the pdf what is the retention metric", "document_qa"),
    ("read the uploaded paper and explain its conclusion", "document_qa"),
    # image_analysis
    ("describe what is inside this uploaded image", "image_analysis"),
    ("read the text shown in this screenshot photo", "image_analysis"),
    ("analyze this ui design picture and suggest improvements", "image_analysis"),
    ("explain the architecture diagram in this attached image", "image_analysis"),
    ("what error is visible in my screen capture png", "image_analysis"),
    ("identify objects and colors in this photo", "image_analysis"),
    ("convert this flowchart image into mermaid syntax", "image_analysis"),
    ("transcribe the handwritten notes from this picture", "image_analysis"),
    ("what chart trend does this graph image show", "image_analysis"),
    # writing_editing
    ("draft a professional email asking for project timeline update", "writing_editing"),
    ("rewrite this paragraph to sound more concise and confident", "writing_editing"),
    ("proofread and fix grammar mistakes in my cover letter", "writing_editing"),
    ("write a linkedin announcement post for launching my app", "writing_editing"),
    ("summarize these bullet points into an executive blog intro", "writing_editing"),
    ("polish the tone of this apology message to a client", "writing_editing"),
    ("create release notes copy for version 1.0 launch", "writing_editing"),
    ("help me write a clear bug report template", "writing_editing"),
    ("shorten this essay abstract to under 100 words", "writing_editing"),
    ("translate this marketing tagline into friendlier wording", "writing_editing"),
    # planning_architecture
    ("design a scalable folder structure for fastapi backend", "planning_architecture"),
    ("create a step by step roadmap to launch a saas mvp", "planning_architecture"),
    ("plan a secure rag pipeline architecture with user isolation", "planning_architecture"),
    ("outline database schema tables and foreign keys for chat app", "planning_architecture"),
    ("make a 4 week study schedule for machine learning interviews", "planning_architecture"),
    ("checklist before deploying a web application to production", "planning_architecture"),
    ("design an authentication architecture using httponly cookies", "planning_architecture"),
    ("propose milestones and phases for building an ai assistant", "planning_architecture"),
    ("plan sprint tasks for mobile responsive redesign", "planning_architecture"),
    ("break down this feature spec into backend and frontend tasks", "planning_architecture"),
    # greeting_chitchat
    ("hello anya", "greeting_chitchat"),
    ("hi there how are you today", "greeting_chitchat"),
    ("hey good morning", "greeting_chitchat"),
    ("good evening thanks for the help", "greeting_chitchat"),
    ("thank you so much that was super helpful", "greeting_chitchat"),
    ("who are you and what can you do", "greeting_chitchat"),
    ("bye see you later", "greeting_chitchat"),
    ("awesome appreciate your quick answer", "greeting_chitchat"),
    # general_question
    ("what is the capital of japan", "general_question"),
    ("recommend three good science fiction books", "general_question"),
    ("give me ideas for a healthy quick dinner", "general_question"),
    ("what time zone is tokyo in", "general_question"),
    ("list five tips for staying focused while studying", "general_question"),
    ("how many kilometers are in a marathon", "general_question"),
    ("suggest creative names for a coffee shop", "general_question"),
    ("what should i pack for a weekend mountain trip", "general_question"),
)


@dataclass(frozen=True, slots=True)
class IntentPrediction:
    intent: str
    confidence: float
    probabilities: dict[str, float]


def _extract_features(text: str) -> list[str]:
    words = [w.lower() for w in _WORD_RE.findall(text)]
    features = list(words)
    # Add word bigrams for stronger phrase signal (e.g., "what is", "write a", "this image")
    for i in range(len(words) - 1):
        features.append(f"{words[i]}_{words[i + 1]}")
    return features


class IntentClassifier:
    """Laplace-smoothed Multinomial Naive Bayes intent classifier."""

    def __init__(self, samples: tuple[tuple[str, str], ...] = _TRAINING_SAMPLES) -> None:
        self._class_doc_counts: Counter[str] = Counter()
        self._class_token_counts: dict[str, Counter[str]] = defaultdict(Counter)
        self._class_total_tokens: Counter[str] = Counter()
        self._vocab: set[str] = set()
        self._total_docs = 0

        for text, label in samples:
            tokens = _extract_features(text)
            if not tokens:
                continue
            self._class_doc_counts[label] += 1
            self._total_docs += 1
            for tok in tokens:
                self._vocab.add(tok)
                self._class_token_counts[label][tok] += 1
                self._class_total_tokens[label] += 1

        self._vocab_size = max(1, len(self._vocab))
        self._labels = tuple(self._class_doc_counts.keys())

    def predict(
        self,
        text: str,
        *,
        has_documents: bool = False,
        has_images: bool = False,
    ) -> IntentPrediction:
        tokens = _extract_features(text)
        alpha = 1.0  # Laplace smoothing

        log_scores: dict[str, float] = {}
        for label in self._labels:
            prior = math.log(self._class_doc_counts[label] / max(1, self._total_docs))
            denom = self._class_total_tokens[label] + alpha * self._vocab_size
            token_counts = self._class_token_counts[label]
            score = prior
            for tok in tokens:
                if tok in self._vocab:
                    score += math.log((token_counts[tok] + alpha) / denom)
            log_scores[label] = score

        # Contextual signal boosts when user explicitly attached media
        if has_images:
            log_scores["image_analysis"] = log_scores.get("image_analysis", 0.0) + 3.2
        if has_documents:
            log_scores["document_qa"] = log_scores.get("document_qa", 0.0) + 2.6

        # Softmax normalization
        max_log = max(log_scores.values())
        exp_scores = {k: math.exp(v - max_log) for k, v in log_scores.items()}
        total_exp = sum(exp_scores.values()) or 1.0
        probs = {k: round(v / total_exp, 4) for k, v in exp_scores.items()}

        best_label, best_conf = max(probs.items(), key=lambda item: item[1])

        # Fall back cleanly to general_question when signal is weak and no attachments exist
        if not has_documents and not has_images and best_conf < 0.24:
            best_label = "general_question"
            best_conf = probs.get("general_question", best_conf)

        sorted_probs = dict(sorted(probs.items(), key=lambda item: item[1], reverse=True))
        return IntentPrediction(
            intent=best_label,
            confidence=round(best_conf, 4),
            probabilities=sorted_probs,
        )


_default_classifier = IntentClassifier()


def classify_intent(
    text: str,
    *,
    has_documents: bool = False,
    has_images: bool = False,
) -> IntentPrediction:
    return _default_classifier.predict(
        text,
        has_documents=has_documents,
        has_images=has_images,
    )
