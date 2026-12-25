"""Local single-request Qwen3-TTS CustomVoice adapter; no cloning or online fallback."""
import json
import os
import sys

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"

LANGUAGES = {"Auto", "Russian", "English", "Chinese", "Japanese", "Korean",
             "German", "French", "Portuguese", "Spanish", "Italian"}
SPEAKERS = {"Ryan", "Aiden", "Serena", "Vivian", "Uncle_Fu", "Dylan",
            "Eric", "Ono_Anna", "Sohee"}

def main():
    if len(sys.argv) != 4:
        raise ValueError("Expected local model, device, output")
    model_dir, device, output = sys.argv[1:]
    if not os.path.isabs(model_dir) or not os.path.isdir(model_dir):
        raise ValueError("Local model required")
    if device not in {"cpu", "mps", "cuda:0"}:
        raise ValueError("Unsupported device")
    payload = json.loads(sys.stdin.read(32000))
    if set(payload) != {"text", "language", "speaker"}:
        raise ValueError("Invalid speech request")
    text, language, speaker = (payload[k] for k in ("text", "language", "speaker"))
    if not isinstance(text, str) or not text.strip() or len(text) > 1600 or language not in LANGUAGES or speaker not in SPEAKERS:
        raise ValueError("Invalid speech request")
    import torch
    import soundfile as sf
    from qwen_tts import Qwen3TTSModel
    if device == "mps" and not torch.backends.mps.is_available():
        raise RuntimeError("MPS unavailable")
    if device == "cuda:0" and not torch.cuda.is_available():
        raise RuntimeError("CUDA unavailable")
    torch.set_num_threads(4)
    dtype = torch.float32 if device == "cpu" else torch.float16
    model = Qwen3TTSModel.from_pretrained(
        model_dir, device_map=device, dtype=dtype,
        attn_implementation="sdpa", local_files_only=True,
    )
    with torch.inference_mode():
        wavs, sr = model.generate_custom_voice(text=text, language=language, speaker=speaker)
    sf.write(output, wavs[0], sr, subtype="PCM_16", format="WAV")

if __name__ == "__main__":
    main()
