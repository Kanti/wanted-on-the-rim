"""Speech recognition and voices. Both run locally on the CPU."""

import asyncio
import hashlib
import io
import json
import logging
import os
import re
import time
import wave
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from . import config, library

log = logging.getLogger("rim.speech")
ASR_MODEL = "nemo-parakeet-tdt-0.6b-v3"
RATE = 16000
SPEED = 1.05
SAMPLE = "Mit mir ist zu rechnen. In jeder Währung."


def read_wav(data):
    """Return mono samples with 16 kHz."""
    with wave.open(io.BytesIO(data)) as file:
        if file.getsampwidth() != 2 or file.getnframes() > file.getframerate() * 60:
            raise ValueError("the audio must have 16 bits and at most 60 seconds")
        rate, channels = file.getframerate(), file.getnchannels()
        samples = np.frombuffer(file.readframes(file.getnframes()), dtype="<i2").astype(np.float32) / 32768
    if channels > 1:
        samples = samples.reshape(-1, channels).mean(axis=1)
    if rate != RATE and len(samples):
        count = int(len(samples) * RATE / rate)
        samples = np.interp(np.linspace(0, len(samples) - 1, count), np.arange(len(samples)), samples).astype(np.float32)
    return samples


def write_wav(samples, rate):
    samples = np.clip(np.asarray(samples, dtype=np.float32).reshape(-1), -1, 1)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(rate)
        file.writeframes((samples * 32767).astype("<i2").tobytes())
    return buffer.getvalue()


def speakable(text):
    text = re.sub(r"[„“”\"»«]", "", text).replace("–", ",").replace("—", ",").replace("…", ".")
    return re.sub(r"\s+", " ", text).strip()


def change_pitch(samples, factor):
    """Play the samples faster or slower. This changes the pitch and the length."""
    count = int(len(samples) / factor)
    return np.interp(np.linspace(0, len(samples) - 1, count), np.arange(len(samples)), samples).astype(np.float32)


