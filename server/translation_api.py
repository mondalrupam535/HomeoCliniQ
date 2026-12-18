import importlib.util
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


PROJECT_ROOT = Path(__file__).resolve().parents[1]
INDICTRANS_ROOT = Path(
    os.environ.get(
        "INDICTRANS_ROOT",
        str(Path.home() / "Desktop" / "text-conversion" / "IndicTrans2"),
    )
).expanduser()
INTERFACE_DIR = INDICTRANS_ROOT / "huggingface_interface"
TRANSLATE_SCRIPT = INTERFACE_DIR / "translate.py"
HOST = "127.0.0.1"
PORT = 8765
MAX_REQUEST_BYTES = 64 * 1024
MAX_TEXTS = 128
MAX_TEXT_CHARS = 2_000
MAX_TOTAL_CHARS = 32_000
SOURCE_LANGUAGE = "eng_Latn"
INFERENCE_BATCH_SIZE = 16
MAX_NEW_TOKENS = 128
NUM_BEAMS = 2

_translation_module = None
_model_bundle = None
_model_lock = threading.Lock()
_inference_lock = threading.Lock()


def load_translation_module():
    global _translation_module
    if _translation_module is not None:
        return _translation_module
    if not TRANSLATE_SCRIPT.is_file():
        raise FileNotFoundError(f"IndicTrans2 translate.py was not found: {TRANSLATE_SCRIPT}")

    spec = importlib.util.spec_from_file_location("homeocliniq_indictrans", TRANSLATE_SCRIPT)
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not load the IndicTrans2 module at {TRANSLATE_SCRIPT}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    _translation_module = module
    return module


def get_model_bundle():
    global _model_bundle
    if _model_bundle is None:
        with _model_lock:
            if _model_bundle is None:
                _model_bundle = load_translation_module().load_model(SOURCE_LANGUAGE)
    return _model_bundle


def translate_batch(texts, target_language):
    module = load_translation_module()
    if target_language not in module.INDIC_LANGUAGES:
        raise ValueError(f"Unsupported target language: {target_language}")

    tokenizer, model, processor, torch = get_model_bundle()
    segments = []
    for text_index, text in enumerate(texts):
        segments.extend(
            (text_index, segment)
            for segment in module.split_text(text)
        )

    results = [[] for _ in texts]
    with _inference_lock:
        for start in range(0, len(segments), INFERENCE_BATCH_SIZE):
            batch_segments = segments[start:start + INFERENCE_BATCH_SIZE]
            source_texts = [segment for _, segment in batch_segments]
            prepared = processor.preprocess_batch(
                source_texts,
                src_lang=SOURCE_LANGUAGE,
                tgt_lang=target_language,
            )
            inputs = tokenizer(
                prepared,
                truncation=True,
                padding="longest",
                return_tensors="pt",
                return_attention_mask=True,
            )
            with torch.inference_mode():
                generated = model.generate(
                    **inputs,
                    use_cache=True,
                    min_length=0,
                    max_new_tokens=MAX_NEW_TOKENS,
                    num_beams=NUM_BEAMS,
                    num_return_sequences=1,
                )
            decoded = tokenizer.batch_decode(
                generated,
                skip_special_tokens=True,
                clean_up_tokenization_spaces=True,
            )
            translated_segments = processor.postprocess_batch(
                decoded,
                lang=target_language,
            )
            for (text_index, _), translated in zip(batch_segments, translated_segments):
                results[text_index].append(translated)

    return [" ".join(parts) for parts in results]


def is_allowed_origin(origin):
    if not origin:
        return True
    try:
        parsed = urlsplit(origin)
        port = parsed.port
    except ValueError:
        return False
    return (
        parsed.scheme == "http"
        and parsed.hostname in {"127.0.0.1", "localhost"}
        and port is not None
        and 5173 <= port <= 5190
    )


class TranslationHandler(BaseHTTPRequestHandler):
    server_version = "HomeoCliniQTranslation/1.0"

    def _send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        origin = self.headers.get("Origin")
        if origin and is_allowed_origin(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(body)

    def _check_origin(self):
        origin = self.headers.get("Origin")
        if not is_allowed_origin(origin):
            self._send_json(403, {"error": "Requests must come from the local app."})
            return False
        return True

    def do_OPTIONS(self):
        if not self._check_origin():
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        origin = self.headers.get("Origin")
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if not self._check_origin():
            return
        if self.path != "/api/translation/health":
            self._send_json(404, {"error": "Route not found."})
            return
        try:
            target_languages = sorted(load_translation_module().INDIC_LANGUAGES)
        except Exception as exc:
            self._send_json(503, {"error": f"Could not load the local IndicTrans2 tool: {exc}"})
            return
        self._send_json(200, {
            "status": "ok",
            "model_loaded": _model_bundle is not None,
            "target_languages": target_languages,
        })

    def do_POST(self):
        if not self._check_origin():
            return
        if self.path != "/api/translation/translate":
            self._send_json(404, {"error": "Route not found."})
            return
        if self.headers.get_content_type() != "application/json":
            self._send_json(415, {"error": "Send translation requests as JSON."})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length header."})
            return
        if content_length <= 0 or content_length > MAX_REQUEST_BYTES:
            self._send_json(413, {"error": "Request body is empty or too large."})
            return

        try:
            payload = json.loads(self.rfile.read(content_length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self._send_json(400, {"error": "Request body must be valid JSON."})
            return
        if not isinstance(payload, dict):
            self._send_json(400, {"error": "Request body must be a JSON object."})
            return

        target_language = payload.get("target_language")
        texts = payload.get("texts")
        if not isinstance(target_language, str):
            self._send_json(400, {"error": "target_language must be a language code string."})
            return
        if not isinstance(texts, list) or not 1 <= len(texts) <= MAX_TEXTS:
            self._send_json(400, {"error": f"Provide between 1 and {MAX_TEXTS} text strings."})
            return
        if any(not isinstance(text, str) or not text.strip() for text in texts):
            self._send_json(400, {"error": "Every text value must be a non-empty string."})
            return
        if any(len(text) > MAX_TEXT_CHARS for text in texts):
            self._send_json(413, {"error": f"Each text must be at most {MAX_TEXT_CHARS} characters."})
            return
        if sum(len(text) for text in texts) > MAX_TOTAL_CHARS:
            self._send_json(413, {"error": f"Combined text must be at most {MAX_TOTAL_CHARS} characters."})
            return

        try:
            translations = translate_batch(texts, target_language)
        except ValueError as exc:
            self._send_json(400, {"error": str(exc)})
            return
        except Exception as exc:
            self._send_json(503, {"error": f"Local translation failed: {exc}"})
            return

        self._send_json(200, {
            "target_language": target_language,
            "translations": translations,
        })

    def log_message(self, format_string, *args):
        print(f"[translation-api] {self.address_string()} - {format_string % args}")


def main():
    server = ThreadingHTTPServer((HOST, PORT), TranslationHandler)
    print(f"HomeoCliniQ local translation API listening at http://{HOST}:{PORT}")
    print(f"IndicTrans2 root: {INDICTRANS_ROOT}")
    threading.Thread(
        target=get_model_bundle,
        name="indictrans-model-preloader",
        daemon=True,
    ).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping local translation API.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
