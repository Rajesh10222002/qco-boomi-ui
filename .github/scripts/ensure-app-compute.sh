#!/usr/bin/env bash
# Makes sure the Databricks app's compute is running, starting it when it's off.
# Shared by start-databricks-app.yml and deploy-databricks-app.yml.
#
#   bash .github/scripts/ensure-app-compute.sh <app-name>
#
# Exit 0: compute is ACTIVE. Exit 1: it would not start; the ::error:: line says
# what Databricks reported (its own message, not a guess), so the cause is visible
# on the run page without opening the logs.
#
# Starts the app with --no-wait, then polls the app's compute_status itself:
# it can take a few minutes, and the state/message Databricks reports along the
# way is the useful part. Retries a refused or failed start a few times, since
# starts that fail once often work a minute later.
#
# Tunables (env): MAX_TRIES=3  RETRY_PAUSE=60  WAIT_COMPUTE=600  POLL_SECONDS=15

set -uo pipefail

APP="${1:?usage: ensure-app-compute.sh <app-name>}"
MAX_TRIES="${MAX_TRIES:-3}"
RETRY_PAUSE="${RETRY_PAUSE:-60}"
WAIT_COMPUTE="${WAIT_COMPUTE:-600}"
POLL_SECONDS="${POLL_SECONDS:-15}"

# One line, trimmed: fits a ::error:: annotation and never carries a stack of newlines.
one_line() { tr '\r\n' '  ' | sed -e 's/  */ /g' -e 's/^ //' -e 's/ $//' | cut -c1-500; }
say() {
  echo "$1"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$1" >> "$GITHUB_STEP_SUMMARY"; fi
}

SNAP=""
snapshot() { SNAP=$(databricks apps get "$APP" --output json 2>&1); }
field() { jq -r "$1 // empty" <<<"$SNAP" 2>/dev/null; }

if ! snapshot; then
  echo "::error::Could not read app '$APP' from Databricks: $(one_line <<<"$SNAP"). Check DATABRICKS_HOST and DATABRICKS_TOKEN (the token may have expired)." >&2
  exit 1
fi

last_err=""
state=$(field .compute_status.state)
for try in $(seq 1 "$MAX_TRIES"); do
  state=$(field .compute_status.state)
  msg=$(field .compute_status.message)
  echo "Attempt $try of $MAX_TRIES: compute is ${state:-UNKNOWN}${msg:+ ($msg)}"
  if [ "$state" = "ACTIVE" ]; then
    say "- Compute is running."
    exit 0
  fi

  case "$state" in
    STARTING | UPDATING | DEPLOYING) echo "Already starting; waiting for it." ;;
    *)
      echo "Starting '$APP' compute..."
      if ! out=$(databricks apps start "$APP" --no-wait 2>&1); then
        if grep -qi "unknown flag" <<<"$out"; then
          out=$(databricks apps start "$APP" 2>&1)   # older CLI: blocks until done
          rc=$?
        else
          rc=1
        fi
        if [ "${rc:-1}" -ne 0 ]; then
          last_err=$(one_line <<<"$out")
          echo "Databricks refused the start: $last_err"
          [ "$try" -lt "$MAX_TRIES" ] && sleep "$RETRY_PAUSE"
          snapshot || true
          continue
        fi
      fi
      ;;
  esac

  waited=0
  while [ "$waited" -lt "$WAIT_COMPUTE" ]; do
    sleep "$POLL_SECONDS"
    waited=$((waited + POLL_SECONDS))
    snapshot || continue
    state=$(field .compute_status.state)
    msg=$(field .compute_status.message)
    if [ "$state" = "ACTIVE" ]; then
      say "- Compute started (took about ${waited}s)."
      exit 0
    fi
    # ERROR is final for this attempt. STOPPED right after a start request can
    # be lag, so only give up on it after a minute and a half.
    if [ "$state" = "ERROR" ] || { [ "$state" = "STOPPED" ] && [ "$waited" -ge 90 ]; }; then
      break
    fi
  done
  last_err="compute is ${state:-unknown}${msg:+: $msg}"
  echo "Attempt $try did not get compute running ($last_err)."
  [ "$try" -lt "$MAX_TRIES" ] && sleep "$RETRY_PAUSE"
  snapshot || true
done

hint=""
if grep -qiE 'quota|limit|exceed|capacity|exhaust|too many|throttl' <<<"$last_err"; then
  hint=" This looks like the Free Edition compute limit: it resets by itself, then run this again."
fi
app_msg=$(field .app_status.message)
echo "::error::Could not start the app's compute after $MAX_TRIES tries. Databricks said: ${last_err:-no reason given}.${hint}" >&2
say "### The app's compute did not start"
say ""
say "- Databricks said: ${last_err:-no reason given}"
[ -n "$app_msg" ] && say "- App status: $app_msg"
[ -n "$hint" ] && say "-${hint}"
exit 1
