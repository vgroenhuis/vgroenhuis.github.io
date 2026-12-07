"""Build ram-tools/index.html: encrypt a student snapshot with a password.

Usage:  python build.py path/to/students.json

The password comes from, in this order: the RAM_TOOLS_PASSWORD environment
variable, Windows Credential Manager (generic credential "RaMTools"), or an
interactive prompt. Store it once in Credential Manager with:
    cmdkey /generic:RaMTools /user:ramtools /pass
(cmdkey then asks for the password without showing it.)

A password that does not open the currently published page is refused when it
comes from the environment or Credential Manager, and needs an explicit
confirmation when typed, so a wrong password cannot lock everyone out.

The plaintext JSON must never be committed. Only the encrypted index.html is.
Encryption: PBKDF2-SHA256 (600k iterations) -> AES-256-GCM, decrypted in the
browser with WebCrypto.
"""
import base64, getpass, json, os, re, sys
from pathlib import Path
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ITER = 600_000
here = Path(__file__).resolve().parent

data = Path(sys.argv[1]).read_text(encoding="utf-8")
json.loads(data)  # validate

CRED_TARGET = "RaMTools"


def stored_password():
    """The generic credential CRED_TARGET from Windows Credential Manager, or None."""
    if sys.platform != "win32":
        return None
    import ctypes
    from ctypes import wintypes

    class CREDENTIAL(ctypes.Structure):
        _fields_ = [("Flags", wintypes.DWORD), ("Type", wintypes.DWORD),
                    ("TargetName", wintypes.LPWSTR), ("Comment", wintypes.LPWSTR),
                    ("LastWritten", wintypes.FILETIME), ("CredentialBlobSize", wintypes.DWORD),
                    ("CredentialBlob", ctypes.POINTER(ctypes.c_ubyte)), ("Persist", wintypes.DWORD),
                    ("AttributeCount", wintypes.DWORD), ("Attributes", ctypes.c_void_p),
                    ("TargetAlias", wintypes.LPWSTR), ("UserName", wintypes.LPWSTR)]

    adv = ctypes.WinDLL("advapi32", use_last_error=True)
    adv.CredReadW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                              ctypes.POINTER(ctypes.POINTER(CREDENTIAL))]
    adv.CredReadW.restype = wintypes.BOOL
    adv.CredFree.argtypes = [ctypes.c_void_p]
    ptr = ctypes.POINTER(CREDENTIAL)()
    if not adv.CredReadW(CRED_TARGET, 1, 0, ctypes.byref(ptr)):  # 1 = CRED_TYPE_GENERIC
        return None
    try:
        c = ptr.contents
        return ctypes.string_at(c.CredentialBlob, c.CredentialBlobSize).decode("utf-16-le") or None
    finally:
        adv.CredFree(ptr)


def opens_published_page(pw):
    """True/False: pw decrypts the current index.html. None: there is no page to check against."""
    try:
        m = re.search(r"const PAYLOAD = (\{.*?\});", (here / "index.html").read_text(encoding="utf-8"))
        old = json.loads(m.group(1))
        d = base64.b64decode
    except Exception:
        return None
    try:
        k = PBKDF2HMAC(hashes.SHA256(), 32, d(old["salt"]), old["iter"]).derive(pw.encode())
        AESGCM(k).decrypt(d(old["iv"]), d(old["data"]), None)
        return True
    except Exception:
        return False


pw, source = os.environ.get("RAM_TOOLS_PASSWORD"), "RAM_TOOLS_PASSWORD"
if not pw:
    pw, source = stored_password(), "Windows Credential Manager"
if pw:
    if opens_published_page(pw) is False:
        sys.exit(f"The password from {source} does not open the currently published page. Nothing written.")
    print(f"Using the password from {source}.")
else:
    pw = getpass.getpass("Password for RaM tools: ")
    if pw != getpass.getpass("Repeat password: "):
        sys.exit("Passwords do not match.")
    if opens_published_page(pw) is False:
        if input("This password does NOT open the currently published page. Type CHANGE to use it anyway: ") != "CHANGE":
            sys.exit("Nothing written.")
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
