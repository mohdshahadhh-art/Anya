"""Aggregates API v1 routers."""

from fastapi import APIRouter

from app.api.v1 import admin, attachments, auth, conversations, documents, health, intents, messages, settings, voice

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(conversations.router)
api_v1_router.include_router(messages.router)
api_v1_router.include_router(documents.router)
api_v1_router.include_router(attachments.router)
api_v1_router.include_router(intents.router)
api_v1_router.include_router(voice.router)
api_v1_router.include_router(settings.router)
api_v1_router.include_router(admin.router)
