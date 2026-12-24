"""Builds the extension zip: python3 build.py [--private real-results.json]

The default build is public. It stops if private results or an unexpected file would get in.
"""
import json
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).parent
PRIVATE = "real-results.json"


def files():
    m = json.loads((HERE / "manifest.json").read_text())
    pages = ["popup.html", "popup.js", "settings.html", "settings.js", "privacy.html", "page.css"]
    return m, ["manifest.json", m["background"]["service_worker"], *m["content_scripts"][0]["js"], *m["icons"].values(), *pages]


def build(private=None, out=HERE / "dist"):
    manifest, names = files()
    out.mkdir(exist_ok=True)
    target = out / f"{manifest['name']}-{manifest['version']}{'-private' if private else ''}.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for name in names:
            z.write(HERE / name, name)  # a missing file stops the build
        if private:
            z.write(private, PRIVATE)
    if not private and PRIVATE in zipfile.ZipFile(target).namelist():
        target.unlink()
        sys.exit("Private results must not be in a public build")
    return target


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and (args[0] != "--private" or len(args) != 2):
        sys.exit(__doc__)
    print(build(args[1] if args else None))
