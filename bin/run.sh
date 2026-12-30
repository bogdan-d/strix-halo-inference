#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=../config/pins.env
source "$ROOT/config/pins.env"

usage() {
  echo 'Usage: bin/run.sh halogen|gufo|crucible pull|diagnose|start|stop|logs|status|smoke|weights' >&2
  echo '       bin/run.sh halogen|gufo|crucible logs --follow' >&2
  echo '       bin/run.sh crucible release-kv' >&2
  echo '       bin/run.sh halogen|gufo|crucible start [--weights PROFILE] [--wait] (START_TIMEOUT=300 seconds)' >&2
  exit 2
}
ENGINE="${1:-}"
ACTION="${2:-}"
case "$ENGINE" in
  pull|diagnose|start|stop|logs|status|smoke|weights) echo "Engine comes first. Use: bin/run.sh halogen|gufo|crucible $ENGINE" >&2; usage ;;
esac
FOLLOW=()
WAIT=false
DEFAULT_PROFILE=default
DEFAULT_VISION=off
STOP_TIMEOUT=60
if [[ "$ENGINE" == crucible ]]; then
  DEFAULT_PROFILE=mistral-5-nano
  DEFAULT_VISION=on
  STOP_TIMEOUT=130
fi
PROFILE="${WEIGHTS:-$DEFAULT_PROFILE}"
shift "$(( $# >= 2 ? 2 : $# ))"
while (( $# )); do
  case "$1" in
    --follow) [[ "$ACTION" == logs && ${#FOLLOW[@]} == 0 ]] || usage; FOLLOW=(--follow) ;;
    --wait) [[ "$ACTION" == start && "$WAIT" == false ]] || usage; WAIT=true ;;
    --weights) [[ "$ACTION" == start && $# -ge 2 ]] || usage; PROFILE="$2"; shift ;;
    *) usage ;;
  esac
  shift
done
case "$ACTION" in
  pull|diagnose|start|stop|logs|status|smoke|weights) ;;
  release-kv) [[ "$ENGINE" == crucible ]] || usage ;;
  *) usage ;;
esac
case "$ENGINE" in
  halogen) IMAGE="$HALOGEN_IMAGE"; PORT=8731; HEALTH=/health ;;
  gufo) IMAGE="$GUFO_IMAGE"; PORT=8080; HEALTH=/ready ;;
  crucible) IMAGE="$CRUCIBLE_IMAGE"; PORT=8790; HEALTH=/health ;;
  *) echo 'Choose halogen, gufo or crucible.' >&2; usage ;;
esac
NAME="strix-halo-$ENGINE"
MODELS_DIR="${MODELS_DIR:-/home/bogdan/models}"
NPU_MODELS="${NPU_MODELS:-}"
# Holding the fabric clock costs about 2.3 W at idle, so it is held only while Halogen runs NPU models.
FABRIC_CLOCK="${FABRIC_CLOCK:-/usr/local/sbin/halogen-fabric-clock}"
CACHE_ROOT="${CACHE_ROOT:-$HOME/.cache/strix-halo-inference}"
BASE="http://127.0.0.1:$PORT"
if [[ "$WAIT" == true ]]; then
  START_TIMEOUT="${START_TIMEOUT:-300}"
  [[ "$START_TIMEOUT" =~ ^[1-9][0-9]{0,3}$ && "$START_TIMEOUT" -le 3600 ]] || { echo 'START_TIMEOUT must be 1..3600 seconds.' >&2; exit 2; }
fi
case "$ACTION" in
  weights) exec python "$ROOT/bin/weights.py" "$ENGINE" list ;;
  pull) exec podman pull "$IMAGE" ;;
  stop)
    STATUS=0
    podman stop --time "$STOP_TIMEOUT" "$NAME" || STATUS=$?
    # Also clears a profile left by a crashed engine, but never while another engine still serves it.
    if [[ -z "$(podman ps --filter label=io.strix-halo-inference.managed=true --format '{{.Names}}')" ]]; then
      python "$ROOT/bin/pi_profile.py" restore || { echo 'Could not restore the Pi configuration.' >&2; STATUS=1; }
    fi
    # Release even when the container already exited, so a failed NPU start does not keep the clock held.
    if [[ "$ENGINE" == halogen && -x "$FABRIC_CLOCK" ]] && "$FABRIC_CLOCK" status >/dev/null; then
      sudo -n "$FABRIC_CLOCK" release || STATUS=1
    fi
    free -h || true; exit "$STATUS" ;;
  logs)
    podman container exists "$NAME" || { echo "No container logs available for $NAME. It may be stopped and auto-removed." >&2; exit 1; }
    exec podman logs --tail 100 "${FOLLOW[@]}" "$NAME" ;;
  status) exec python "$ROOT/bin/status.py" "$ENGINE" "$NAME" "$BASE$HEALTH" ;;
  release-kv)
    [[ "$(timeout 5 podman ps --filter label=io.strix-halo-inference.managed=true --format '{{.Names}}')" == "$NAME" ]] || {
      echo 'Start Crucible before releasing idle KV memory.' >&2; exit 1
    }
    RESPONSE="$(curl -q --noproxy '*' --fail --silent --show-error --max-time 40 \
      -H 'Content-Type: application/json' --data '{}' "$BASE/v1/crucible/kv-pool/release")"
    python -c 'import json, sys
