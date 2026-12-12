# NIS Pulse: fine-tune Qwen3.5 for Pulse Agent on an Apple Silicon Mac.
# Run from the ml/ folder. See README.md for the full walkthrough.

SIZE ?= 4b
HF_MODEL = Qwen/Qwen3.5-$(shell echo $(SIZE) | tr a-z A-Z)
BASE = models/qwen3.5-$(SIZE)-4bit
ADAPTERS = adapters/qwen3.5-$(SIZE)
PORT ?= 8080
PY = .venv/bin/python
BIN = .venv/bin
# mlx-lm >= 0.32 (Qwen3.5) needs Python 3.11+. macOS ships 3.9, so prefer a newer one.
PYTHON ?= $(shell for p in python3.13 python3.12 python3.11 $$HOME/.local/bin/python3.13 $$HOME/.local/bin/python3.12 $$HOME/.local/bin/python3.11 python3; do command -v $$p >/dev/null 2>&1 && $$p -c 'import sys; sys.exit(sys.version_info < (3, 11))' 2>/dev/null && { command -v $$p; break; }; done)

.PHONY: setup data check base base-mlx train serve-base serve eval-base eval-tuned fuse

setup:
	@test -n "$(PYTHON)" || { echo "Need Python 3.11-3.13. Install: curl -LsSf https://astral.sh/uv/install.sh | sh && ~/.local/bin/uv python install 3.12 --default"; exit 1; }
	rm -rf .venv
	$(PYTHON) -m venv .venv
	$(BIN)/pip install -U pip
	$(BIN)/pip install -r requirements.txt

data:
	$(PY) pulse_data.py
	$(PY) check_data.py data

# Also renders the data with the real Qwen chat template and prints token lengths.
check:
	$(PY) check_data.py data --render $(HF_MODEL)

# Downloads Qwen3.5 (~8 GB for 4B, ~18 GB for 9B) and converts it to 4-bit MLX.
base:
	$(BIN)/mlx_lm.convert --hf-path $(HF_MODEL) -q --q-bits 4 --mlx-path $(BASE)

# Faster on a slow connection: the ready 4-bit MLX build from mlx-community (~3 GB instead of ~8 GB).
base-mlx:
	$(BIN)/hf download mlx-community/Qwen3.5-$(shell echo $(SIZE) | tr a-z A-Z)-4bit --local-dir $(BASE)

train:
	$(BIN)/mlx_lm.lora --config configs/qwen3.5-$(SIZE)-qlora.yaml

# Keep this running in a separate terminal while you run eval-* or the platform.
serve-base:
	$(BIN)/mlx_lm.server --model $(BASE) --port $(PORT) --chat-template-args '{"enable_thinking": false}'

serve:
	$(BIN)/mlx_lm.server --model $(BASE) --adapter-path $(ADAPTERS) --port $(PORT) --chat-template-args '{"enable_thinking": false}'

eval-base:
	$(PY) eval_agent.py --base-url http://127.0.0.1:$(PORT)/v1 --label base-$(SIZE)

eval-tuned:
	$(PY) eval_agent.py --base-url http://127.0.0.1:$(PORT)/v1 --label tuned-$(SIZE)

# One folder with base + adapter merged, ready to copy to a server.
fuse:
	$(BIN)/mlx_lm.fuse --model $(BASE) --adapter-path $(ADAPTERS) --save-path fused/nis-pulse-qwen3.5-$(SIZE)
