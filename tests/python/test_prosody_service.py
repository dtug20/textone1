"""Security and signal checks for the short-audio emphasis endpoint."""

import base64
import io
import os
import unittest
from unittest.mock import patch

import numpy as np
import soundfile as sf
from fastapi.testclient import TestClient

from services.prosody import emphasis_service as service


class FakeRecognizer:
    def __call__(self, *_args, **_kwargs):
        return {"chunks": [{"text": " hello", "timestamp": (0.2, 0.6)}]}


class ProsodyServiceTest(unittest.TestCase):
    def setUp(self):
        self.settings = patch.dict(os.environ, {"PROSODY_API_KEY": "test-key"})
        self.settings.start()
        self.previous_model = service._model
        service._model = FakeRecognizer()
        self.client = TestClient(service.app)
        sample_rate = 16000
        signal = (0.2 * np.sin(2 * np.pi * 220 * np.arange(sample_rate) / sample_rate)).astype(np.float32)
        output = io.BytesIO()
        sf.write(output, signal, sample_rate, format="WAV", subtype="PCM_16")
        self.original = output.getvalue()
        self.payload = {
            "audioBase64": base64.b64encode(self.original).decode("ascii"),
            "text": "Say hello now.",
            "phrase": "hello",
            "language": "en",
            "gainDb": 1.5,
        }

    def tearDown(self):
        self.client.close()
        service._model = self.previous_model
        self.settings.stop()

    def test_rejects_missing_key_before_model_use(self):
        response = self.client.post("/emphasize", json=self.payload)
        self.assertEqual(response.status_code, 401)

    def test_emphasizes_only_aligned_region_without_changing_duration(self):
        response = self.client.post("/emphasize", json=self.payload, headers={"x-api-key": "test-key"})
        self.assertEqual(response.status_code, 200, response.text)
        edited = base64.b64decode(response.json()["audioBase64"])
        before, rate = sf.read(io.BytesIO(self.original), dtype="float32")
        after, edited_rate = sf.read(io.BytesIO(edited), dtype="float32")
        self.assertEqual(rate, edited_rate)
        self.assertEqual(len(before), len(after))
        np.testing.assert_array_equal(before[:round(0.2 * rate)], after[:round(0.2 * rate)])
        np.testing.assert_array_equal(before[round(0.6 * rate):], after[round(0.6 * rate):])
        self.assertGreater(np.sqrt(np.mean(after[4000:8000] ** 2)), np.sqrt(np.mean(before[4000:8000] ** 2)))

    def test_rejects_ambiguous_phrase(self):
        payload = {**self.payload, "text": "hello and hello"}
        response = self.client.post("/emphasize", json=payload, headers={"x-api-key": "test-key"})
        self.assertEqual(response.status_code, 422)

    def test_pitch_raises_only_the_aligned_region_at_the_requested_level(self):
        payload = {**self.payload, "pitchSemitones": 1}
        response = self.client.post("/emphasize", json=payload, headers={"x-api-key": "test-key"})
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual(result["pitchSemitones"], 1)
        self.assertNotIn("appliedGainDb", result)
        before, rate = sf.read(io.BytesIO(self.original), dtype="int16")
        after, edited_rate = sf.read(io.BytesIO(base64.b64decode(result["audioBase64"])), dtype="int16")
        self.assertEqual(rate, edited_rate)
        self.assertEqual(len(before), len(after))
        np.testing.assert_array_equal(before[:3200], after[:3200])
        np.testing.assert_array_equal(before[9600:], after[9600:])
        segment = after[4800:8000]
        frequency = np.fft.rfftfreq(len(segment), 1 / rate)[np.argmax(np.abs(np.fft.rfft(segment)))]
        self.assertAlmostEqual(frequency, 220 * 2 ** (1 / 12), delta=5)

    def test_rejects_phrase_missing_from_audio_instead_of_returning_original(self):
        payload = {**self.payload, "text": "Say world now.", "phrase": "world"}
        response = self.client.post("/emphasize", json=payload, headers={"x-api-key": "test-key"})
        self.assertEqual(response.status_code, 422)

    def test_does_not_match_across_an_untimed_spoken_word(self):
        chunks = [
            {"text": "very", "timestamp": (0.1, 0.3)},
            {"text": "very", "timestamp": (0.3, None)},
            {"text": "good", "timestamp": (0.4, 0.6)},
        ]
        self.assertIsNone(service._unique_phrase_times(chunks, "very good", 1.0))

    def test_keeps_an_untimed_duplicate_in_the_ambiguity_check(self):
        chunks = [
            {"text": "hello", "timestamp": (0.1, 0.3)},
            {"text": "hello", "timestamp": (0.3, None)},
        ]
        self.assertIsNone(service._unique_phrase_times(chunks, "hello", 1.0))


if __name__ == "__main__":
    unittest.main()