result = json.load(sys.stdin)
if result.get("supported") is not True:
    sys.exit("This Crucible server cannot release idle KV memory.")
size, pages = result["released_bytes"] / 2**20, result["evicted_pages"]
print(f"Released {size:,.1f} MiB of KV memory. Evicted {pages:,} cached pages.")' <<<"$RESPONSE"
    exit ;;
  smoke)
    curl --fail --silent --show-error --max-time 10 "$BASE$HEALTH" >/dev/null
    MODEL="$(curl --fail --silent --show-error --max-time 10 "$BASE/v1/models" | python -c 'import json,sys; print(json.load(sys.stdin)["data"][0]["id"])')"
    PAYLOAD="$(python -c 'import json,sys
model = sys.argv[1]
# Nano and Inkling can spend the entire short smoke budget on reasoning.
payload = {"model": model, "messages": [{"role":"user","content":"Reply with exactly: ready"}],
           "temperature": 0, "stream": False}
if sys.argv[2] == "crucible":
    payload.update(max_tokens=1024, reasoning_effort="low")
else:
    tokens = 512 if model in ("inkling-2-mini", "inkling-2-mini-vision") else 32
    payload.update(max_tokens=tokens, chat_template_kwargs={"enable_thinking": False})
print(json.dumps(payload))' "$MODEL" "$ENGINE")"
    RESPONSE="$(curl --fail --silent --show-error --max-time 180 "$BASE/v1/chat/completions" -H 'Content-Type: application/json' --data "$PAYLOAD")"
    printf '%s' "$RESPONSE" | python -c 'import json,sys; d=json.load(sys.stdin); assert d["choices"][0]["message"].get("content"), d; print(json.dumps(d,indent=2))'
    exit ;;
esac

[[ "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || { echo 'Use rootless Podman, not sudo.' >&2; exit 1; }
# The NPU is passed to every engine so NPU features need no launcher change. Halogen uses it only when
# NPU_MODELS is set, which also needs a held fabric clock (README, NPU models). The image carries XRT.
GPU=(--device /dev/kfd --device /dev/dri --device /dev/accel/accel0 --ulimit memlock=-1:-1)
if [[ "$(podman info --format '{{.Host.OCIRuntime.Name}}')" == crun ]]; then
  GPU+=(--group-add keep-groups)
else
  echo 'Runtime is not crun. GPU access must work without preserved supplementary groups.' >&2
fi
if [[ "$ACTION" == diagnose ]]; then
  if [[ "$ENGINE" == gufo ]]; then
    exec podman run --rm --network none "${GPU[@]}" "$IMAGE" gufo diagnose
  elif [[ "$ENGINE" == crucible ]]; then
    exec podman run --rm --network none "${GPU[@]}" --entrypoint /opt/crucible/bin/crucible "$IMAGE" setup --check
  fi
  exec podman run --rm --network none "${GPU[@]}" --entrypoint /bin/sh "$IMAGE" -c 'ulimit -l; rocminfo'
fi

VISION="${VISION:-$DEFAULT_VISION}"
case "$VISION" in on|off) ;; *) echo 'VISION must be on or off.' >&2; exit 2 ;; esac
if [[ "$ENGINE" == gufo && "$VISION" == on && -n "${GUFO_MODEL:-}" ]]; then
  echo 'VISION=on requires a named Gufo weight profile with a matching projector. Unset GUFO_MODEL.' >&2
  exit 2
fi
thinking_cap_label() {
  case "$1" in
    0) echo off ;;
    1024|2048|4096|8192|16384|32768|65536) echo "$(( $1 / 1024 ))K" ;;
    *) echo "${ENGINE^^}_MAX_THINKING_TOKENS must be 0, 1024, 2048, 4096, 8192, 16384, 32768 or 65536." >&2; return 2 ;;
  esac
}

