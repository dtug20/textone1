"""Local pitch editing on a mono waveform with smooth boundaries."""

import numpy as np


def rms(signal):
    return float(np.sqrt(np.mean(np.square(signal, dtype=np.float64))))


def raised_pitch(signal, sample_rate, start, end, *, pitch_step=2.0):
    import parselmouth
    from parselmouth.praat import call

    sound = parselmouth.Sound(signal, sampling_frequency=sample_rate)
    manipulation = call(sound, "To Manipulation", 0.01, 75, 550)
    original_tier = call(manipulation, "Extract pitch tier")
    tier = call("Create PitchTier", "localized", sound.xmin, sound.xmax)
    transition = min(0.06, (end - start) / 4)
    voiced_points = 0
    for index in range(1, call(original_tier, "Get number of points") + 1):
        second = call(original_tier, "Get time from index", index)
        hz = call(original_tier, "Get value at index", index)
        edge = np.clip(min(second - start, end - second) / transition, 0, 1)
        if edge > 0:
            voiced_points += 1
        semitones = pitch_step * (0.5 - 0.5 * np.cos(np.pi * edge))
        call(tier, "Add point", second, hz * 2 ** (semitones / 12))
    if voiced_points < 3:
        raise ValueError("Marked region has too few voiced pitch points")

    call([tier, manipulation], "Replace pitch tier")
    shifted = call(manipulation, "Get resynthesis (overlap-add)").values[0]
    if len(shifted) != len(signal):
        raise ValueError("Pitch editing changed the number of samples")
    first, last = round(start * sample_rate), round(end * sample_rate)
    region = shifted[first:last]
    if rms(region) == 0:
        raise ValueError("Pitch editing produced a silent region")
    region = region * (rms(signal[first:last]) / rms(region))
    edge_samples = min(round(0.02 * sample_rate), len(region) // 2)
    fade = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, edge_samples))
    mix = np.ones(len(region))
    mix[:edge_samples] = fade
    mix[-edge_samples:] = fade[::-1]
    output = signal.copy()
    output[first:last] += mix * (region - signal[first:last])
    return output
