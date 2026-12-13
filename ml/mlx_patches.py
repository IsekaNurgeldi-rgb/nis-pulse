"""
Memory fix for LoRA training of Qwen3.5 with mlx-lm (checked with mlx-lm 0.32.2).

Qwen3.5 mixes full attention with Gated DeltaNet ("linear attention") layers. For
training, mlx-lm swaps the fast Metal kernel (it has no backward pass) for a
step-by-step reference loop and keeps every step's recurrent state for the
backward pass: 32 heads x 128 x 128 floats = 2 MB per token per layer, plus
temporaries. With our ~2.3k-token examples that is tens of GB, so training dies
with "Insufficient Memory" on a 16 GB Mac even with 4 LoRA layers.

The patch changes two things, without changing the math:
1. Frozen layers (below the LoRA layers) keep using the Metal kernel. No gradient
   flows through them, so they need no backward pass.
2. Trainable layers use a chunkwise-parallel (WY) form of the same recurrence:
   inside a chunk of CHUNK tokens it is solved with matmuls, so autodiff keeps
   one state per chunk instead of one per token. With a padding mask (batch > 1)
   it falls back to the reference loop run in mx.checkpoint-ed chunks.

Import this module before mlx_lm.lora runs (see train.py).
"""

from __future__ import annotations

import mlx.core as mx
import mlx.nn as _nn
from mlx_lm import lora as _lora
from mlx_lm.models import gated_delta as _gd
from mlx_lm.models import qwen3_5 as _q35

CHUNK = 64
_state = {"trainable": False}


def _chunk_ops(q, k, v, g, beta, state, mask=None):
    return _gd.gated_delta_ops(q, k, v, g, beta, state, mask)


def _chunked_checkpointed(q, k, v, g, beta, state, mask):
    ys = []
    fn = mx.checkpoint(_chunk_ops)
    for i in range(0, q.shape[1], CHUNK):
        sl = slice(i, i + CHUNK)
        args = [q[:, sl], k[:, sl], v[:, sl], g[:, sl], beta[:, sl], state]
        if mask is not None:
            args.append(mask[:, sl])
        y, state = fn(*args)
        ys.append(y)
    return mx.concatenate(ys, axis=1), state


def _lower_inverse(N, C):
    """(I - N)^-1 for strictly lower-triangular N, by forward substitution row by row.

    Row i of X = (I - N)^-1 - I is N_i (I + X), and only rows < i of X are used.
    (A power-series product overflows on real activations, so it is not used.)
    """
    eye = mx.eye(C, dtype=N.dtype)
    rows = [mx.zeros_like(N[..., 0:1, :])]
    for i in range(1, C):
        X = mx.concatenate(rows + [mx.zeros_like(N[..., i:, :])], axis=-2)
        rows.append(N[..., i : i + 1, :] @ (eye + X))
    return eye + mx.concatenate(rows, axis=-2)