SPECULATIVE="${SPECULATIVE:-on}"
case "$SPECULATIVE" in on|off|mtp) ;; *) echo 'SPECULATIVE must be on, off or mtp (Gufo Qwen4).' >&2; exit 2 ;; esac
if [[ "$ENGINE" == halogen ]]; then
  HALOGEN_DRAFTER="${HALOGEN_DRAFTER:-auto}"
  HALOGEN_KV_SLOTS="${HALOGEN_KV_SLOTS:-1}"
  HALOGEN_PROMPT_CACHE="${HALOGEN_PROMPT_CACHE:-2}"
  HALOGEN_MAX_THINKING_TOKENS="${HALOGEN_MAX_THINKING_TOKENS:-0}"
  THINKING_CAP="$(thinking_cap_label "$HALOGEN_MAX_THINKING_TOKENS")"
  export HALOGEN_REASONING="${HALOGEN_REASONING:-xhigh}"
  case "$HALOGEN_DRAFTER" in
    auto|off) ;;
    mtp|block) [[ "$PROFILE" == qwen4-35b-a3b ]] || { echo 'HALOGEN_DRAFTER=mtp or block requires Qwen4.' >&2; exit 2; } ;;
    *) echo 'HALOGEN_DRAFTER must be auto, mtp, block or off.' >&2; exit 2 ;;
  esac
  [[ "$SPECULATIVE" != off ]] || HALOGEN_DRAFTER=off
  case "$HALOGEN_REASONING" in
    off|low|xhigh) ;;
    high) [[ "$PROFILE" == qwen4-35b-a3b ]] || { echo 'Use medium instead of high on Qwen3.8.' >&2; exit 2; } ;;
    medium) [[ "$PROFILE" != qwen4-35b-a3b ]] || { echo 'Use high instead of medium on Qwen4.' >&2; exit 2; } ;;
    *) echo 'Invalid HALOGEN_REASONING.' >&2; exit 2 ;;
  esac
  case "$HALOGEN_KV_SLOTS" in 1|2|4|8) ;; *) echo 'HALOGEN_KV_SLOTS must be 1, 2, 4 or 8.' >&2; exit 2 ;; esac
  case "$HALOGEN_PROMPT_CACHE" in
    0) HALOGEN_SSD_GIB="${HALOGEN_SSD_GIB:-0}" ;;
    1|2) HALOGEN_SSD_GIB="${HALOGEN_SSD_GIB:-16}" ;;
    *) echo 'HALOGEN_PROMPT_CACHE must be 0, 1 or 2.' >&2; exit 2 ;;
  esac
  case "$HALOGEN_SSD_GIB" in 0|4|8|16|32|64) ;; *) echo 'HALOGEN_SSD_GIB must be 0, 4, 8, 16, 32 or 64.' >&2; exit 2 ;; esac
  [[ "$HALOGEN_SSD_GIB" == 0 || "$HALOGEN_PROMPT_CACHE" != 0 ]] || { echo 'SSD cache requires prompt caching.' >&2; exit 2; }
elif [[ "$ENGINE" == gufo ]]; then
  export GUFO_REASONING="${GUFO_REASONING:-xhigh}"
  GUFO_SESSIONS="${GUFO_SESSIONS:-1}"
  GUFO_RAM_GIB="${GUFO_RAM_GIB:-2}"
  GUFO_SSD_GIB="${GUFO_SSD_GIB:-16}"
  case "$GUFO_SESSIONS" in 1|2|4|8) ;; *) echo 'GUFO_SESSIONS must be 1, 2, 4 or 8.' >&2; exit 2 ;; esac
  case "$GUFO_RAM_GIB" in 0|1|2|4|8) ;; *) echo 'GUFO_RAM_GIB must be 0, 1, 2, 4 or 8.' >&2; exit 2 ;; esac
  case "$GUFO_SSD_GIB" in 0|4|8|16|32|64) ;; *) echo 'GUFO_SSD_GIB must be 0, 4, 8, 16, 32 or 64.' >&2; exit 2 ;; esac
