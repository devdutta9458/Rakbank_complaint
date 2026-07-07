#!/usr/bin/env python3
"""
LinkedIn OAuth 2.0 token helper.

LinkedIn access tokens for the Community Management API are long-lived
(~60 days) but not permanent, and there is no silent refresh for member
tokens — you re-run the authorization-code flow to mint a new one. This
script walks that flow interactively:

    1. Prints the authorization URL. Open it, sign in as a RAKBANK page
       admin, and approve the requested scopes.
    2. LinkedIn redirects to LINKEDIN_REDIRECT_URI with ?code=...&state=...
       Paste the code (or the whole redirect URL) back here.
    3. The script exchanges the code for an access_token (+ refresh_token
       where the app is enrolled in refresh tokens) and prints the value
       to drop into LINKEDIN_ACCESS_TOKEN.

Usage:
    LINKEDIN_CLIENT_ID=... LINKEDIN_CLIENT_SECRET=... \
        python scripts/refresh_linkedin_token.py

Requires: httpx  (pip install httpx)

This is an operator utility — it is never imported by the app and never
runs in Lambda.
"""
import os
import secrets
import sys
import urllib.parse

import httpx

AUTH_URL = "https://www.linkedin.com/oauth/v2/authorization"
TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken"

# Scopes needed to read organization mentions and post comments.
# r_organization_social  → read comments/shares on the org's posts
# r_organization_mentions → read posts that @-mention the org
# rw_organization_admin   → org lookup / admin context
DEFAULT_SCOPES = "r_organization_social r_organization_mentions rw_organization_admin"


def _env(name: str, required: bool = True) -> str:
    val = os.getenv(name, "").strip()
    if required and not val:
        sys.exit(f"error: {name} is not set (export it or add it to backend/.env)")
    return val


def _extract_code(raw: str) -> str:
    """Accept either a bare ?code value or the full redirect URL."""
    raw = raw.strip()
    if raw.startswith("http"):
        qs = urllib.parse.urlparse(raw).query
        params = urllib.parse.parse_qs(qs)
        if "error" in params:
            sys.exit(f"authorization failed: {params.get('error_description', params['error'])}")
        code = params.get("code", [""])[0]
        if not code:
            sys.exit("no ?code= found in the pasted URL")
        return code
    return raw


def main() -> None:
    client_id = _env("LINKEDIN_CLIENT_ID")
    client_secret = _env("LINKEDIN_CLIENT_SECRET")
    redirect_uri = os.getenv(
        "LINKEDIN_REDIRECT_URI", "http://localhost:8000/auth/linkedin/callback"
    )
    scopes = os.getenv("LINKEDIN_SCOPES", DEFAULT_SCOPES)
    state = secrets.token_urlsafe(16)

    auth_params = urllib.parse.urlencode({
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "state": state,
        "scope": scopes,
    })
    print("\n1) Open this URL, approve access, then copy the redirect URL you land on:\n")
    print(f"   {AUTH_URL}?{auth_params}\n")
    print(f"   (expected state for CSRF check: {state})\n")

    pasted = input("2) Paste the ?code value or the full redirect URL here:\n   > ")
    code = _extract_code(pasted)

    print("\n3) Exchanging authorization code for an access token…")
    resp = httpx.post(
        TOKEN_URL,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "client_id": client_id,
            "client_secret": client_secret,
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        timeout=30,
    )
    if resp.status_code != 200:
        sys.exit(f"token exchange failed ({resp.status_code}): {resp.text}")

    payload = resp.json()
    access_token = payload.get("access_token", "")
    expires_in = payload.get("expires_in", 0)
    refresh_token = payload.get("refresh_token")

    print("\n✅ Success. Add this to backend/.env:\n")
    print(f"LINKEDIN_ACCESS_TOKEN={access_token}")
    if refresh_token:
        print(f"# refresh_token (store securely): {refresh_token}")
    days = round(expires_in / 86400, 1) if expires_in else "?"
    print(f"\n   Token valid for ~{days} days ({expires_in}s). Re-run this script before it lapses.")


if __name__ == "__main__":
    main()
