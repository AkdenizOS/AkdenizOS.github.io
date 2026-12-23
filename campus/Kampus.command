#!/usr/bin/env python3
import errno
import secrets
import subprocess
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

address = ("127.0.0.1", 48173)
url = f"http://{address[0]}:{address[1]}/campus/"


def preview():
    print(url, flush=True)
    if "--no-open" not in sys.argv:
        subprocess.run(["open", "-a", "Comet", url], check=True)


# The service worker requests the whole offline file list on first visit.
class Server(ThreadingHTTPServer):
    request_queue_size = 128


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"


with TemporaryDirectory() as root:
    (Path(root) / "campus").symlink_to(Path(__file__).resolve().parent)
    (Path(root) / "campus-lobi.txt").write_text(secrets.token_hex(16))
    try:
        server = Server(address, partial(Handler, directory=root))
    except OSError as error:
        if error.errno != errno.EADDRINUSE:
            raise
        with urlopen(url, timeout=2) as page:
            if "Akdeniz Kampüsü · AkdenizOS" not in page.read().decode():
                raise SystemExit("48173 numaralı port başka bir uygulamada açık.")
        preview()
    else:
        with server:
            preview()
            print("Önizlemeyi durdurmak için Control+C tuşlarına bas.", flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
