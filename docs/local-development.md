# Local development

Run these commands from the repository root, `/home/corey/FluencyLab`.

The Firestore and Auth emulators keep data in memory. Stopping them drops that data, so load the sample catalog again after every start (pass `--export-on-exit` / `--import` to `firebase emulators:start` if you want to persist local Auth accounts or Firestore state across restarts).

## Prerequisites

- Go 1.25 or newer
- Java 21 or newer. The Firestore emulator runs on the JVM.
- The Firebase CLI (`firebase`).

```bash
java -version
firebase --version
```

## Quick start (all services)

Start the Firebase emulators, seed the sample catalog, and launch the Go API and Vite web app in one command:

```bash
make dev
```

This runs [scripts/dev-local.sh](../scripts/dev-local.sh) (pass `./scripts/dev-local.sh --verbose` to stream service logs directly to your terminal; otherwise logs are written to `/tmp/fluencylab-dev/`). It stays open until you press `Ctrl+C`, or you can stop the stack (and any orphaned emulator/API/Vite listeners) from another terminal with:

```bash
make dev-stop
```

If you prefer running each service in its own terminal, follow the individual steps below.

## 1. Start the emulators

```bash
make emulator
```

This runs `firebase emulators:start --only firestore,auth --project hablacraft-local`. Firestore listens on `127.0.0.1:8080`, Firebase Auth listens on `127.0.0.1:9099`, and the Emulator UI is available at `http://127.0.0.1:4000`. Leave this terminal open. The emulators are ready when the log says all emulators are ready.

`firebase.json` configures the Auth (`9099`), Firestore (`8080`), and Emulator UI (`4000`) ports. `.firebaserc` selects the local project id `hablacraft-local`.

## 2. Load the sample data

In a second terminal, from the same repository root, after the emulator is ready:

```bash
make seed-local
```

On first use this copies `services/api/.env.example` to `services/api/.env`. The API and the seeder read that file. It sets:

```env
APP_ENV=local
GCP_PROJECT_ID=hablacraft-local
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
PORT=8000
```

`services/api` refuses to start if `FIREBASE_AUTH_EMULATOR_HOST` is set outside `APP_ENV=local`. The seeder refuses to run when `FIRESTORE_EMULATOR_HOST` is empty, so it cannot write to cloud Firestore.

It upserts `services/api/fixtures/sample_cooking/res_cooking_vocab_01.json` into the `resources` collection. That document is the global cooking vocabulary resource `VOCAB-8DFE31A04C92B7E1`. If `services/api/fixtures/sample_cooking/mod_spanish_cooking.json` is present, `cmd/seed` upserts that module too. If `agents/assets/manifest.json` is present, it also seeds the Firestore emulator's `media_assets` collection from that manifest. Missing module or manifest files are skipped cleanly.

Run `make seed-local` again any time you restart the emulator.

## 3. Start the Go service

In a third terminal, from the repository root, after the emulator is ready and the sample data is loaded:

```bash
make api
```

`make api` creates `services/api/.env` from `services/api/.env.example` on first use, then starts the Go service with `go run ./cmd/api` inside `services/api`. Leave this terminal open. The service is ready when the log says `api listening` on `:8000`.

It listens on `http://localhost:8000`, reads Firestore through `FIRESTORE_EMULATOR_HOST`, and verifies Auth ID tokens against `FIREBASE_AUTH_EMULATOR_HOST` (zero live Google OAuth credentials needed). With the emulators running, health reports `firestore_mode: emulator`.

```bash
curl http://localhost:8000/health
curl "http://localhost:8000/v1/modules?visibility=global&language=es"
# Protected resource routes require an Auth Emulator ID token (returns 401 without one):
curl -H "Authorization: Bearer <id-token>" http://localhost:8000/v1/resources/VOCAB-8DFE31A04C92B7E1
```

`GET /health` returns `{"status":"ok"}` while the process is up. A connection error means the service is not running. Stop it with `Ctrl+C` in that terminal, then run `make api` again.

`requests/get-learning-resource.http` also calls `GET /v1/resources/...` for the REST Client extension (requires `Authorization: Bearer <id-token>` when the service is running).

## 4. Web app & offline Google Sign-In

Copy the repo-root `.env.example` to `.env` before starting Vite (if you haven't already):

```bash
cp .env.example .env
```

`.env.example` includes dummy `VITE_FIREBASE_*` values and `VITE_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099` so `apps/web` connects directly to the local Firebase Auth Emulator with zero live Google OAuth credentials.

```bash
make web
```

The Vite dev server is `http://localhost:5173`. `VITE_API_BASE_URL` defaults to `http://localhost:8000`. Leave `VITE_MEDIA_BASE_URL` empty in the repo-root `.env` for offline local study. Set it to the dev Terraform output of the same name when you want illustration URLs to resolve against the media bucket.

To sign in offline, click **Continue with Google** on `/login` — Firebase Auth Emulator opens its built-in account picker where you can create or pick any mock Google account. Emulator accounts reset on restart unless `--export-on-exit` / `--import` is used.

## 5. Vertex AI agent runtime (optional)

Start the shared FastAPI agent runtime when developing or testing `agents/` locally. In deployed environments, `fluencylab-agent-<env>` is private IAM-only and `services/api` is its sole caller.

- **Prerequisites:** `uv` (Python `3.11+`), Application Default Credentials (`gcloud auth application-default login`), and Vertex AI env vars:
  - `GCP_PROJECT_ID` (required for Vertex AI calls, with `aiplatform.googleapis.com` enabled)
  - `VERTEX_LOCATION=global` (or region; defaults to `global`)
  - `GEMINI_MODEL` (optional model override)

```bash
cd agents && GCP_PROJECT_ID="<your-gcp-project-id>" VERTEX_LOCATION=global \
  uv run uvicorn fluencylab_agents.server:app --port 8081 --reload
```

- **Health check (does not initialize Vertex AI):** `curl http://localhost:8081/health` (`{"status":"ok"}`)
- **Internal creator turn endpoint:** `POST http://localhost:8081/v1/resource-creators/vocabulary/turns`
