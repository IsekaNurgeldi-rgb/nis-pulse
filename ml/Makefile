# NIS Pulse: fine-tune Qwen3.5 for Pulse Agent on an Apple Silicon Mac.
# Run from the ml/ folder. See README.md for the full walkthrough.

SIZE ?= 4b
HF_MODEL = Qwen/Qwen3.5-$(shell echo $(SIZE) | tr a-z A-Z)
BASE = models/qwen3.5-$(SIZE)-4bit
ADAPTERS = adapters/qwen3.5-$(SIZE)
PORT ?= 8080
PY = .venv/bin/python
BIN = .venv/bin

.PHONY: setup data check base train serve-base serve eval-base eval-tuned fuse

setup:
	python3 -m venv .venv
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
