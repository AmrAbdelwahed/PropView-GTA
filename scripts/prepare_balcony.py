"""Prepare a wide, non-wrapping balcony photo for viewport-based loading."""

import argparse
import json
from math import ceil
from pathlib import Path

from PIL import Image, ImageOps


def prepare(source: Path, output: Path, url: str) -> dict:
    with Image.open(source) as original:
        image = ImageOps.exif_transpose(original).convert("RGB")
    width, height = image.size
    columns, rows = ceil(width / 1024), ceil(height / 1024)
    output.mkdir(parents=True, exist_ok=False)
    overview = image.copy()
    overview.thumbnail((1600, 1200), Image.Resampling.LANCZOS)
    overview.save(output / "overview.jpg", quality=88)
    for row in range(rows):
        for col in range(columns):
            bounds = (
                round(col * width / columns), round(row * height / rows),
                round((col + 1) * width / columns), round((row + 1) * height / rows),
            )
            image.crop(bounds).save(output / f"{col}-{row}.jpg", quality=94, subsampling=0)
    path = url.rstrip("/")
    return {
        "balconyView": {
            "type": "wide",
            "src": f"{path}/overview.jpg",
            "tilePath": path,
            "columns": columns,
            "rows": rows,
        }
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path, help="New directory for the overview and detail images")
    parser.add_argument("--url", required=True, help="URL path for that directory in the published tour")
    args = parser.parse_args()
    print(json.dumps(prepare(args.source, args.output, args.url), indent=2))