elif [[ "$ENGINE" == crucible ]]; then
  CRUCIBLE_NEMO_REUSE_REPLY="${CRUCIBLE_NEMO_REUSE_REPLY:-0}"
  CRUCIBLE_LOOKUP="${CRUCIBLE_LOOKUP:-0}"
  CRUCIBLE_CACHE_MIB="${CRUCIBLE_CACHE_MIB:-2048}"
  CRUCIBLE_SSD_GIB="${CRUCIBLE_SSD_GIB:-0}"
  KV_CLEANUP_SECONDS="${CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS:-0}"
  case "$KV_CLEANUP_SECONDS" in
    0) KV_CLEANUP=off ;;
    60|300|900|1800) KV_CLEANUP="$((KV_CLEANUP_SECONDS / 60)) min" ;;
    *) echo 'CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS must be 0, 60, 300, 900 or 1800.' >&2; exit 2 ;;
  esac
  CRUCIBLE_REASONING="${CRUCIBLE_REASONING:-low}"
  CRUCIBLE_MAX_THINKING_TOKENS="${CRUCIBLE_MAX_THINKING_TOKENS:-0}"
  THINKING_CAP="$(thinking_cap_label "$CRUCIBLE_MAX_THINKING_TOKENS")"
  CRUCIBLE_THINKING_ANSWER_ROOM="${CRUCIBLE_THINKING_ANSWER_ROOM:-0}"
  CRUCIBLE_TOOL_CALL_RETRY="${CRUCIBLE_TOOL_CALL_RETRY:-0}"
  [[ "$CRUCIBLE_THINKING_ANSWER_ROOM" == auto || ( "$CRUCIBLE_THINKING_ANSWER_ROOM" =~ ^(0|[1-9][0-9]{0,5})$ && "$CRUCIBLE_THINKING_ANSWER_ROOM" -le 262144 ) ]] || {
    echo 'CRUCIBLE_THINKING_ANSWER_ROOM must be auto or 0..262144 tokens.' >&2; exit 2
  }
  case "$CRUCIBLE_TOOL_CALL_RETRY" in
    0) TOOL_RETRY=off ;;
    1) TOOL_RETRY=on ;;
    *) echo 'CRUCIBLE_TOOL_CALL_RETRY must be 0 or 1.' >&2; exit 2 ;;
  esac
  # Keep the original CLI switch for exact runs.
  case "${CRUCIBLE_EXACT:-0}" in
    0) ;;
    1) [[ "${CRUCIBLE_PRECISION:-exact}" == exact ]] || { echo 'CRUCIBLE_EXACT=1 requires exact precision.' >&2; exit 2; }
       CRUCIBLE_PRECISION=exact ;;
    *) echo 'CRUCIBLE_EXACT must be 0 or 1.' >&2; exit 2 ;;
  esac
  case "${CRUCIBLE_PRECISION:-packed}" in
    packed) PRECISION=Packed ;;
    exl3) PRECISION=EXL3 ;;
    exact) PRECISION=Exact ;;
    *) echo 'CRUCIBLE_PRECISION must be packed, exl3 or exact.' >&2; exit 2 ;;
  esac
  case "$CRUCIBLE_NEMO_REUSE_REPLY" in
    0) REUSE_REPLY=off ;;
    1) REUSE_REPLY=on ;;
    *) echo 'CRUCIBLE_NEMO_REUSE_REPLY must be 0 or 1.' >&2; exit 2 ;;
  esac
  if [[ "$PRECISION" == Exact ]]; then
    [[ "$REUSE_REPLY" == off ]] || { echo 'Exact handles replies directly. Unset CRUCIBLE_NEMO_REUSE_REPLY.' >&2; exit 2; }
    REUSE_REPLY=automatic
  fi
  case "$CRUCIBLE_REASONING" in off|low|high|max) ;; *) echo 'CRUCIBLE_REASONING must be off, low, high or max.' >&2; exit 2 ;; esac
  [[ "$CRUCIBLE_CACHE_MIB" =~ ^(0|[1-9][0-9]{0,5})$ && "$CRUCIBLE_CACHE_MIB" -le 131072 ]] || { echo 'CRUCIBLE_CACHE_MIB must be 0..131072.' >&2; exit 2; }
  [[ "$CRUCIBLE_SSD_GIB" =~ ^(0|[1-9][0-9]{0,4})$ && "$CRUCIBLE_SSD_GIB" -le 65536 ]] || { echo 'CRUCIBLE_SSD_GIB must be 0..65536.' >&2; exit 2; }
  [[ "$CRUCIBLE_SSD_GIB" == 0 || "$CRUCIBLE_CACHE_MIB" != 0 ]] || { echo 'SSD cache requires a nonzero CRUCIBLE_CACHE_MIB.' >&2; exit 2; }
  [[ "$CRUCIBLE_LOOKUP" =~ ^[0-7]$ ]] || { echo 'CRUCIBLE_LOOKUP must be 0..7.' >&2; exit 2; }
  [[ "$SPECULATIVE" == on || "$CRUCIBLE_LOOKUP" == 0 ]] || { echo 'Prompt lookup requires SPECULATIVE=on.' >&2; exit 2; }
fi
SELECTION="$(python "$ROOT/bin/weights.py" "$ENGINE" launch "$PROFILE" "$VISION" "$SPECULATIVE" "${GUFO_REASONING:-}")"
mapfile -t WEIGHT_PATHS <<<"$SELECTION"
ADAPTER="${WEIGHT_PATHS[3]:-}"
DFLASH_MODEL="${WEIGHT_PATHS[4]}"
SERVED_MODEL="${WEIGHT_PATHS[5]}"
read -r DEFAULT_CONTEXT MAX_CONTEXT <<<"${WEIGHT_PATHS[6]}"
if [[ "$ENGINE" == gufo && -n "${GUFO_MODEL:-}" && "$PROFILE" != default ]]; then
  echo 'Choose either --weights/WEIGHTS or GUFO_MODEL, not both.' >&2; exit 2
