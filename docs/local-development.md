# Local development

Run these commands from the repository root, `/home/corey/FluencyLab`.

The Firestore emulator keeps data in memory. Stopping it drops that data, so load the sample again after every start.

## Prerequisites

- Go 1.25 or newer
- Java 21 or newer. The Firestore emulator runs on the JVM.
- The Firebase CLI (`firebase`).

```bash
java -version
firebase --version
```

## 1. Start the emulator

```bash
make emulator
```

This runs `firebase emulators:start --only firestore --project hablacraft-local`. Firestore listens on `127.0.0.1:8080`. Leave this terminal open. The emulator is ready when the log says all emulators are ready.

`firebase.json` selects the Firestore emulator and port. `.firebaserc` selects the local project id `hablacraft-local`.

## 2. Load the sample data

In a second terminal, from the same repository root, after the emulator is ready:

```bash
make seed-local
```

On first use this copies `services/api/.env.example` to `services/api/.env`. The API and the seeder read that file. It sets:

```env
GCP_PROJECT_ID=hablacraft-local
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
PORT=8000
```

The seeder refuses to run when `FIRESTORE_EMULATOR_HOST` is empty, so it cannot write to cloud Firestore.

It upserts `services/api/fixtures/sample_cooking/res_cooking_vocab_01.json` into the `resources` collection. That document is the global cooking vocabulary resource `VOCAB-8DFE31A04C92B7E1`. If `services/api/fixtures/sample_cooking/mod_spanish_cooking.json` is present, the seeder upserts that module too. A missing module file is skipped.

Run `make seed-local` again any time you restart the emulator.

## 3. Start the Go service

In a third terminal, from the repository root, after the emulator is ready and the sample data is loaded:

```bash
make api
```

`make api` creates `services/api/.env` from `services/api/.env.example` on first use, then starts the Go service with `go run ./cmd/api` inside `services/api`. Leave this terminal open. The service is ready when the log says `api listening` on `:8000`.

It listens on `http://localhost:8000` and reads Firestore through `FIRESTORE_EMULATOR_HOST`. With the emulator running, health reports `firestore_mode: emulator`.

```bash
curl http://localhost:8000/health
curl http://localhost:8000/v1/resources/VOCAB-8DFE31A04C92B7E1
```

`GET /health` returns `{"status":"ok"}` while the process is up. A connection error means the service is not running. Stop it with `Ctrl+C` in that terminal, then run `make api` again.

The same resource call is in `requests/get-learning-resource.http` for the REST Client extension. Send it only while this service is running.

## Web app

```bash
make web
```

The Vite dev server is `http://localhost:5173`. `VITE_API_BASE_URL` defaults to `http://localhost:8000`. Leave `VITE_MEDIA_BASE_URL` empty in the repo-root `.env` for offline local study. Set it to the dev Terraform output of the same name when you want illustration URLs to resolve against the media bucket.
