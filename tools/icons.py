"""Erzeugt die App-Icons (weißer Haken auf Grün) ohne Zusatzpakete."""
import struct
import zlib
from pathlib import Path

GRUEN, WEISS = (47, 107, 63), (255, 255, 255)


def abstand(px, py, a, b):
    """Abstand eines Punkts zur Strecke a-b."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)))
    return ((px - a[0] - t * dx) ** 2 + (py - a[1] - t * dy) ** 2) ** 0.5


def png(groesse, pfad):
    zeilen = bytearray()
    for y in range(groesse):
        zeilen.append(0)
        for x in range(groesse):
            u, v = x / groesse, y / groesse
            haken = min(abstand(u, v, (.28, .52), (.43, .67)), abstand(u, v, (.43, .67), (.73, .35)))
            zeilen.extend(WEISS if haken < .055 else GRUEN)

    def block(art, daten):
        return struct.pack(">I", len(daten)) + art + daten + struct.pack(">I", zlib.crc32(art + daten))

    kopf = struct.pack(">IIBBBBB", groesse, groesse, 8, 2, 0, 0, 0)
    pfad.write_bytes(b"\x89PNG\r\n\x1a\n" + block(b"IHDR", kopf)
                     + block(b"IDAT", zlib.compress(bytes(zeilen), 9)) + block(b"IEND", b""))


ziel = Path(__file__).resolve().parent.parent / "app" / "icons"
ziel.mkdir(exist_ok=True)
for groesse in (192, 512):
    png(groesse, ziel / f"icon-{groesse}.png")
print("Icons erzeugt in", ziel)
