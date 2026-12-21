"""Generate original test clips with Pillow and an ffmpeg executable.

Set FFMPEG to the executable path, or install imageio-ffmpeg. The clips contain
only locally drawn text and are safe to redistribute with the tests.
"""
import os
from pathlib import Path
import subprocess
from PIL import Image, ImageDraw, ImageFont

ffmpeg = os.environ.get("FFMPEG")
if not ffmpeg:
    import imageio_ffmpeg
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()

directory = Path(__file__).resolve().parent
try:
    font = ImageFont.truetype("arial.ttf", 25)
    small_font = ImageFont.truetype("arial.ttf", 14)
except OSError:
    font = small_font = ImageFont.load_default()

for name, title, subtitle, color in (
    ("oscar-warning-test.mp4", "WARNING", "Synthetic warning clip", "#642323"),
    ("oscar-content-test.mp4", "TEST CONTENT", "Synthetic content clip", "#164b4b"),
):
    image = Image.new("RGB", (320, 180), color)
    draw = ImageDraw.Draw(image)
    draw.text((160, 72), title, font=font, fill="white", anchor="mm")
    draw.text((160, 112), subtitle, font=small_font, fill="white", anchor="mm")
    subprocess.run([
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo",
        "-pixel_format", "rgb24", "-video_size", "320x180", "-framerate", "2",
        "-i", "pipe:0", "-vf", "tpad=stop_mode=clone:stop_duration=60",
        "-t", "61", "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", str(directory / name),
    ], input=image.tobytes(), check=True)
