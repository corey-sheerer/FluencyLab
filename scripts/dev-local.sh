#!/usr/bin/env bash
# Start the full FluencyLab local development stack in one command:
#   1. Firebase Emulators (Firestore :8080, Auth :9099, UI :4000)
#   2. Local sample catalog seed (`make seed-local`)
#   3. Go API (`make api` on :8000)
#   4. Vite web app (`make web` on :5173)
#
# Stays running until you press Ctrl+C or run `./scripts/dev-local-stop.sh` (`make dev-stop`).
#
# Usage:
#   ./scripts/dev-local.sh            # Clean status output; service logs in /tmp/fluencylab-dev/
#   ./scripts/dev-local.sh --verbose  # Stream all service logs to stdout/stderr

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
STATE_DIR="${TMPDIR:-/tmp}/fluencylab-dev"
PID_FILE="${STATE_DIR}/pids"
VERBOSE=false

for arg in "$@"; do
  case "$arg" in
    -v|--verbose) VERBOSE=true ;;
    -h|--help)
      sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (try --help)" >&2
      exit 2
      ;;
  esac
done

mkdir -p "${STATE_DIR}"

PIDS=()
CLEANED_UP=false
STOP_REQUESTED=false

kill_tree() {
  local sig="$1"
  local pid="$2"
  local child
  for child in $(pgrep -P "${pid}" 2>/dev/null || true); do
    kill_tree "${sig}" "${child}"
  done
  kill "-${sig}" "${pid}" 2>/dev/null || true
}

write_pid_file() {
  {
    echo "MAIN_PID=$$"
    for pid in "${PIDS[@]}"; do
      echo "CHILD_PID=${pid}"
    done
  } >"${PID_FILE}"
}

cleanup() {
  if [[ "${CLEANED_UP}" == "true" ]]; then
    return
  fi
  CLEANED_UP=true
  echo ""
  echo "Stopping FluencyLab local services..."
  for pid in "${PIDS[@]}"; do
    if kill -0 "${pid}" 2>/dev/null; then
      kill_tree TERM "${pid}"
    fi
  done
  sleep 1
  for pid in "${PIDS[@]}"; do
    if kill -0 "${pid}" 2>/dev/null; then
      kill_tree KILL "${pid}"
    fi
  done
  rm -f "${PID_FILE}"
  echo "Stopped."
}

on_signal() {
  STOP_REQUESTED=true
  cleanup
  exit 0
}

trap cleanup EXIT
trap on_signal INT TERM

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: required command '$1' not found on PATH." >&2
    exit 1
  fi
}

port_open() {
  local port="$1"
  (echo >/dev/tcp/127.0.0.1/"${port}") >/dev/null 2>&1
}

check_port_free() {
  local port="$1"
  local name="$2"
  if port_open "${port}"; then
    echo "Error: port ${port} (${name}) is already in use. Run 'make dev-stop' (or stop the existing process) and retry." >&2
    exit 1
  fi
}

wait_for_port() {
  local port="$1"
  local name="$2"
  local pid="$3"
  local log_file="$4"
  local timeout="${5:-45}"
  local elapsed=0

  while ! port_open "${port}"; do
    if ! kill -0 "${pid}" 2>/dev/null; then
      echo "Error: ${name} exited before port ${port} became ready." >&2
      if [[ -f "${log_file}" ]]; then
        echo "--- Last 30 lines of ${log_file} ---" >&2
        tail -n 30 "${log_file}" >&2
      fi
      exit 1
    fi
    if (( elapsed >= timeout )); then
      echo "Error: timed out after ${timeout}s waiting for ${name} on port ${port}." >&2
      if [[ -f "${log_file}" ]]; then
        echo "--- Last 30 lines of ${log_file} ---" >&2
        tail -n 30 "${log_file}" >&2
      fi
      exit 1
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done
}

wait_for_http() {
  local url="$1"
  local name="$2"
  local pid="$3"
  local log_file="$4"
  local timeout="${5:-45}"
  local elapsed=0

  while ! curl -fsS "${url}" >/dev/null 2>&1; do
    if ! kill -0 "${pid}" 2>/dev/null; then
      echo "Error: ${name} exited before ${url} became ready." >&2
      if [[ -f "${log_file}" ]]; then
        echo "--- Last 30 lines of ${log_file} ---" >&2
        tail -n 30 "${log_file}" >&2
      fi
      exit 1
    fi
    if (( elapsed >= timeout )); then
      echo "Error: timed out after ${timeout}s waiting for ${name} at ${url}." >&2
      if [[ -f "${log_file}" ]]; then
        echo "--- Last 30 lines of ${log_file} ---" >&2
        tail -n 30 "${log_file}" >&2
      fi
      exit 1
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done
}

