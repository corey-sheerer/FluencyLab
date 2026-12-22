.PHONY: dev dev-stop emulator api seed-local openapi web

dev:
	./scripts/dev-local.sh

dev-stop:
	./scripts/dev-local-stop.sh

emulator:
	firebase emulators:start --only firestore,auth --project hablacraft-local

api: services/api/.env
	cd services/api && go run ./cmd/api

seed-local: services/api/.env
	cd services/api && go run ./cmd/seed

openapi:
	@test -f services/api/openapi.json && echo services/api/openapi.json

web-api-types:
	cd apps/web && npm run generate:api

web:
	cd apps/web && npm run dev

services/api/.env: services/api/.env.example
	cp services/api/.env.example services/api/.env
