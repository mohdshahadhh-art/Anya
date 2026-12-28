"""Intent classification inspection endpoint."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import CurrentUserDep
from app.schemas.admin import IntentClassifyRequest, IntentClassifyResponse
from app.services.intent_service import classify_intent

router = APIRouter(prefix="/intents", tags=["Intent Classification"])


@router.post(
    "/classify",
    response_model=IntentClassifyResponse,
    summary="Classify a prompt using ANYA's Naive Bayes ML intent classifier",
)
def classify_prompt(
    payload: IntentClassifyRequest,
    _current_user: CurrentUserDep,
) -> IntentClassifyResponse:
    prediction = classify_intent(payload.text)
    return IntentClassifyResponse(
        intent=prediction.intent,
        confidence=prediction.confidence,
        probabilities=prediction.probabilities,
    )
