"""mlx_lm.lora with the Qwen3.5 memory fix from mlx_patches.py. Same arguments as mlx_lm.lora."""

import mlx_patches  # noqa: F401  (patches mlx-lm on import)
from mlx_lm.lora import main

if __name__ == "__main__":
    main()