fi
MODEL_ARGS=("$ENGINE")
[[ "$PROFILE" == default ]] || MODEL_ARGS+=("$PROFILE")
"$ROOT/bin/models.sh" check "${MODEL_ARGS[@]}"
if [[ "$ENGINE" == crucible && "$PRECISION" == EXL3 ]]; then
  "$ROOT/bin/models.sh" check "${MODEL_ARGS[@]}" --exl3
fi
if [[ "$SPECULATIVE" == mtp ]]; then
  "$ROOT/bin/models.sh" check "${MODEL_ARGS[@]}" --mtp
fi
if [[ "$VISION" == on && "$ENGINE" != crucible ]]; then
  "$ROOT/bin/models.sh" check "${MODEL_ARGS[@]}" --projector || {
    echo 'Use VISION=off to start with text input only.' >&2
    exit 1
  }
fi
NPU=()
if [[ -n "$NPU_MODELS" ]]; then
  [[ "$ENGINE" == halogen && "$ACTION" == start ]] || { echo 'NPU_MODELS applies only to bin/run.sh halogen start.' >&2; exit 2; }
  [[ "$NPU_MODELS" =~ ^[a-z0-9][a-z0-9.-]*(,[a-z0-9][a-z0-9.-]*)*$ ]] || { echo 'NPU_MODELS must be comma-separated model ids.' >&2; exit 2; }
  IFS=, read -r -a IDS <<<"$NPU_MODELS"
  for ID in "${IDS[@]}"; do
    # Only models whose own weights are in the manifest can load; devices-only entries cannot.
    awk -F'\t' -v path="$ID/$ID.hnpw" '$3 == path {found = 1} END {exit !found}' "$ROOT/config/npu-files.tsv" \
      || { echo "NPU model $ID is not in config/npu-files.tsv. Add it with bin/npu-manifest.sh, then bin/models.sh download npu." >&2; exit 2; }
  done
  "$ROOT/bin/models.sh" check npu
  # Rootless containers cannot lock more than the user may. NPU models need GiBs; systemd's default is 8 MiB.
  MEMLOCK="${MEMLOCK_KIB:-$(ulimit -H -l)}"
  [[ "$MEMLOCK" == unlimited || "$MEMLOCK" -ge 4194304 ]] || { echo "Locked-memory limit is $MEMLOCK KiB; NPU models need several GiB. Raise LimitMEMLOCK (README, NPU models)." >&2; exit 1; }
  NPU+=(--env "HALOGEN_NPU_MODELS=$NPU_MODELS")
