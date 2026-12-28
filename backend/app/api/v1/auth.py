"""Authentication, registration, session rotation, email verification, and reset routes."""

from __future__ import annotations

from urllib.parse import urlencode

from fastapi import APIRouter, Request, Response, status
from sqlalchemy import select

from app.api.deps import CurrentUserDep, DBSessionDep, EmailServiceDep
from app.core.config import get_settings
from app.core.exceptions import UnauthorizedError
from app.core.rate_limit import check_rate_limit, client_rate_key
from app.core.security import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    REFRESH_COOKIE_PATH,
)
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    StatusMessageResponse,
    UpdateProfileRequest,
    VerifyEmailRequest,
)
from app.schemas.user import UserRead
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_auth_cookies(response: Response, *, access_token: str, refresh_token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.access_token_expire_minutes * 60,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.refresh_token_expire_days * 86400,
        path=REFRESH_COOKIE_PATH,
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(key=ACCESS_COOKIE_NAME, path="/")
    response.delete_cookie(key=REFRESH_COOKIE_NAME, path=REFRESH_COOKIE_PATH)


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user account",
)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: DBSessionDep,
    email_service: EmailServiceDep,
) -> AuthResponse:
    check_rate_limit(client_rate_key(request, "register"), max_requests=10, window_seconds=60)
    settings = get_settings()

    user = auth_service.register_user(
        db,
        email=payload.email,
        display_name=payload.display_name,
        password=payload.password,
    )
    access_token, refresh_token = auth_service.issue_session_tokens(
        db,
        user=user,
        settings=settings,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_auth_cookies(response, access_token=access_token, refresh_token=refresh_token)

    verify_token = auth_service.issue_action_token(
        db,
        user_id=user.id,
        purpose="email_verify",
        expire_hours=settings.email_verify_expire_hours,
    )
    verify_url = f"{settings.frontend_url.rstrip('/')}/?{urlencode({'verify_token': verify_token})}"
    email_sent = await email_service.send_verification_email(
        to_email=user.email,
        display_name=user.display_name,
        verify_url=verify_url,
    )

    msg = (
        "Account created. Please check your inbox to verify your email."
        if email_sent
        else "Account created. Verification email could not be delivered right now (check Resend configuration)."
    )
    return AuthResponse(
        user=UserRead.model_validate(user),
        message=msg,
        email_sent=email_sent,
    )


@router.post("/login", response_model=AuthResponse, summary="Sign in with email and password")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: DBSessionDep,
) -> AuthResponse:
    check_rate_limit(client_rate_key(request, "login"), max_requests=12, window_seconds=60)
    settings = get_settings()

    user = auth_service.authenticate_user(db, email=payload.email, password=payload.password)
    access_token, refresh_token = auth_service.issue_session_tokens(
        db,
        user=user,
        settings=settings,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_auth_cookies(response, access_token=access_token, refresh_token=refresh_token)
    return AuthResponse(user=UserRead.model_validate(user))


@router.post("/refresh", response_model=AuthResponse, summary="Rotate refresh session cookie")
def refresh(
    request: Request,
    response: Response,
    db: DBSessionDep,
) -> AuthResponse:
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw_refresh:
        _clear_auth_cookies(response)
        raise UnauthorizedError("No active refresh session.")

    settings = get_settings()
    try:
        user, access_token, new_refresh = auth_service.rotate_refresh_session(
            db,
            raw_refresh_token=raw_refresh,
            settings=settings,
            user_agent=request.headers.get("User-Agent"),
        )
    except UnauthorizedError:
        _clear_auth_cookies(response)
        raise

    _set_auth_cookies(response, access_token=access_token, refresh_token=new_refresh)
    return AuthResponse(user=UserRead.model_validate(user))


@router.post("/logout", response_model=StatusMessageResponse, summary="Sign out current session")
def logout(request: Request, response: Response, db: DBSessionDep) -> StatusMessageResponse:
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    auth_service.revoke_refresh_session(db, raw_refresh_token=raw_refresh)
    _clear_auth_cookies(response)
    return StatusMessageResponse(message="Signed out successfully.")


@router.post(
    "/logout-all",
    response_model=StatusMessageResponse,
    summary="Sign out from all active sessions",
)
def logout_all(
    response: Response,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> StatusMessageResponse:
    auth_service.revoke_all_user_sessions(db, user_id=current_user.user_id)
    _clear_auth_cookies(response)
    return StatusMessageResponse(message="Signed out of all devices.")


@router.get("/me", response_model=UserRead, summary="Get currently authenticated user")
def get_me(db: DBSessionDep, current_user: CurrentUserDep) -> UserRead:
    user = db.execute(select(User).where(User.id == current_user.user_id)).scalar_one()
    return UserRead.model_validate(user)


@router.patch("/profile", response_model=UserRead, summary="Update display name")
def update_profile(
    payload: UpdateProfileRequest,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> UserRead:
    user = db.execute(select(User).where(User.id == current_user.user_id)).scalar_one()
    updated = auth_service.update_display_name(db, user=user, display_name=payload.display_name)
    return UserRead.model_validate(updated)


@router.post(
    "/change-password",
    response_model=StatusMessageResponse,
    summary="Change password and rotate sessions",
)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    db: DBSessionDep,
    current_user: CurrentUserDep,
) -> StatusMessageResponse:
    user = db.execute(select(User).where(User.id == current_user.user_id)).scalar_one()
    auth_service.authenticate_user(db, email=user.email, password=payload.current_password)
    auth_service.update_password_and_revoke_sessions(
        db,
        user=user,
        new_password=payload.new_password,
    )
    settings = get_settings()
    access_token, refresh_token = auth_service.issue_session_tokens(
        db,
        user=user,
        settings=settings,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_auth_cookies(response, access_token=access_token, refresh_token=refresh_token)
    return StatusMessageResponse(message="Password updated and other devices signed out.")


@router.post(
    "/verify-email",
    response_model=AuthResponse,
    summary="Verify email using single-use token",
)
def verify_email(payload: VerifyEmailRequest, db: DBSessionDep) -> AuthResponse:
    user = auth_service.consume_action_token(
        db,
        raw_token=payload.token,
        purpose="email_verify",
    )
    updated = auth_service.mark_email_verified(db, user=user)
    return AuthResponse(
        user=UserRead.model_validate(updated),
        message="Email address verified.",
    )


@router.post(
    "/resend-verification",
    response_model=StatusMessageResponse,
    summary="Resend verification email for signed-in user",
)
async def resend_verification(
    request: Request,
    db: DBSessionDep,
    current_user: CurrentUserDep,
    email_service: EmailServiceDep,
) -> StatusMessageResponse:
    check_rate_limit(client_rate_key(request, "resend_verify"), max_requests=5, window_seconds=60)
    user = db.execute(select(User).where(User.id == current_user.user_id)).scalar_one()
    if user.email_verified:
        return StatusMessageResponse(message="Your email is already verified.", email_sent=False)

    settings = get_settings()
    verify_token = auth_service.issue_action_token(
        db,
        user_id=user.id,
        purpose="email_verify",
        expire_hours=settings.email_verify_expire_hours,
    )
    verify_url = f"{settings.frontend_url.rstrip('/')}/?{urlencode({'verify_token': verify_token})}"
    email_sent = await email_service.send_verification_email(
        to_email=user.email,
        display_name=user.display_name,
        verify_url=verify_url,
    )
    msg = (
        "Verification email sent. Check your inbox."
        if email_sent
        else "Could not deliver email right now. Check Resend sender/domain settings."
    )
    return StatusMessageResponse(message=msg, email_sent=email_sent)


@router.post(
    "/forgot-password",
    response_model=StatusMessageResponse,
    summary="Request password reset email (non-enumerating)",
)
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: DBSessionDep,
    email_service: EmailServiceDep,
) -> StatusMessageResponse:
    check_rate_limit(client_rate_key(request, "forgot_password"), max_requests=8, window_seconds=60)
    settings = get_settings()

    user = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()
    if user is not None and user.is_active:
        reset_token = auth_service.issue_action_token(
            db,
            user_id=user.id,
            purpose="password_reset",
            expire_hours=settings.password_reset_expire_hours,
        )
        reset_url = f"{settings.frontend_url.rstrip('/')}/?{urlencode({'reset_token': reset_token})}"
        await email_service.send_password_reset_email(
            to_email=user.email,
            display_name=user.display_name,
            reset_url=reset_url,
        )

    # Generic response prevents email enumeration.
    return StatusMessageResponse(
        message="If an account exists for that email, a password reset link has been sent."
    )


@router.post(
    "/reset-password",
    response_model=StatusMessageResponse,
    summary="Reset password with single-use token and revoke all sessions",
)
def reset_password(
    payload: ResetPasswordRequest,
    response: Response,
    db: DBSessionDep,
) -> StatusMessageResponse:
    user = auth_service.consume_action_token(
        db,
        raw_token=payload.token,
        purpose="password_reset",
    )
    auth_service.update_password_and_revoke_sessions(
        db,
        user=user,
        new_password=payload.new_password,
    )
    _clear_auth_cookies(response)
    return StatusMessageResponse(message="Password reset successfully. You can now sign in.")
