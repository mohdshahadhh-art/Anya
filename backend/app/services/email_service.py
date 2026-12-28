"""Async transactional email service backed by the Resend HTTP API."""

from __future__ import annotations

import html
import logging
from typing import Protocol

import httpx

from app.core.config import Settings

logger = logging.getLogger("anya.email")
RESEND_API_URL = "https://api.resend.com/emails"


class EmailService(Protocol):
    @property
    def is_configured(self) -> bool: ...

    async def send_verification_email(
        self,
        *,
        to_email: str,
        display_name: str,
        verify_url: str,
    ) -> bool: ...

    async def send_password_reset_email(
        self,
        *,
        to_email: str,
        display_name: str,
        reset_url: str,
    ) -> bool: ...


def _render_email_html(
    *,
    heading: str,
    greeting: str,
    body_text: str,
    cta_label: str,
    cta_url: str,
    footer_note: str,
) -> str:
    safe_heading = html.escape(heading)
    safe_greeting = html.escape(greeting)
    safe_body = html.escape(body_text)
    safe_label = html.escape(cta_label)
    safe_url = html.escape(cta_url, quote=True)
    safe_footer = html.escape(footer_note)

    return f"""<!doctype html>
<html>
  <body style="margin:0;padding:32px;background:#F5F5F5;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#000000;">
    <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E5E5;border-radius:16px;padding:32px;">
      <div style="display:inline-block;background:#B5F800;color:#000000;font-size:12px;font-weight:700;letter-spacing:0.08em;padding:4px 10px;border-radius:6px;margin-bottom:20px;">ANYA</div>
      <h1 style="margin:0 0 12px;font-family:'Manrope',-apple-system,sans-serif;font-size:22px;font-weight:700;color:#000000;">{safe_heading}</h1>
      <p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#000000;">{safe_greeting}</p>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#333333;">{safe_body}</p>
      <a href="{safe_url}" style="display:inline-block;background:#0036FF;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:11px 22px;border-radius:10px;">
        {safe_label}
      </a>
      <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#777777;">{safe_footer}</p>
    </div>
  </body>
</html>"""


class ResendEmailService:
    """Sends verification & password reset emails via Resend API."""

    def __init__(self, settings: Settings) -> None:
        self._api_key = (settings.resend_api_key or "").strip()
        self._from_email = settings.resend_from_email.strip()

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key)

    async def _send(self, *, to_email: str, subject: str, html_body: str, text_body: str) -> bool:
        if not self.is_configured:
            logger.warning("RESEND_API_KEY not configured; email not sent (subject=%s).", subject)
            return False

        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                response = await client.post(
                    RESEND_API_URL,
                    headers={
                        "Authorization": f"Bearer {self._api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "from": self._from_email,
                        "to": [to_email],
                        "subject": subject,
                        "html": html_body,
                        "text": text_body,
                    },
                )
            if 200 <= response.status_code < 300:
                logger.info("Email delivered via Resend (subject=%s, status=%s).", subject, response.status_code)
                return True
            logger.warning(
                "Resend rejected email (subject=%s, status=%s). "
                "Note: Resend sandbox sender only delivers to verified owner email until a custom domain is added.",
                subject,
                response.status_code,
            )
            return False
        except Exception:
            logger.exception("Failed to send email via Resend (subject=%s).", subject)
            return False

    async def send_verification_email(
        self,
        *,
        to_email: str,
        display_name: str,
        verify_url: str,
    ) -> bool:
        html_body = _render_email_html(
            heading="Verify your email address",
            greeting=f"Hi {display_name},",
            body_text="Welcome to ANYA — Your Intelligent AI Companion. Click the button below to verify your email address. This link expires in 24 hours.",
            cta_label="Verify email",
            cta_url=verify_url,
            footer_note="If you did not create an ANYA account, you can safely ignore this email.",
        )
        text_body = f"Hi {display_name},\n\nVerify your ANYA email address:\n{verify_url}\n\nThis link expires in 24 hours."
        return await self._send(
            to_email=to_email,
            subject="Verify your ANYA account",
            html_body=html_body,
            text_body=text_body,
        )

    async def send_password_reset_email(
        self,
        *,
        to_email: str,
        display_name: str,
        reset_url: str,
    ) -> bool:
        html_body = _render_email_html(
            heading="Reset your password",
            greeting=f"Hi {display_name},",
            body_text="We received a request to reset your ANYA password. Use the button below to choose a new password. This link expires in 1 hour and can only be used once.",
            cta_label="Reset password",
            cta_url=reset_url,
            footer_note="If you did not request a password reset, you can safely ignore this email.",
        )
        text_body = f"Hi {display_name},\n\nReset your ANYA password:\n{reset_url}\n\nThis link expires in 1 hour."
        return await self._send(
            to_email=to_email,
            subject="Reset your ANYA password",
            html_body=html_body,
            text_body=text_body,
        )
