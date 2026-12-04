"""Cut the quiet opening off the background music and fade the new start in.

The source recording opens with a slow swell that sits near -35 dBFS for its
first 3 s (inaudible on a phone speaker; the song itself averages -20 dBFS).

macOS only (uses afconvert). Standard library only.

Usage:
  python3 scripts/trim-music.py references/audio/silent-night-original.mp3 3 public/audio/silent-night.m4a
"""
import array
import os
import subprocess
import sys
import tempfile
import wave

FADE_S = 0.06  # short fade at the cut, so the new start doesn't click
AAC = ['-f', 'm4af', '-d', 'aac', '-b', '128000', '-q', '127', '-s', '2']


def main(src, cut_s, out):
    with tempfile.TemporaryDirectory() as tmp:
        decoded = os.path.join(tmp, 'decoded.wav')
        trimmed = os.path.join(tmp, 'trimmed.wav')
        subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16', src, decoded], check=True)

        with wave.open(decoded) as w:
            params = w.getparams()
            w.setpos(int(cut_s * params.framerate))
            frames = w.readframes(params.nframes)

        samples = array.array('h', frames)
        if sys.byteorder == 'big':
            samples.byteswap()
        channels = params.nchannels
        fade_frames = int(FADE_S * params.framerate)
        for i in range(min(fade_frames * channels, len(samples))):
            samples[i] = int(samples[i] * (i // channels) / fade_frames)
        if sys.byteorder == 'big':
            samples.byteswap()

        with wave.open(trimmed, 'wb') as w:
            w.setnchannels(channels)
            w.setsampwidth(params.sampwidth)
            w.setframerate(params.framerate)
            w.writeframes(samples.tobytes())

        subprocess.run(['afconvert', *AAC, trimmed, out], check=True)


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(sys.argv[1], float(sys.argv[2]), sys.argv[3])
