"""Builds the extension zip: python3 build.py [--private real-results.json]

The default build is public. It stops if private results or an unexpected file would get in.
"""
import json
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).parent
PRIVATE = "real-results.json"
# Public half of a throwaway key. It gives private builds one fixed ID, so Chrome keeps saved data
# when a newer private folder is loaded. The store doesn't take a key, so the public build has none.
PRIVATE_KEY_ID = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEArqTuVDjQBtufxMTgWAoSKkzzlQ86JJxbBskdYz1oIxZ/CKLUBFVJ88yDApe9pg2GptT7gcGNOmjm9txYyjj+MMjRCEridvELnKMdtXgZIxrph6trz9onXV9X0lWb1K70Fd/h26vlL/C2b8a4+W3RDsz6xlIOKfbhwuRdamViJ7n+8wiA5ZstYoU4wnYBl02dVK6NrHLyi7c+q1+LW7qoVrNWnnYpnuqgkXY7+gpUxXzjS2y7k1SABbcET+gGxN1ACRwBasYPHEqg31etQa6aD12sMZDzuZj+ZRJt1oh0itrSb4U3vLP5M4D656GNTofsbWaeVxPKurnzdJ4MyJH3GwIDAQAB"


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
            if private and name == "manifest.json":
                z.writestr(name, json.dumps({**manifest, "name": manifest["name"] + " (private)", "key": PRIVATE_KEY_ID}, indent=2))
            else:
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
