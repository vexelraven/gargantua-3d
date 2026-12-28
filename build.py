"""Build the self-contained HTML from the browser sources and packed disk data."""
from pathlib import Path

root = Path(__file__).resolve().parent
src = root / "src"
html = (src / "index.html").read_text(encoding="utf-8")
for name in ("style.css", "orbit.js", "space.frag", "app.js", "radiance.b64"):
    placeholder = f"@@{name}@@"
    if html.count(placeholder) != 1:
        raise ValueError(f"Expected one {placeholder} in src/index.html")
    html = html.replace(placeholder, (src / name).read_text(encoding="utf-8"))

(root / "index.html").write_bytes(html.encode("utf-8"))