def _chunked_parallel(q, k, v, log_g, beta, state):
    """Chunkwise-parallel gated delta rule (same math as gated_delta_ops, mask=None).

    Inside a chunk the recurrence is solved with matmuls (WY form), so autodiff
    keeps one state per chunk instead of one per token. q, k: [B,T,Hk,Dk],
    v: [B,T,Hv,Dv], log_g, beta: [B,T,Hv], state: [B,Hv,Dv,Dk].
    """
    B, T, Hk, Dk = q.shape
    Hv, Dv = v.shape[-2:]
    if (r := Hv // Hk) > 1:
        q = mx.repeat(q, r, -2)
        k = mx.repeat(k, r, -2)
    C = CHUNK
    pad = (-T) % C
    f32 = mx.float32
    q, k, v, log_g, beta = (x.astype(f32) for x in (q, k, v, log_g, beta))
    if pad:
        pw = lambda x: mx.pad(x, [(0, 0), (0, pad)] + [(0, 0)] * (x.ndim - 2))  # noqa: E731
        q, k, v, log_g, beta = (pw(x) for x in (q, k, v, log_g, beta))
    n = (T + pad) // C
    # -> [B, H, N, C, D]
    tr = lambda x: x.reshape(B, n, C, Hv, -1).transpose(0, 3, 1, 2, 4)  # noqa: E731
    q, k, v = tr(q), tr(k), tr(v)
    log_g = log_g.reshape(B, n, C, Hv).transpose(0, 3, 1, 2)
    beta = beta.reshape(B, n, C, Hv).transpose(0, 3, 1, 2)
    G = mx.cumsum(log_g, axis=-1)  # [B,H,N,C]
    idx = mx.arange(C)
    incl = idx[:, None] >= idx[None, :]
    strict = idx[:, None] > idx[None, :]
    diff = G[..., :, None] - G[..., None, :]
    D_incl = mx.exp(mx.where(incl, diff, -1e30))
    D_strict = mx.exp(mx.where(strict, diff, -1e30))
    kk = k @ k.swapaxes(-1, -2)
    L = beta[..., None] * kk * D_strict
    Tm = _lower_inverse(-L, C)
    eG = mx.exp(G)[..., None]
    W = Tm @ (k * beta[..., None] * eG)  # [B,H,N,C,Dk]
    Ub = Tm @ (v * beta[..., None])  # [B,H,N,C,Dv]
    A = (q @ k.swapaxes(-1, -2)) * D_incl  # [B,H,N,C,C]
    Qg = q * eG
    Glast = G[..., -1:]  # [B,H,N,1]
    Kd = k * mx.exp(Glast - G)[..., None]
    M = state.astype(f32).swapaxes(-1, -2)  # [B,H,Dk,Dv]
    ys = []
    for i in range(n):
        U = Ub[:, :, i] - W[:, :, i] @ M
        ys.append(Qg[:, :, i] @ M + A[:, :, i] @ U)
        M = mx.exp(Glast[:, :, i])[..., None] * M + Kd[:, :, i].swapaxes(-1, -2) @ U
    y = mx.stack(ys, axis=2)  # [B,H,N,C,Dv]
    y = y.transpose(0, 2, 3, 1, 4).reshape(B, n * C, Hv, Dv)[:, :T]
    return y, M.swapaxes(-1, -2)


_orig_update = _gd.gated_delta_update


def gated_delta_update(q, k, v, a, b, A_log, dt_bias, state=None, mask=None, *, use_kernel=True, lower_bound=None, allow_neg_eigval=False):
    if use_kernel or not _state["trainable"]:
        return _orig_update(q, k, v, a, b, A_log, dt_bias, state, mask, use_kernel=True, lower_bound=lower_bound, allow_neg_eigval=allow_neg_eigval)
    beta = mx.sigmoid(b)
    if allow_neg_eigval:
        beta = beta * 2.0
    if mask is None and lower_bound is None:
        if state is None:
            B, _, _, Dk = q.shape
            Hv, Dv = v.shape[-2:]
            state = mx.zeros((B, Hv, Dv, Dk), dtype=mx.float32)
        log_g = -mx.exp(A_log.astype(mx.float32)) * _nn.softplus(a + dt_bias)
        y, state = _chunked_parallel(q, k, v, log_g, beta, state)
        return y.astype(q.dtype), state
    g = _gd.compute_g(A_log, a, dt_bias) if lower_bound is None else _gd.compute_lower_bound_g(A_log, a, dt_bias, lower_bound)
    if state is None:
        B, _, _, Dk = q.shape
        Hv, Dv = v.shape[-2:]
        state = mx.zeros((B, Hv, Dv, Dk), dtype=mx.float32)
    return _chunked_checkpointed(q, k, v, g, beta, state, mask)


_q35.gated_delta_update = gated_delta_update

_orig_call = _q35.GatedDeltaNet.__call__


def _gdn_call(self, *args, **kwargs):
    _state["trainable"] = getattr(self, "_lora_trainable", False)
    try:
        return _orig_call(self, *args, **kwargs)
    finally:
        _state["trainable"] = False


_q35.GatedDeltaNet.__call__ = _gdn_call

_orig_to_lora = _lora.linear_to_lora_layers


def linear_to_lora_layers(model, num_layers, config, *args, **kwargs):
    out = _orig_to_lora(model, num_layers, config, *args, **kwargs)
    layers = model.layers
    start = 0 if num_layers < 0 or num_layers >= len(layers) else len(layers) - num_layers
    for layer in layers[start:]:
        if getattr(layer, "linear_attn", None) is not None:
            layer.linear_attn._lora_trainable = True
    return out


_lora.linear_to_lora_layers = linear_to_lora_layers
