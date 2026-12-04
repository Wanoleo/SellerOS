from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
from threading import BoundedSemaphore

from PIL import Image, ImageOps, UnidentifiedImageError

from api.domain.evidence import (
    MAX_DIMENSION,
    MAX_DISPLAY_BYTES,
    MAX_PIXELS,
    MAX_UPLOAD_BYTES,
)
from api.domain.models import DomainError

_decoders = BoundedSemaphore(2)
FORMATS = {"image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP"}


@dataclass(frozen=True)
class PreparedImage:
    sha256: str
    display_sha256: str
    dhash: str
    original_mime_type: str
    original_size: int
    width: int
    height: int
    had_exif: bool
    display: bytes
    metadata_anomaly: bool = False


def prepare_image(data: bytes, mime: str) -> PreparedImage:
    if len(data) > MAX_UPLOAD_BYTES:
        raise DomainError("image_too_large", "Image upload exceeds limit", 413)
    mime = mime.partition(";")[0].strip().lower()
    detected = (
        "image/png"
        if data.startswith(b"\x89PNG\r\n\x1a\n")
        else "image/jpeg"
        if data.startswith(b"\xff\xd8\xff")
        else "image/webp"
        if data.startswith(b"RIFF") and data[8:12] == b"WEBP"
        else None
    )
    if detected != mime or mime not in FORMATS:
        raise DomainError(
            "invalid_image", "Supported image MIME and signature required", 422
        )
    if not _decoders.acquire(blocking=False):
        raise DomainError("image_busy", "Image processing capacity exceeded", 503)
    try:
        with Image.open(BytesIO(data), formats=[FORMATS[mime]]) as probe:
            if (
                max(probe.size) > MAX_DIMENSION
                or probe.width * probe.height > MAX_PIXELS
            ):
                raise DomainError(
                    "image_too_large", "Decoded image dimensions exceed limit", 413
                )
            if getattr(probe, "is_animated", False):
                raise DomainError(
                    "invalid_image", "Animated images are not accepted", 422
                )
            had_exif = bool(probe.info.get("exif"))
            probe.verify()
        with Image.open(BytesIO(data), formats=[FORMATS[mime]]) as source:
            software = source.getexif().get(305, "")
            # A declared editing application is only a review signal. It is not
            # evidence of fraud, and ordinary camera metadata does not trigger it.
            metadata_anomaly = isinstance(software, str) and any(
                marker in software[:256].casefold()
                for marker in ("photoshop", "gimp", "paint.net", "affinity photo")
            )
            source.load()
            with (
                ImageOps.exif_transpose(source) as upright,
                Image.new("RGB", upright.size, "white") as clean,
            ):
                if "A" in upright.getbands() or "transparency" in upright.info:
                    with upright.convert("RGBA") as rgba:
                        clean.paste(rgba, (0, 0), rgba.getchannel("A"))
                else:
                    clean.paste(upright.convert("RGB"))
                output = BytesIO()
                clean.save(output, format="PNG", compress_level=6)
                display = output.getvalue()
                if len(display) > MAX_DISPLAY_BYTES:
                    raise DomainError(
                        "image_too_large", "Normalized image exceeds limit", 413
                    )
                with clean.convert("L").resize((9, 8)) as small:
                    pixels = small.tobytes()
                bits = 0
                for y in range(8):
                    for x in range(8):
                        bits = (bits << 1) | int(
                            pixels[y * 9 + x] > pixels[y * 9 + x + 1]
                        )
                return PreparedImage(
                    sha256(data).hexdigest(),
                    sha256(display).hexdigest(),
                    f"{bits:016x}",
                    mime,
                    len(data),
                    clean.width,
                    clean.height,
                    had_exif,
                    display,
                    metadata_anomaly,
                )
    except Image.DecompressionBombError as exc:
        raise DomainError(
            "image_too_large", "Decoded image dimensions exceed limit", 413
        ) from exc
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise DomainError(
            "invalid_image", "Image cannot be decoded safely", 422
        ) from exc
    finally:
        _decoders.release()