def same_volume(samples, target=0.075):
    """Give all voices the same volume. Only the loud parts count, because each text has different pauses."""
    blocks = samples[:len(samples) // 512 * 512].reshape(-1, 512)
    if not len(blocks):
        return samples
    volume = np.sort(np.sqrt((blocks ** 2).mean(axis=1)))[len(blocks) // 2:].mean()
    return samples * min(target / max(volume, 1e-4), 0.95 / max(float(np.abs(samples).max()), 1e-4))


def _band(samples, rate, low, high):
    """Keep only the frequencies between `low` and `high`. The edges are soft."""
    spectrum = np.fft.rfft(samples)
    f = np.fft.rfftfreq(len(samples), 1 / rate)
    gain = 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 6)
    return np.fft.irfft(spectrum * gain, len(samples))


def add_effect(samples, rate, effect):
    """Make a voice sound like a droid or like a radio."""
    peak = float(np.abs(samples).max()) or 1.0
    if effect == "droide":
        # Two short echoes give the sound of a metal case. The modulation adds a buzz.
        result = samples * (0.72 + 0.28 * np.sin(2 * np.pi * 62 * np.arange(len(samples)) / rate))
        for delay, gain in ((0.0041, 0.45), (0.0097, 0.28)):
            shift = int(delay * rate)
            result[shift:] += gain * samples[:-shift]
        result = _band(result, rate, 140, 7000)
    elif effect == "funk":
        result = np.tanh(_band(samples / peak, rate, 420, 3000) * 2.2)
        level = np.sqrt(_band(result ** 2, rate, 0, 12).clip(0))
        result = result + np.random.default_rng(1).normal(0, 0.012, len(samples)) + 0.02 * level * np.random.default_rng(2).normal(0, 1, len(samples))
    else:
        return samples
    return (result * peak / (float(np.abs(result).max()) or 1.0)).astype(np.float32)


class Speech:
    """The state of each part is `aus`, `laedt`, `bereit` or `fehler`."""

    def __init__(self):
        self.voices = self.ears = "aus"
        self._tts = self._asr = None
        self._styles = {}
        self._wanted = 0  # sentences that somebody waits for
        self._samples = {}  # voice ID -> task that makes the sample
        # One worker for each part. More workers only slow each other down.
        self._speak = ThreadPoolExecutor(1, "tts")
        self._listen = ThreadPoolExecutor(1, "asr")

    async def start(self):
        if not config.SPEECH:
            return
        os.environ.setdefault("HF_HOME", str(config.DATA.resolve() / "models" / "huggingface"))
        loop = asyncio.get_running_loop()
        self.voices = self.ears = "laedt"
        self._tasks = [loop.create_task(self._load("voices", self._speak, self._load_tts)), loop.create_task(self._prepare_samples())]
        loop.create_task(self._load("ears", self._listen, self._load_asr))

    async def _load(self, part, pool, function):
        begin = time.time()
        for wait in (5, 30, None):
            try:
                await asyncio.get_running_loop().run_in_executor(pool, function)
                setattr(self, part, "bereit")
                log.info("%s: ready after %.0f s", part, time.time() - begin)
                return
            except Exception:
                log.exception("%s: the model did not load", part)
                if wait:
                    await asyncio.sleep(wait)
        setattr(self, part, "fehler")

    def _load_tts(self):
        from supertonic import TTS

        folder = os.environ.get("RIM_TTS_DIR") or config.DATA.resolve() / "models" / "supertonic3"
        self._tts = TTS(model_dir=folder, intra_op_num_threads=config.SPEECH_THREADS)
        self._synth("Bereit.", "M5")

    def _load_asr(self):
        import onnx_asr
        import onnxruntime

        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = config.SPEECH_THREADS
        self._asr = onnx_asr.load_model(ASR_MODEL, quantization="int8", sess_options=options,
                                        providers=["CPUExecutionProvider"])
        self._asr.recognize(np.zeros(RATE, dtype=np.float32), sample_rate=RATE)

    def _style(self, voice):
        """Return the style of a voice. A voice of the library can be a mix of the built-in voices."""
        if voice["id"] not in self._styles:
            parts = [(self._tts.get_voice_style(voice_name=name), share) for name, share in (voice.get("mix") or {voice["id"]: 1}).items()]
            style = parts[0][0]
            if len(parts) > 1:
                total = sum(share for _, share in parts)
                style = type(style)(*(sum(getattr(part, field) * (share / total) for part, share in parts).astype(np.float32) for field in ("ttl", "dp")))
            self._styles[voice["id"]] = style
        return self._styles[voice["id"]]

    def _synth(self, text, voice):
        """Make the audio. The name of a voice can end with "@funk" for a voice on the radio."""
        name, _, effect = voice.partition("@")
        data = library.VOICE.get(name) or library.VOICE[library.NARRATOR]
        pitch = data.get("hoehe", 1)
        audio, _ = self._tts.synthesize(speakable(text), voice_style=self._style(data), lang="de", speed=SPEED * data.get("tempo", 1) / pitch)
        audio = np.asarray(audio, dtype=np.float32).reshape(-1)
        if pitch != 1:
            audio = change_pitch(audio, pitch)
        for kind in (data.get("effekt"), effect):
            audio = add_effect(audio, self._tts.sample_rate, kind) if kind and len(audio) > 1000 else audio
        audio = same_volume(audio)
        return write_wav(audio, self._tts.sample_rate), len(audio) / self._tts.sample_rate

    def _sample_file(self, voice):
        """Return the file of a sample. If the text or the voice changes, the file gets a new name."""
        key = json.dumps([SAMPLE, SPEED, library.VOICE[voice]], sort_keys=True).encode()
        return config.DATA / "hoerproben" / f"{voice}-{hashlib.sha256(key).hexdigest()[:12]}.wav"

    async def sample(self, voice):
        """Return a short sample of a voice as WAV data, or None if there is no voice. The server makes each sample only one time."""
        file = self._sample_file(voice)
        if not file.exists():
            if voice not in self._samples:
                self._samples[voice] = asyncio.create_task(self._make_sample(voice, file))
                self._samples[voice].add_done_callback(lambda _: self._samples.pop(voice, None))
            # If one phone leaves, the other phones still wait for the same sample.
            await asyncio.shield(self._samples[voice])
        return await asyncio.to_thread(file.read_bytes) if file.exists() else None

    async def _make_sample(self, voice, file):
        sound = await self.synth(SAMPLE, voice)
        if sound:
            file.parent.mkdir(parents=True, exist_ok=True)
            part = file.with_suffix(".part")
            part.write_bytes(sound[0])
            part.replace(file)

    async def _prepare_samples(self):
        """Make the samples of all voices in advance. The game always goes first."""
        try:
            files = {voice: self._sample_file(voice) for voice in library.VOICE}
            for old in set((config.DATA / "hoerproben").glob("*.*")) - set(files.values()):
                old.unlink()
            for voice, file in files.items():
                while not file.exists() and (self.voices == "laedt" or self._wanted):
                    await asyncio.sleep(0.5)
                await self.sample(voice)
            log.info("voices: %s samples are ready", sum(file.exists() for file in files.values()))
        except OSError:
            log.exception("the samples of the voices are not complete")

    async def synth(self, text, voice):
        """Return (WAV data, seconds) or None if there is no voice."""
        if self.voices != "bereit" or not re.search(r"\w", text):
            return None
        self._wanted += 1
        try:
            return await asyncio.get_running_loop().run_in_executor(self._speak, self._synth, text, voice)
        except Exception:
            log.exception("no audio for: %s", text)
            return None
        finally:
            self._wanted -= 1

    async def transcribe(self, data):
        if self.ears != "bereit":
            raise RuntimeError("Die Spracherkennung ist noch nicht bereit. Bitte tippe solange.")
        samples = read_wav(data)
        if len(samples) < RATE * 0.25 or float(np.abs(samples).max()) < 0.01:
            return ""

        def run():
            return self._asr.recognize(samples, sample_rate=RATE)

        begin = time.time()
        text = await asyncio.get_running_loop().run_in_executor(self._listen, run)
        log.info("recognized %.1f s of audio in %.1f s", len(samples) / RATE, time.time() - begin)
        return str(text).strip()