fi
mkdir -p -- "$CACHE_ROOT/$ENGINE"
exec 9>"$CACHE_ROOT/start.lock"
flock -n 9 || { echo 'Another engine start is in progress.' >&2; exit 1; }
ACTIVE="$(podman ps --filter label=io.strix-halo-inference.managed=true --format '{{.Names}}')"
[[ -z "$ACTIVE" ]] || { echo "Stop the active engine first: $ACTIVE" >&2; exit 1; }
COMFY="$(podman ps --filter name=^strix-halo-den-comfyui$ --format '{{.Names}}')"
[[ -z "$COMFY" ]] || { echo "Stop ComfyUI in Den before starting inference: $COMFY" >&2; exit 1; }
CONTEXT="${CONTEXT:-$DEFAULT_CONTEXT}"
MIN_CONTEXT=1024
[[ "$CONTEXT" =~ ^[1-9][0-9]{0,6}$ && "$CONTEXT" -ge "$MIN_CONTEXT" && "$CONTEXT" -le "$MAX_CONTEXT" ]] || { echo "CONTEXT must be $MIN_CONTEXT..$MAX_CONTEXT." >&2; exit 2; }
# 8-bit attention cache on Halogen: about 0.6 of the 16-bit cache's memory. Gufo has no such setting.
KV8="${KV8:-on}"
case "$KV8" in on|off) ;; *) echo 'KV8 must be on or off.' >&2; exit 2 ;; esac
# Gufo trial model: the first shard of another GGUF under the models directory, served instead of the pinned
# file. Trial files are outside bin/models.sh's manifests; the default profile's drafter stays the pinned one.
if [[ "$ENGINE" == gufo && -n "${GUFO_MODEL:-}" ]]; then
  [[ "$GUFO_MODEL" != /* && "$GUFO_MODEL" != *..* && "$GUFO_MODEL" == *.gguf && -f "$MODELS_DIR/$GUFO_MODEL" ]] \
    || { echo "GUFO_MODEL must be a .gguf file under $MODELS_DIR, given relative to it." >&2; exit 2; }
fi
WEIGHT_LABEL="$PROFILE"
[[ "$ENGINE" != gufo || -z "${GUFO_MODEL:-}" ]] || WEIGHT_LABEL=custom
GUFO_MODEL="${GUFO_MODEL:-${WEIGHT_PATHS[0]}}"
PI_MODEL="$SERVED_MODEL"
if [[ "$ENGINE" == crucible ]]; then
  PI_MODEL="${CRUCIBLE_PI_MODEL:-$SERVED_MODEL}"
  case "$PI_MODEL" in
    "$SERVED_MODEL"|"$SERVED_MODEL-prime"|"$SERVED_MODEL-ablit"|"$SERVED_MODEL-prime-ablit") ;;
    *) echo 'CRUCIBLE_PI_MODEL must be a Nano model ID.' >&2; exit 2 ;;
  esac
fi
if [[ "$ENGINE" == gufo ]]; then
  if [[ "$VISION" == on ]]; then
    PI_MODEL="$SERVED_MODEL-vision"
  else
    # Gufo searches beside the target and one directory above it even without --mmproj.
    MODEL_DIR="$(dirname -- "$GUFO_MODEL")"
    for DIR in "$MODEL_DIR" "$(dirname -- "$MODEL_DIR")"; do
      if [[ -f "$MODELS_DIR/$DIR/mmproj-BF16.gguf" ]]; then
        echo "VISION=off: Gufo would auto-load $MODELS_DIR/$DIR/mmproj-BF16.gguf. Move it outside the discovery path before starting." >&2
        exit 2
      fi
    done
  fi
fi
ENGINE_CACHE="$CACHE_ROOT/$ENGINE/$WEIGHT_LABEL"
mkdir -p -- "$ENGINE_CACHE"
ARGS=(podman run --detach --rm --name "$NAME" --label io.strix-halo-inference.managed=true
  --label "io.strix-halo-inference.weights=$WEIGHT_LABEL" --label "io.strix-halo-inference.vision=$VISION"
  "${GPU[@]}" --publish "127.0.0.1:$PORT:$PORT"
  --volume "$MODELS_DIR:/models:ro")
if [[ "$ENGINE" == halogen ]]; then
  ARGS+=(--ipc=host "${NPU[@]}"
    --env "HALOGEN_CHECKPOINT=/models/${WEIGHT_PATHS[0]}"
    --env "HALOGEN_TOKENIZER=/models/${WEIGHT_PATHS[0]%/*}/tokenizer"
    --env "HALOGEN_CTX=$CONTEXT" --env "HALOGEN_KV_POOL_POSITIONS=$CONTEXT"
    --env "HALOGEN_KV_SLOTS=$HALOGEN_KV_SLOTS" --env "HALOGEN_PROMPT_CACHE=$HALOGEN_PROMPT_CACHE")
  SSD_LIMIT=off
  if [[ "$HALOGEN_SSD_GIB" != 0 ]]; then
    # Upstream treats a disk limit of zero as unlimited. Omit the directory for RAM only.
    ARGS+=(--volume "$ENGINE_CACHE:/cache:rw" --env HALOGEN_CACHE_DIR=/cache --env "HALOGEN_CACHE_DISK_GIB=$HALOGEN_SSD_GIB")
    SSD_LIMIT="$HALOGEN_SSD_GIB GiB"
  fi
  case "$HALOGEN_DRAFTER" in
    off) DRAFT_LABEL="Draft off"; ARGS+=(--env HALOGEN_MTP=0 --env HALOGEN_DRAFTER_DEFAULT=0 --env HALOGEN_PLD=0) ;;
    auto) DRAFT_LABEL="Draft auto" ;;
    mtp) DRAFT_LABEL=MTP; ARGS+=(--env HALOGEN_DRAFTER=mtp) ;;
    block) DRAFT_LABEL=DFlash2; ARGS+=(--env HALOGEN_DRAFTER=block) ;;
  esac
  CACHE_MODES=(off repeatable fast)
  KV_BITS=16
  if [[ "$KV8" == on ]]; then
    KV_BITS=8
    ARGS+=(--env HALOGEN_KV8=1)
  fi
  [[ "$HALOGEN_MAX_THINKING_TOKENS" == 0 ]] || ARGS+=(--env "HALOGEN_MAX_THINKING_TOKENS=$HALOGEN_MAX_THINKING_TOKENS")
  ARGS+=(--label "io.strix-halo-inference.halogen=$CONTEXT tokens · Slots $HALOGEN_KV_SLOTS · $DRAFT_LABEL · $KV_BITS-bit KV · Cache ${CACHE_MODES[HALOGEN_PROMPT_CACHE]} · SSD $SSD_LIMIT · Pi $HALOGEN_REASONING · Thinking cap $THINKING_CAP")
  [[ "$VISION" == off ]] || ARGS+=(--env "HALOGEN_VISION_TOWER=/models/${WEIGHT_PATHS[7]}")
  ARGS+=("$IMAGE")
elif [[ "$ENGINE" == crucible ]]; then
  [[ "$PRECISION" != Exact ]] || ARGS+=(--env CRUCIBLE_EXACT=1)
  ARGS+=(--env "CRUCIBLE_NEMO_REUSE_REPLY=$CRUCIBLE_NEMO_REUSE_REPLY")
  STATE_ARGS=(--no-state-dir)
  SSD_LIMIT=off
  if [[ "$CRUCIBLE_SSD_GIB" != 0 ]]; then
    [[ -d "$ENGINE_CACHE/states" ]] || mkdir -m 700 -- "$ENGINE_CACHE/states"
    # Since 0.51.4 Crucible only pauses writes to a hot NVMe drive when explicitly requested.
    SSD_MAX_TEMP_C=73
    STATE_ARGS=(--state-dir /cache/states --state-disk-gib "$CRUCIBLE_SSD_GIB" --state-disk-max-temp-c "$SSD_MAX_TEMP_C")
    SSD_LIMIT="$CRUCIBLE_SSD_GIB GiB ($SSD_MAX_TEMP_C°C write cutoff)"
  fi
  ARGS+=(--volume "$ENGINE_CACHE:/cache:rw" --ipc private --shm-size 1g --stop-timeout "$STOP_TIMEOUT"
    --label "io.strix-halo-inference.pi-model=$PI_MODEL"
    --label "io.strix-halo-inference.crucible=$PRECISION · $CONTEXT tokens · MTP $SPECULATIVE · Lookup $CRUCIBLE_LOOKUP · Reply reuse $REUSE_REPLY · $CRUCIBLE_CACHE_MIB MiB RAM cache · SSD $SSD_LIMIT · KV cleanup $KV_CLEANUP · Pi start $CRUCIBLE_REASONING · Thinking cap $THINKING_CAP · Answer room ${CRUCIBLE_THINKING_ANSWER_ROOM} · Tool retry $TOOL_RETRY"
    --env 'CRUCIBLE_ALLOWED_HOSTS=127.0.0.1,localhost,[::1]' --env CRUCIBLE_NO_UPDATE_CHECK=1
    "$IMAGE" "/models/${WEIGHT_PATHS[0]}" --offline --no-auto-mtp "${STATE_ARGS[@]}"
    --host 0.0.0.0 --port "$PORT" --model-id "$SERVED_MODEL" --streams 1 --ctx "$CONTEXT" --fit off
    --memory-reserve-gib 12 --conversation-cache-mib "$CRUCIBLE_CACHE_MIB" --lookup "$CRUCIBLE_LOOKUP"
    --kv-cold-max-idle-seconds "$KV_CLEANUP_SECONDS"
    --ablate "/models/${WEIGHT_PATHS[8]}" --ablate-mode request
    --thinking-answer-room "$CRUCIBLE_THINKING_ANSWER_ROOM")
  [[ "$CRUCIBLE_MAX_THINKING_TOKENS" == 0 ]] || ARGS+=(--max-thinking-tokens "$CRUCIBLE_MAX_THINKING_TOKENS")
  [[ "$PRECISION" != EXL3 ]] || ARGS+=(--trunk "/models/${WEIGHT_PATHS[9]}")
  [[ "$TOOL_RETRY" == off ]] || ARGS+=(--tool-call-retry)
  [[ "$SPECULATIVE" == on ]] || ARGS+=(--mtp-window 0)
  if [[ "$VISION" == on ]]; then ARGS+=(--vision); else ARGS+=(--no-vision); fi
else
  DEFAULT_SECCOMP="$(podman info --format '{{.Host.Security.SECCOMPProfilePath}}')"
  SECCOMP="$CACHE_ROOT/gufo-seccomp.json"
  python "$ROOT/bin/gufo-seccomp.py" "$DEFAULT_SECCOMP" "$SECCOMP"
  ARGS+=(--security-opt "seccomp=$SECCOMP" --label "io.strix-halo-inference.pi-model=$PI_MODEL")
  if [[ -n "${WEIGHT_PATHS[2]:-}" ]]; then
    ARGS+=(--volume "${WEIGHT_PATHS[2]}:/extensions:ro" --env GUFO_EXTENSIONS_DIR=/extensions)
  fi
  if [[ "$SPECULATIVE" == off ]]; then
    DRAFT_LABEL="Draft off"
    DRAFT=(--speculative off)
  elif [[ -n "$DFLASH_MODEL" ]]; then
    DRAFT_LABEL=DFlash2
    DRAFT=(--speculative dflash2 --dflash-model "/models/$DFLASH_MODEL")
  else
    [[ -n "${WEIGHT_PATHS[1]}" ]] || { echo "Gufo profile $PROFILE needs a draft model or SPECULATIVE=off." >&2; exit 2; }
    DRAFT_LABEL=MTP
    DRAFT=(--speculative mtp --mtp-model "/models/${WEIGHT_PATHS[1]}")
  fi
  # Gufo sizes the RAM cache itself when given zero, and refuses a zero SSD budget.
  RAM_LIMIT=off
  CACHE=(--cache-ram-bytes off)
  if [[ "$GUFO_RAM_GIB" != 0 ]]; then
    RAM_LIMIT="$GUFO_RAM_GIB GiB"
    CACHE=(--cache-ram-bytes "$((GUFO_RAM_GIB * 1024 ** 3))")
  fi
  SSD_LIMIT=off
  if [[ "$GUFO_SSD_GIB" != 0 ]]; then
    SSD_LIMIT="$GUFO_SSD_GIB GiB"
    ARGS+=(--volume "$ENGINE_CACHE:/cache:rw")
    CACHE+=(--cache-disk /cache --cache-disk-bytes "$((GUFO_SSD_GIB * 1024 ** 3))")
  fi
  ARGS+=(--label "io.strix-halo-inference.gufo=$CONTEXT tokens · Sessions $GUFO_SESSIONS · $DRAFT_LABEL · RAM cache $RAM_LIMIT · SSD $SSD_LIMIT · Pi $GUFO_REASONING"
    "--userns=keep-id:uid=1000,gid=1000" "$IMAGE" gufo serve --host 0.0.0.0 --port "$PORT" --sessions "$GUFO_SESSIONS" llm
    --model "/models/$GUFO_MODEL"
    --served-model-name "$SERVED_MODEL" --context "$CONTEXT" "${CACHE[@]}" "${DRAFT[@]}")
  if [[ "$VISION" == on ]]; then
    # Keep the existing 64 MiB screenshot budget under Gufo’s 128 MiB default.
    ARGS+=(--mmproj "/models/${WEIGHT_PATHS[7]}" --served-model-name "$PI_MODEL" --max-request-bytes 67108864)
  fi
  [[ -z "$ADAPTER" ]] || ARGS+=(--lora "/models/$ADAPTER")
fi
if [[ -n "$NPU_MODELS" ]]; then
  sudo -n "$FABRIC_CLOCK" hold || { echo "Could not hold the GPU fabric clock. Install $FABRIC_CLOCK and its sudoers rule (README, NPU models)." >&2; exit 1; }
fi
printf 'Starting %s:' "$ENGINE"; printf ' %q' "${ARGS[@]}"; echo
# Keep the startup lock in this shell, not the detached container monitor.
CID="$("${ARGS[@]}" 9>&-)" || { [[ -z "$NPU_MODELS" ]] || sudo -n "$FABRIC_CLOCK" release; exit 1; }
echo "$CID"
exec 9>&-
python "$ROOT/bin/pi_profile.py" activate "$ENGINE" "$WEIGHT_LABEL" "$PI_MODEL" "$CONTEXT" "$VISION" \
  || echo 'Could not update the Pi configuration; the engine is still starting.' >&2
echo "Container started, not yet ready. Check bin/run.sh $ENGINE status and bin/run.sh $ENGINE logs"
if [[ "$WAIT" == true ]]; then
  trap 'echo "Stopped waiting. Container was not stopped. Inspect its status or logs." >&2; exit 130' INT
  trap 'echo "Stopped waiting. Container was not stopped. Inspect its status or logs." >&2; exit 143' TERM
  DEADLINE=$((SECONDS + START_TIMEOUT))
  while (( SECONDS < DEADLINE )); do
    RUNNING="$(timeout 5 podman inspect --format '{{.State.Running}}' "$CID")" || { echo "Cannot inspect startup container $CID. Check bin/run.sh $ENGINE logs." >&2; exit 1; }
    if [[ "$RUNNING" != true ]]; then
      python "$ROOT/bin/pi_profile.py" restore || true
      echo "Container exited before readiness. Check bin/run.sh $ENGINE logs." >&2; exit 1
    fi
    REMAINING=$((DEADLINE - SECONDS))
    (( REMAINING > 0 )) || break
    PROBE=$((REMAINING < 5 ? REMAINING : 5))
    if HEALTH_JSON="$(curl --fail --silent --max-time "$PROBE" "$BASE$HEALTH")"; then
      if [[ "$ENGINE" == crucible ]]; then
        python -c 'import json,sys
health = json.load(sys.stdin)
if health.get("status") != "ok" or health.get("sessions") != 1 or health.get("context") != int(sys.argv[1]):
    sys.exit("Unexpected Crucible health, sessions or context. Inspect bin/run.sh crucible status.")' "$CONTEXT" <<<"$HEALTH_JSON"
      fi
      echo "$ENGINE ready at $BASE/v1"
      exit
    fi
    sleep 1
  done
  echo "Startup timeout after ${START_TIMEOUT}s: engine is not ready. Container was not stopped. Inspect bin/run.sh $ENGINE logs or use bin/run.sh $ENGINE stop." >&2
  exit 1
fi
