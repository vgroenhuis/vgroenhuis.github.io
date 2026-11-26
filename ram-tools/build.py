"""Build ram-tools/index.html: encrypt a student snapshot with a password.

Usage:  python build.py path/to/students.json
        (password is asked interactively; or set RAM_TOOLS_PASSWORD)

The plaintext JSON must never be committed. Only the encrypted index.html is.
Encryption: PBKDF2-SHA256 (600k iterations) -> AES-256-GCM, decrypted in the
browser with WebCrypto.
"""
import base64, getpass, json, os, sys
from pathlib import Path
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ITER = 600_000
here = Path(__file__).resolve().parent

data = Path(sys.argv[1]).read_text(encoding="utf-8")
json.loads(data)  # validate

pw = os.environ.get("RAM_TOOLS_PASSWORD")
if not pw:
    pw = getpass.getpass("Password for RaM tools: ")
    if pw != getpass.getpass("Repeat password: "):
        sys.exit("Passwords do not match.")
if len(pw) < 10:
    sys.exit("Use at least 10 characters.")

salt, iv = os.urandom(16), os.urandom(12)
key = PBKDF2HMAC(hashes.SHA256(), 32, salt, ITER).derive(pw.encode())
ct = AESGCM(key).encrypt(iv, data.encode("utf-8"), None)
b = lambda x: base64.b64encode(x).decode()
payload = json.dumps({"iter": ITER, "salt": b(salt), "iv": b(iv), "data": b(ct)})

html = (here / "template.html").read_text(encoding="utf-8").replace("__PAYLOAD__", payload)
(here / "index.html").write_text(html, encoding="utf-8", newline="\n")
print(f"Wrote {here / 'index.html'} ({len(ct)} bytes encrypted).")
