#!/usr/bin/env python
"""本地语音识别服务（FunASR + SenseVoiceSmall）。

为什么要有它：桌宠 / QQ 的对话都只吃文本，麦克风要能说话，就得先把声音变成字。
模型在本地跑（GPU），不出网、不花钱；一次请求几百毫秒。

接口：
  POST /asr    body = 16k 单声道 WAV 字节（Content-Type: audio/wav）
               -> {"ok": true, "text": "...", "ms": 123}
  GET  /health -> {"ok": true, "model": "...", "device": "cuda:0"}

用法：python asr-server.py [--port 8768]
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL_ID = os.environ.get("ASR_MODEL", "iic/SenseVoiceSmall")
DEVICE_PREF = os.environ.get("ASR_DEVICE", "auto").strip().lower()
MAX_BODY = 32 * 1024 * 1024

_model = None
_device = "cpu"
_lock = threading.Lock()


def load_model() -> None:
    """把模型读进显存一次；之后所有请求共用。"""
    global _model, _device
    import torch
    from funasr import AutoModel

    if DEVICE_PREF == "cpu":
        _device = "cpu"
    elif DEVICE_PREF == "cuda":
        _device = "cuda:0" if torch.cuda.is_available() else "cpu"
    else:
        _device = "cuda:0" if torch.cuda.is_available() else "cpu"
    print(f"[asr] loading {MODEL_ID} on {_device} …", flush=True)
    started = time.time()
    _model = AutoModel(
        model=MODEL_ID,
        trust_remote_code=True,
        remote_code="./model.py",
        vad_model="fsmn-vad",
        vad_kwargs={"max_single_segment_time": 30000},
        device=_device,
        disable_update=True,
        disable_pbar=True,
        disable_log=True,
    )
    print(f"[asr] ready in {time.time() - started:.1f}s", flush=True)


def pcm_to_wav(raw: bytes, rate: int = 16000) -> bytes:
    """原始 PCM 套一层 WAV 头（录音端为了能随时中断，写的是裸 PCM）。"""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(raw)
    return buf.getvalue()


# SenseVoice 会在文本里塞情绪/事件 emoji（😡🎼🔊）和 <|...|> 标签。
# 我们只要「话」，不然她会把 emoji 念出来、也可能被当成指令。
_TAG_RE = re.compile(r"<\|[^|]*\|>")
_EMOJI_RE = re.compile(
    "[" 
    "\U0001F000-\U0001FAFF"   # 各种图形/表情/符号
    "\U00002600-\U000027BF"   # 杂项符号、装饰
    "\U0001F1E6-\U0001F1FF"   # 区域指示符（国旗）
    "\U00002190-\U000021FF"   # 箭头
    "\U0000FE00-\U0000FE0F"   # 变体选择符
    "\U00002B00-\U00002BFF"
    "]+",
    flags=re.UNICODE,
)


def clean_text(raw: str) -> str:
    text = _TAG_RE.sub("", str(raw or ""))
    text = _EMOJI_RE.sub("", text)
    text = text.replace("\u200b", " ")
    return " ".join(text.split()).strip()


def looks_like_wav(data: bytes) -> bool:
    return len(data) > 44 and data[:4] == b"RIFF" and data[8:12] == b"WAVE"


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:  # 静音默认访问日志
        pass

    def _json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path.split("?")[0] == "/health":
            self._json(200, {"ok": True, "model": MODEL_ID, "device": _device})
            return
        self._json(404, {"ok": False, "error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        if self.path.split("?")[0] != "/asr":
            self._json(404, {"ok": False, "error": "not found"})
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            self._json(400, {"ok": False, "error": "body size"})
            return
        data = self.rfile.read(length)
        if not looks_like_wav(data):
            data = pcm_to_wav(data)
        started = time.time()
        try:
            with _lock:  # 模型不是线程安全的，串行更稳
                result = _model.generate(
                    input=data,
                    cache={},
                    language="zh",
                    use_itn=True,
                    batch_size_s=60,
                    merge_vad=True,
                    merge_length_s=15,
                )
            from funasr.utils.postprocess_utils import rich_transcription_postprocess

            text = ""
            if result:
                raw = result[0].get("text", "")
                text = clean_text(rich_transcription_postprocess(raw))
            self._json(200, {"ok": True, "text": text, "ms": int((time.time() - started) * 1000)})
        except Exception as error:  # noqa: BLE001
            self._json(500, {"ok": False, "error": f"{type(error).__name__}: {error}"})


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=int(os.environ.get("ASR_PORT", "8768")))
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()

    try:
        load_model()
    except Exception as error:  # noqa: BLE001
        print(f"[asr] 模型加载失败：{type(error).__name__}: {error}", file=sys.stderr, flush=True)
        return 2

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"[asr] listening http://{args.host}:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