start_bg() {
  local log_file="$1"
  shift
  if [[ "${VERBOSE}" == "true" ]]; then
    "$@" > >(tee "${log_file}") 2>&1 &
  else
    "$@" >"${log_file}" 2>&1 &
  fi
}

cd "${REPO_ROOT}"

for cmd in firebase java go npm curl make; do
  require_cmd "${cmd}"
done

check_port_free 8080 "Firestore emulator"
check_port_free 9099 "Firebase Auth emulator"
check_port_free 4000 "Firebase Emulator UI"
check_port_free 8000 "Go API"
check_port_free 5173 "Vite web app"

if [[ ! -f "${REPO_ROOT}/.env" ]]; then
  echo "Creating .env from .env.example..."
  cp "${REPO_ROOT}/.env.example" "${REPO_ROOT}/.env"
fi

if [[ ! -f "${REPO_ROOT}/services/api/.env" ]]; then
  echo "Creating services/api/.env from services/api/.env.example..."
  cp "${REPO_ROOT}/services/api/.env.example" "${REPO_ROOT}/services/api/.env"
fi

write_pid_file

echo "[1/4] Starting Firebase emulators (Firestore :8080, Auth :9099, UI :4000)..."
start_bg "${STATE_DIR}/emulator.log" make emulator
EMULATOR_PID=$!
PIDS+=("${EMULATOR_PID}")
write_pid_file
wait_for_port 8080 "Firestore emulator" "${EMULATOR_PID}" "${STATE_DIR}/emulator.log" 60
wait_for_port 9099 "Firebase Auth emulator" "${EMULATOR_PID}" "${STATE_DIR}/emulator.log" 30

echo "[2/4] Seeding local sample catalog..."
if [[ "${VERBOSE}" == "true" ]]; then
  make seed-local 2>&1 | tee "${STATE_DIR}/seed.log"
else
  if ! make seed-local >"${STATE_DIR}/seed.log" 2>&1; then
    echo "Error: seed-local failed:" >&2
    cat "${STATE_DIR}/seed.log" >&2
    exit 1
  fi
fi

echo "[3/4] Starting Go API (:8000)..."
start_bg "${STATE_DIR}/api.log" make api
API_PID=$!
PIDS+=("${API_PID}")
write_pid_file
wait_for_http "http://127.0.0.1:8000/health" "Go API" "${API_PID}" "${STATE_DIR}/api.log" 45

echo "[4/4] Starting Vite web app (:5173)..."
start_bg "${STATE_DIR}/web.log" make web
WEB_PID=$!
PIDS+=("${WEB_PID}")
write_pid_file
wait_for_http "http://127.0.0.1:5173" "Vite web app" "${WEB_PID}" "${STATE_DIR}/web.log" 45

echo ""
echo "FluencyLab local stack is ready:"
echo "  Web app:      http://localhost:5173"
echo "  API:          http://localhost:8000  (health: http://localhost:8000/health)"
echo "  Emulator UI:  http://127.0.0.1:4000"
echo "  Logs:         ${STATE_DIR}/{emulator,seed,api,web}.log"
echo ""
echo "Press Ctrl+C (or run 'make dev-stop' in another terminal) to stop all services."

WARNED_EMULATOR=false
WARNED_API=false
WARNED_WEB=false

# Stay open until the user explicitly cancels (Ctrl+C / SIGTERM / make dev-stop).
while [[ "${STOP_REQUESTED}" == "false" ]]; do
  if [[ "${WARNED_EMULATOR}" == "false" ]] && ! kill -0 "${EMULATOR_PID}" 2>/dev/null; then
    echo "Warning: Firebase emulators exited unexpectedly. Check ${STATE_DIR}/emulator.log" >&2
    WARNED_EMULATOR=true
  fi
  if [[ "${WARNED_API}" == "false" ]] && ! kill -0 "${API_PID}" 2>/dev/null; then
    echo "Warning: Go API exited unexpectedly. Check ${STATE_DIR}/api.log" >&2
    WARNED_API=true
  fi
  if [[ "${WARNED_WEB}" == "false" ]] && ! kill -0 "${WEB_PID}" 2>/dev/null; then
    echo "Warning: Vite web app exited unexpectedly. Check ${STATE_DIR}/web.log" >&2
    WARNED_WEB=true
  fi
  sleep 2 &
  wait $! || true
done
