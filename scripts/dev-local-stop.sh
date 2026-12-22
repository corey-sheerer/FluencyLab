#!/usr/bin/env bash
# Cleanly stop the FluencyLab local development stack started by `scripts/dev-local.sh`
# (`make dev`), and clean up any orphaned FluencyLab emulator/API/Vite listeners on
# ports 8080, 9099, 4000, 8000, and 5173.
#
# Usage:
#   ./scripts/dev-local-stop.sh
#   make dev-stop

set -euo pipefail

STATE_DIR="${TMPDIR:-/tmp}/fluencylab-dev"
PID_FILE="${STATE_DIR}/pids"
DEV_PORTS=(8080 9099 4000 8000 5173)

kill_tree() {
  local sig="$1"
  local pid="$2"
  local child
  for child in $(pgrep -P "${pid}" 2>/dev/null || true); do
    kill_tree "${sig}" "${child}"
  done
  kill "-${sig}" "${pid}" 2>/dev/null || true
}

port_open() {
  local port="$1"
  (echo >/dev/tcp/127.0.0.1/"${port}") >/dev/null 2>&1
}

pids_on_port() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -tlnp "sport = :${port}" 2>/dev/null \
      | grep -oE 'pid=[0-9]+' \
      | cut -d= -f2 \
      | sort -u || true
  elif command -v lsof >/dev/null 2>&1; then
    lsof -ti "tcp:${port}" -sTCP:LISTEN 2>/dev/null | sort -u || true
  fi
}

is_fluencylab_dev_process() {
  local pid="$1"
  local cmd cwd
  cmd="$(ps -p "${pid}" -o args= 2>/dev/null || true)"
  cwd="$(readlink "/proc/${pid}/cwd" 2>/dev/null || true)"
  case "${cwd}" in
    *FluencyLab*)
      return 0
      ;;
  esac
  case "${cmd}" in
    *cloud-firestore-emulator*|*google.cloud_firestore*|*firebase*|*FluencyLab*|*cmd/api*|*/exe/api*|*vite*)
      return 0
      ;;
    *)
      return 1
      ;;
  esac
}

STOPPED_ANY=false

# 1. Stop processes recorded by dev-local.sh (if present).
if [[ -f "${PID_FILE}" ]]; then
  MAIN_PID=""
  CHILD_PIDS=()
  while IFS='=' read -r key val; do
    case "${key}" in
      MAIN_PID) MAIN_PID="${val}" ;;
      CHILD_PID) CHILD_PIDS+=("${val}") ;;
    esac
  done <"${PID_FILE}"

  if [[ -n "${MAIN_PID}" ]] && kill -0 "${MAIN_PID}" 2>/dev/null; then
    echo "Stopping dev-local.sh (PID ${MAIN_PID})..."
    kill -TERM "${MAIN_PID}" 2>/dev/null || true
    STOPPED_ANY=true
    for _ in 1 2 3 4 5; do
      if ! kill -0 "${MAIN_PID}" 2>/dev/null; then
        break
      fi
      sleep 1
    done
  fi

  for pid in "${CHILD_PIDS[@]}"; do
    if [[ -n "${pid}" ]] && kill -0 "${pid}" 2>/dev/null; then
      kill_tree TERM "${pid}"
      STOPPED_ANY=true
    fi
  done

  sleep 1
  for pid in "${CHILD_PIDS[@]}"; do
    if [[ -n "${pid}" ]] && kill -0 "${pid}" 2>/dev/null; then
      kill_tree KILL "${pid}"
    fi
  done

  if [[ -n "${MAIN_PID}" ]] && kill -0 "${MAIN_PID}" 2>/dev/null; then
    kill_tree KILL "${MAIN_PID}"
  fi

  rm -f "${PID_FILE}"
fi

# 2. Sweep any orphaned FluencyLab listeners still holding the local dev ports.
for port in "${DEV_PORTS[@]}"; do
  for pid in $(pids_on_port "${port}"); do
    if is_fluencylab_dev_process "${pid}"; then
      echo "Stopping orphaned FluencyLab process on port ${port} (PID ${pid})..."
      kill_tree TERM "${pid}"
      STOPPED_ANY=true
    else
      echo "Skipping non-FluencyLab process on port ${port} (PID ${pid})." >&2
    fi
  done
done

if [[ "${STOPPED_ANY}" == "true" ]]; then
  sleep 1
  for port in "${DEV_PORTS[@]}"; do
    for pid in $(pids_on_port "${port}"); do
      if is_fluencylab_dev_process "${pid}"; then
        kill_tree KILL "${pid}"
      fi
    done
  done
fi

STILL_OPEN=()
for port in "${DEV_PORTS[@]}"; do
  if port_open "${port}"; then
    STILL_OPEN+=("${port}")
  fi
done

if (( ${#STILL_OPEN[@]} > 0 )); then
  echo "Warning: ports still in use: ${STILL_OPEN[*]}" >&2
  exit 1
fi

if [[ "${STOPPED_ANY}" == "true" ]]; then
  echo "All FluencyLab local services stopped (ports ${DEV_PORTS[*]} are free)."
else
  echo "No FluencyLab local services were running (ports ${DEV_PORTS[*]} are free)."
fi
