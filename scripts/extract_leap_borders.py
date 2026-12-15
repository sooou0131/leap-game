import json
import re
import zlib
from pathlib import Path

PDF_PATH = Path("/Users/k20250381/Desktop/LEAP.pdf")
OUT_PATH = Path("/Users/k20250381/Documents/leap game/scripts/leap_borders.json")


def main() -> None:
    data = PDF_PATH.read_bytes()
    m = re.search(rb"4 0 obj\s*<<[^>]+>>\s*stream\r?\n", data)
    if not m:
        raise RuntimeError("Could not locate 4 0 obj stream in LEAP.pdf")
    start = m.end()
    end = data.find(b"endstream", start)
    dec = zlib.decompress(data[start:end])

    rects = re.findall(
        rb"([\d.\-]+)\s+([\d.\-]+)\s+m\s+([\d.\-]+)\s+([\d.\-]+)\s+l\s+"
        rb"([\d.\-]+)\s+([\d.\-]+)\s+l\s+([\d.\-]+)\s+([\d.\-]+)\s+l\s+h\s+f",
        dec,
    )

    # Collect horizontal border segments spanning col1 (x around 77.9..222.7)
    col1_ys = []
    for r in rects:
        x1, y1, x2, y2, x3, y3, x4, y4 = map(float, r)
        w = abs(x2 - x1)
        h = abs(y3 - y2)
        if h < 2.0 and w > 100 and 70.0 <= min(x1, x2) <= 85.0:
            # Top/bottom of thin horizontal border rect; use top edge max(y1, y3)
            col1_ys.append(max(y1, y3))

    # Deduplicate close Y values and sort descending (top of table first)
    col1_ys.sort(reverse=True)
    borders: list[float] = []
    for y in col1_ys:
        if not borders or abs(borders[-1] - y) > 2.0:
            borders.append(y)

    print(f"Found {len(borders)} unique horizontal borders (expected 2301)")
    if len(borders) != 2301:
        raise RuntimeError(f"Expected 2301 borders, got {len(borders)}")

    y0 = borders[0]
    rows = []
    for i in range(2300):
        top_offset = y0 - borders[i]
        bottom_offset = y0 - borders[i + 1]
        rows.append(
            {
                "index": i + 1,
                "topOffset": round(top_offset, 4),
                "bottomOffset": round(bottom_offset, 4),
                "height": round(bottom_offset - top_offset, 4),
            }
        )

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(rows, ensure_ascii=False, indent=2))
    print(f"Wrote {len(rows)} row geometry records to {OUT_PATH}")


if __name__ == "__main__":
    main()
