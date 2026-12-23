"""Speech recognition and voices. Both run locally on the CPU."""

import asyncio
import io
import logging
import os
import re
import time
import wave
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from . import config

log = logging.getLogger("rim.speech")
ASR_MODEL = "nemo-parakeet-tdt-0.6b-v3"
RATE = 16000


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


class Speech:
    """The state of each part is `aus`, `laedt`, `bereit` or `fehler`."""

    def __init__(self):
        self.voices = self.ears = "aus"
        self._tts = self._asr = None
        self._styles = {}
        # One worker for each part. More workers only slow each other down.
        self._speak = ThreadPoolExecutor(1, "tts")
        self._listen = ThreadPoolExecutor(1, "asr")

    async def start(self):
        if not config.SPEECH:
            return
        os.environ.setdefault("HF_HOME", str(config.DATA.resolve() / "models" / "huggingface"))
        loop = asyncio.get_running_loop()
        self.voices = self.ears = "laedt"
        loop.create_task(self._load("voices", self._speak, self._load_tts))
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

    def _synth(self, text, voice):
        if voice not in self._styles:
            self._styles[voice] = self._tts.get_voice_style(voice_name=voice)
        audio, _ = self._tts.synthesize(speakable(text), voice_style=self._styles[voice], lang="de")
        audio = np.asarray(audio).reshape(-1)
        return write_wav(audio, self._tts.sample_rate), len(audio) / self._tts.sample_rate

    async def synth(self, text, voice):
        """Return (WAV data, seconds) or None if there is no voice."""
        if self.voices != "bereit" or not re.search(r"\w", text):
            return None
        try:
            return await asyncio.get_running_loop().run_in_executor(self._speak, self._synth, text, voice)
        except Exception:
            log.exception("no audio for: %s", text)
            return None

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
