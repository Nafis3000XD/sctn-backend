# Change log

Append a dated entry for each durable change. Include affected areas, verification, and deployment or follow-up status.

## 2026-11-20

- Added backend architecture, durable agent memory, executable endpoint inventory and standalone ignore rules for the private source export. Runtime code and migrations are unchanged.

## 2026-11-20 Docker and Vercel packaging

- Root Dockerfile runs Express and Prisma migrations. Vercel runs Express as a function with a separately configured PostgreSQL database.
- The integration workflow includes a Docker stack smoke test. Vercel project creation is separate from this release.

## 2026-11-20 Backend health monitoring

- Added a Docker image health check and removed the duplicate Compose probe. Documented the existing public endpoint and its response codes. The Docker VM smoke job verifies stack startup and readiness.
- Verified the probe against a custom port, HTTP 200, HTTP 503, redirects, and connection refusal. The existing Render endpoint returned HTTP 200. This Docker-only release skips Render auto-deploy.

## 2026-12-08 VM deployment source upload

- Uploaded the independent backend component. Verified 57 backend and 32 frontend tests, both builds and frontend lint. Compose config and a native production-mode proxy, SQLite and assistant smoke test passed. The deployment was not run on a VM.

## 2026-12-08 Groq assistant update

- Route general chat to Groq Qwen 3.8 27B. Load the API key from the backend environment and remove the model container from the VM setup.
- Verified 89 tests, both builds, frontend lint, and a production request with a mocked Groq response. A live request needs an API key.

## 2026-12-08 Performance and cleanup

- Summarize pending corrections for the admin dashboard and notification bell. Give Groq sufficient output space and retry truncated answers within the request deadline. Remove redundant seed scripts and name the chat service for its Groq provider.
- Verified 92 local tests, type checks, lint, frontend build, and local browser flows. Live Groq was checked locally. A separate production-mode Caddy smoke test used a temporary SQLite database and a mocked Groq response. This branch is the paired GitHub source release.

## 2026-12-08 VM branch leftovers

- Removed the empty public-directory placeholder and corrected the setup instructions to reference Groq.
- Checked references against the current VM files.

## 2026-12-09 Hosted sign-in

- Document separate VM accounts and add an operator-only reset for an existing active admin. Revoke that admin’s sessions and reject a sign-in if the verified password changes before issuing a session.
- Verified local unit tests, browser sign-in and error states, and a production-mode Caddy/SQLite smoke test. The optimized VM branch contains the source update.
