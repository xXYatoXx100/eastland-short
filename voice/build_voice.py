# The narration for this episode is recorded by the user (ElevenLabs, "Mohammed - Deep Arabic Narrator"
# style English read) and committed as voice/voice.mp3.  mix.py consumes voice/voice.wav at 48 kHz mono
# 16-bit, so this step only transcodes it and reports the duration: the assemble job muxes with -shortest,
# so a voice longer than the picture would clip the last word, and a shorter one would cut the tail music.
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MP3 = os.path.join(HERE, "voice.mp3")
WAV = os.path.join(HERE, "voice.wav")
TOTAL_FRAMES = 2597
FPS = 30


def main():
    if not os.path.exists(MP3):
        sys.exit(f"missing {MP3}")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", MP3, "-ac", "1", "-ar", "48000",
                    "-c:a", "pcm_s16le", WAV], check=True)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                "-of", "csv=p=0", WAV], capture_output=True, text=True).stdout.strip())
    want = TOTAL_FRAMES / FPS
    print(f"voice: {dur:.3f} s, picture {want:.3f} s, delta {dur - want:+.3f} s")
    if abs(dur - want) > 0.30:
        sys.exit(f"voice and picture lengths disagree by {dur - want:+.3f} s (limit 0.30)")


if __name__ == "__main__":
    main()
