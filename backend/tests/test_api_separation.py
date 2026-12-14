import os

from fastapi.testclient import TestClient

from app.main import app


def test_root_and_health_return_api_json():
    client = TestClient(app)

    root_response = client.get("/")
    assert root_response.status_code == 200
    assert root_response.json() == {
        "service": "Pink Clover Fashion Shop Analytics API",
        "docs": "/docs",
        "health": "/api/health",
    }

    health_response = client.get("/api/health")
    assert health_response.status_code == 200
    assert health_response.json()["status"] == "ok"


def test_lifespan_remains_up_and_allows_login_when_mongodb_unreachable(monkeypatch):
    monkeypatch.setenv("MONGODB_URI", "mongodb://127.0.0.1:27999/?serverSelectionTimeoutMS=200")
    monkeypatch.setenv("ADMIN_USERNAME", "test-owner")
    monkeypatch.setenv("ADMIN_PASSWORD", "secret-pass")
    monkeypatch.setenv("JWT_SECRET", "unit-test-jwt-secret-key-with-sufficient-length")

    with TestClient(app) as client:
        health_response = client.get("/api/health")
        assert health_response.status_code == 200
        body = health_response.json()
        assert body["status"] == "ok"
        assert body["database_connected"] is False

        login_response = client.post(
            "/api/auth/login",
            json={"username": "test-owner", "password": "secret-pass"},
        )
        assert login_response.status_code == 200
        assert login_response.json()["user"]["username"] == "test-owner"


def test_cors_allows_vite_origin_with_credentials():
    client = TestClient(app)

    response = client.options(
        "/api/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert response.headers.get("access-control-allow-credentials") == "true"


def test_cors_allows_cloudflare_pages_origin_and_authorization_header():
    client = TestClient(app)

    response = client.options(
        "/api/auth/me",
        headers={
            "Origin": "https://fashion-recommendation.pages.dev",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )

    assert response.status_code == 200
    assert (
        response.headers.get("access-control-allow-origin")
        == "https://fashion-recommendation.pages.dev"
    )
    assert response.headers.get("access-control-allow-credentials") == "true"


def test_auth_bearer_token_flow_without_cookies(monkeypatch):
    monkeypatch.setenv("ADMIN_USERNAME", "test-owner")
    monkeypatch.setenv("ADMIN_PASSWORD", "secret-pass")
    monkeypatch.setenv("JWT_SECRET", "unit-test-jwt-secret-key-with-sufficient-length")

    login_client = TestClient(app)
    login_response = login_client.post(
        "/api/auth/login",
        json={"username": "test-owner", "password": "secret-pass"},
    )
    assert login_response.status_code == 200
    token = login_response.json().get("access_token")
    assert token

    # Separate client without cookies simulates a cross-origin browser blocking 3rd-party cookies.
    bearer_client = TestClient(app)
    me_response = bearer_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_response.status_code == 200
    assert me_response.json() == {"username": "test-owner", "role": "admin"}

    session_response = bearer_client.get(
        "/api/auth/session",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert session_response.status_code == 200
    assert session_response.json() == {
        "authenticated": True,
        "user": {"username": "test-owner", "role": "admin"},
    }


def test_auth_login_session_and_logout_cookie_flow(monkeypatch):
    monkeypatch.setenv("ADMIN_USERNAME", "test-owner")
    monkeypatch.setenv("ADMIN_PASSWORD", "secret-pass")
    monkeypatch.setenv("JWT_SECRET", "unit-test-jwt-secret-key-with-sufficient-length")

    client = TestClient(app)

    unauthenticated = client.get("/api/auth/session")
    assert unauthenticated.status_code == 200
    assert unauthenticated.json() == {"authenticated": False}

    login_response = client.post(
        "/api/auth/login",
        json={"username": "test-owner", "password": "secret-pass"},
    )
    assert login_response.status_code == 200
    assert login_response.json()["user"]["username"] == "test-owner"
    assert "access_token" in login_response.cookies

    session_response = client.get("/api/auth/session")
    assert session_response.status_code == 200
    assert session_response.json() == {
        "authenticated": True,
        "user": {"username": "test-owner", "role": "admin"},
    }

    logout_response = client.post("/api/auth/logout")
    assert logout_response.status_code == 200

    after_logout = client.get("/api/auth/session")
    assert after_logout.status_code == 200
    assert after_logout.json() == {"authenticated": False}
