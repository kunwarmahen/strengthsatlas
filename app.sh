#!/usr/bin/env bash
# Manage only the server instance started by this script.
set -euo pipefail
umask 077

project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
run_dir="$project_dir/.run"
pid_file="$run_dir/app.pid"
log_file="$run_dir/app.log"
mkdir -p -- "$run_dir"
command -v flock >/dev/null || { echo 'This script requires flock (util-linux).' >&2; exit 1; }
exec 9>"$run_dir/control.lock"
flock -w 10 9 || { echo 'Another start/stop command is in progress.' >&2; exit 1; }

# Linux process start time prevents a stale PID file from targeting a reused PID.
process_stamp() {
  local pid="$1" stat rest
  local -a fields
  [[ "$pid" =~ ^[1-9][0-9]*$ && -r "/proc/$pid/stat" ]] || return 1
  read -r stat < "/proc/$pid/stat" || return 1
  rest="${stat##*) }"
  read -r -a fields <<< "$rest"
  [[ "${fields[0]:-Z}" != Z && -n "${fields[19]:-}" ]] || return 1
  printf '%s' "${fields[19]}"
}

running() {
  [[ -f "$pid_file" ]] || return 1
  read -r app_pid app_stamp < "$pid_file" || return 1
  [[ "$app_pid" =~ ^[1-9][0-9]*$ && "$app_stamp" =~ ^[0-9]+$ ]] || return 1
  local actual_stamp
  actual_stamp="$(process_stamp "$app_pid")" || return 1
  [[ "$actual_stamp" == "$app_stamp" ]]
}

start_app() {
  if running; then echo "Already running (PID $app_pid)."; return; fi
  command -v node >/dev/null || { echo 'Install Node.js 20.12 or later first.' >&2; return 1; }
  node -e 'const [major,minor]=process.versions.node.split(".").map(Number);process.exit(major>20 || (major===20 && minor>=12) ? 0 : 1)' || { echo 'Node.js 20.12 or later is required.' >&2; return 1; }
  local -a node_args=()
  [[ ! -f "$project_dir/.env" ]] || node_args+=("--env-file=$project_dir/.env")
  cd -- "$project_dir"
  # Overwrite the previous run's log, never print configuration or credentials.
  nohup node "${node_args[@]}" "$project_dir/server.js" </dev/null >"$log_file" 2>&1 9>&- &
  app_pid=$!
  if ! app_stamp="$(process_stamp "$app_pid")"; then
    wait "$app_pid" 2>/dev/null || true
    echo "Startup failed. See $log_file" >&2
    return 1
  fi
  printf '%s %s\n' "$app_pid" "$app_stamp" > "$pid_file"
  # Wait for the server's listening message, rather than assuming spawn succeeded.
  for ((attempt=0; attempt<50; attempt++)); do
    if ! running; then
      rm -f -- "$pid_file"
      echo "Startup failed (the port may already be in use). See $log_file" >&2
      return 1
    fi
    if grep -q '^Listening on ' "$log_file"; then
      echo "Started (PID $app_pid). Log: $log_file"
      grep -E '^(Strengths Atlas:|LAN:|Listening on )' "$log_file" || true
      return
    fi
    sleep 0.1
  done
  echo "Process started (PID $app_pid), but readiness was not confirmed. See $log_file" >&2
  return 1
}

stop_app() {
  if ! running; then
    rm -f -- "$pid_file"
    echo 'Not running under this script.'
    return
  fi
  local stopped_pid="$app_pid"
  kill -TERM "$stopped_pid" || { echo 'Unable to stop the recorded process.' >&2; return 1; }
  for ((attempt=0; attempt<50; attempt++)); do
    if ! running; then
      rm -f -- "$pid_file"
      echo "Stopped (PID $stopped_pid)."
      return
    fi
    sleep 0.1
  done
  echo "Process $stopped_pid has not stopped yet. Retry stop; no forced kill was sent." >&2
  return 1
}

case "${1:-help}" in
  start) start_app ;;
  stop) stop_app ;;
  restart) stop_app; start_app ;;
  status) if running; then echo "Running (PID $app_pid). Log: $log_file"; else echo 'Not running under this script.'; exit 1; fi ;;
  help|-h|--help) echo "Usage: $0 {start|stop|restart|status}" ;;
  *) echo "Unknown command. Usage: $0 {start|stop|restart|status}" >&2; exit 2 ;;
esac
