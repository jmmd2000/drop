# /// script
# requires-python = ">=3.12"
# dependencies = ["cryptography==51.0.1"]
# ///
"""Works out Drop's test vectors a second time, sharing no code with the TypeScript.

Run it from the repo root: uv run packages/protocol/scripts/generate_vectors.py

The curve arithmetic is plain Python integers. SHA-256, HMAC and HKDF come from the
standard library, and AES-GCM comes from the cryptography package.
"""

import hashlib
import hmac
import json
import struct
from dataclasses import dataclass
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

OUTPUT_PATH = Path(__file__).parent.parent / "src" / "crypto" / "fixtures" / "vectors.json"

FIELD_PRIME = 0xFFFFFFFF00000001000000000000000000000000FFFFFFFFFFFFFFFFFFFFFFFF
CURVE_B = 0x5AC635D8AA3A93E7B3EBBD55769886BC651D06B0CC53B0F63BCE3C3E27D2604B
ORDER = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551

CONTROL_FRAME_TYPE = 1
CHUNK_FRAME_TYPE = 2
CHUNK_BYTES = 64_000


@dataclass(frozen=True)
class Point:
    """A point on P-256. None stands for the point at infinity."""

    x: int
    y: int


@dataclass(frozen=True)
class Exchange:
    """Every value one SPAKE2 exchange produces."""

    value_a: bytes
    value_b: bytes
    ke: bytes
    mac_a: bytes
    mac_b: bytes


GENERATOR = Point(
    0x6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296,
    0x4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5,
)


def decompress(compressed: str) -> Point:
    """Works out a point's y from its x and the sign in the first byte.

    :param compressed: the 33-byte compressed point as hex
    :returns: the point
    """
    data = bytes.fromhex(compressed)
    x = int.from_bytes(data[1:], "big")
    y_squared = (pow(x, 3, FIELD_PRIME) - 3 * x + CURVE_B) % FIELD_PRIME
    y = pow(y_squared, (FIELD_PRIME + 1) // 4, FIELD_PRIME)
    if y % 2 != data[0] % 2:
        y = FIELD_PRIME - y
    return Point(x, y)


M_POINT = decompress("02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f")
N_POINT = decompress("03d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49")


def add(first: Point | None, second: Point | None) -> Point | None:
    """Adds two points.

    :param first: a point, or None for infinity
    :param second: a point, or None for infinity
    :returns: the sum, or None for infinity
    """
    if first is None:
        return second
    if second is None:
        return first
    if first.x == second.x and (first.y + second.y) % FIELD_PRIME == 0:
        return None
    if first == second:
        slope = (3 * first.x * first.x - 3) * pow(2 * first.y, -1, FIELD_PRIME)
    else:
        slope = (second.y - first.y) * pow(second.x - first.x, -1, FIELD_PRIME)
    x = (slope * slope - first.x - second.x) % FIELD_PRIME
    y = (slope * (first.x - x) - first.y) % FIELD_PRIME
    return Point(x, y)


def multiply(scalar: int, point: Point | None) -> Point | None:
    """Multiplies a point by a number, by doubling and adding.

    :param scalar: the number
    :param point: a point, or None for infinity
    :returns: the product, or None for infinity
    """
    result = None
    while scalar > 0:
        if scalar % 2 == 1:
            result = add(result, point)
        point = add(point, point)
        scalar //= 2
    return result


def subtract(first: Point | None, second: Point | None) -> Point | None:
    """Subtracts the second point from the first.

    :param first: a point, or None for infinity
    :param second: a point, or None for infinity
    :returns: the difference, or None for infinity
    """
    if second is None:
        return first
    return add(first, Point(second.x, FIELD_PRIME - second.y))


def encode(point: Point | None) -> bytes:
    """Writes a point in the uncompressed form.

    :param point: the point
    :returns: 65 bytes, starting with 04
    :raises ValueError: if the point is infinity, which has no such form
    """
    if point is None:
        raise ValueError("Infinity can't be encoded")
    return b"\x04" + point.x.to_bytes(32, "big") + point.y.to_bytes(32, "big")


def sha256_hmac(key: bytes, message: bytes) -> bytes:
    """HMAC-SHA256 of a message.

    :param key: the key
    :param message: the message
    :returns: 32 bytes
    """
    return hmac.new(key, message, hashlib.sha256).digest()


def hkdf(key_material: bytes, salt: bytes, info: bytes, length: int) -> bytes:
    """HKDF-SHA256 from RFC 5869.

    :param key_material: the input key
    :param salt: the salt, which can be empty
    :param info: the label
    :param length: how many bytes to make
    :returns: the output key
    """
    extracted = sha256_hmac(salt or bytes(32), key_material)
    output = b""
    block = b""
    block_number = 1
    while len(output) < length:
        block = sha256_hmac(extracted, block + info + bytes([block_number]))
        output += block
        block_number += 1
    return output[:length]


def exchange(w: int, x: int, y: int, id_a: bytes, id_b: bytes, aad: bytes) -> Exchange:
    """Runs both sides of a SPAKE2 exchange with known secrets.

    :param w: the number made from the code
    :param x: A's secret
    :param y: B's secret
    :param id_a: A's identity
    :param id_b: B's identity
    :param aad: the extra data in the confirmation keys
    :returns: the values both sides end up with
    :raises AssertionError: if the two sides reach different shared points
    """
    value_a = add(multiply(x, GENERATOR), multiply(w, M_POINT))
    value_b = add(multiply(y, GENERATOR), multiply(w, N_POINT))
    shared_at_a = multiply(x, subtract(value_b, multiply(w, N_POINT)))
    shared_at_b = multiply(y, subtract(value_a, multiply(w, M_POINT)))
    assert shared_at_a == shared_at_b

    parts = [
        id_a,
        id_b,
        encode(value_a),
        encode(value_b),
        encode(shared_at_a),
        w.to_bytes(32, "big"),
    ]
    transcript = b"".join(struct.pack("<Q", len(part)) + part for part in parts)
    transcript_hash = hashlib.sha256(transcript).digest()
    confirmation_keys = hkdf(transcript_hash[16:], b"", b"ConfirmationKeys" + aad, 32)
    return Exchange(
        value_a=encode(value_a),
        value_b=encode(value_b),
        ke=transcript_hash[:16],
        mac_a=sha256_hmac(confirmation_keys[:16], transcript),
        mac_b=sha256_hmac(confirmation_keys[16:], transcript),
    )


def check_against_rfc() -> None:
    """Runs the first test vector in RFC 9382 Appendix B.

    :raises AssertionError: if any value differs from the RFC
    """
    result = exchange(
        w=0x2EE57912099D31560B3A44B1184B9B4866E904C49D12AC5042C97DCA461B1A5F,
        x=0x43DD0FD7215BDCB482879FCA3220C6A968E66D70B1356CAC18BB26C84A78D729,
        y=0xDCB60106F276B02606D8EF0A328C02E4B629F84F89786AF5BEFB0BC75B6E66BE,
        id_a=b"server",
        id_b=b"client",
        aad=b"",
    )
    assert result.value_a.hex() == (
        "04a56fa807caaa53a4d28dbb9853b9815c61a411118a6fe516a8798434751470f9010153ac33d0d5f2047ffdb1a3e42c9b4e6be662766e1eeb4116988ede5f912c"
    )
    assert result.value_b.hex() == (
        "0406557e482bd03097ad0cbaa5df82115460d951e3451962f1eaf4367a420676d09857ccbc522686c83d1852abfa8ed6e4a1155cf8f1543ceca528afb591a1e0b7"
    )
    assert result.ke.hex() == "0e0672dc86f8e45565d338b0540abe69"
    assert result.mac_a.hex() == "58ad4aa88e0b60d5061eb6b5dd93e80d9c4f00d127c65b3b35b1b5281fee38f0"
    assert result.mac_b.hex() == "d3e2e547f1ae04f2dbdbf0fc4b79f8ecff2dff314b5d32fe9fcef2fb26dc459b"


def control_frame(key: bytes, counter: int, plaintext: bytes) -> bytes:
    """Encrypts one control message.

    :param key: the key for its direction
    :param counter: its place in that direction
    :param plaintext: the JSON
    :returns: the whole frame
    """
    counter_bytes = struct.pack(">Q", counter)
    ciphertext = AESGCM(key).encrypt(bytes(4) + counter_bytes, plaintext, b"drop/1/control")
    return bytes([CONTROL_FRAME_TYPE]) + counter_bytes + ciphertext


def chunk_frames(key: bytes, file_number: int, content: bytes) -> list[bytes]:
    """Encrypts a whole file.

    :param key: the data key
    :param file_number: the file's place in the offer
    :param content: the file
    :returns: a frame for each chunk
    """
    chunks = [
        content[start : start + CHUNK_BYTES] for start in range(0, len(content), CHUNK_BYTES)
    ] or [b""]
    frames = []
    for chunk_number, chunk in enumerate(chunks):
        nonce = struct.pack(">IQ", file_number, chunk_number)
        position = nonce + bytes([chunk_number == len(chunks) - 1])
        ciphertext = AESGCM(key).encrypt(nonce, chunk, b"drop/1/chunk" + position)
        frames.append(bytes([CHUNK_FRAME_TYPE]) + position + ciphertext)
    return frames


def file_vector(key: bytes, file_number: int, size: int) -> dict[str, object]:
    """Describes a made-up file, whose byte at each index is the index modulo 251.

    :param key: the data key
    :param file_number: the file's place in the offer
    :param size: how many bytes it has
    :returns: the file, with a hash of each frame in place of the long frame itself
    """
    content = bytes(index % 251 for index in range(size))
    return {
        "fileNumber": file_number,
        "size": size,
        "sha256": hashlib.sha256(content).hexdigest(),
        "frameHashes": [
            hashlib.sha256(frame).hexdigest() for frame in chunk_frames(key, file_number, content)
        ],
    }


def make_vectors() -> dict[str, object]:
    """Works out every value the TypeScript tests check.

    :returns: the vectors, with bytes as hex
    """
    code = "75-rib-security"
    x = 0x1F4C6B2E9D8A7053E1B2C3D4F5061728394A5B6C7D8E9FA0B1C2D3E4F5061728
    y = 0x2A3B4C5D6E7F8091A2B3C4D5E6F708192A3B4C5D6E7F8091A2B3C4D5E6F70819
    id_a = b"drop/1/sender"
    id_b = b"drop/1/receiver"
    aad = b"drop/1"

    w = int.from_bytes(hkdf(code.encode(), b"drop/1/w", b"", 40), "big") % ORDER
    result = exchange(w, x, y, id_a, id_b, aad)
    control_from_sender = hkdf(result.ke, b"", b"drop/1/control/sender", 32)
    control_from_receiver = hkdf(result.ke, b"", b"drop/1/control/receiver", 32)
    data = hkdf(result.ke, b"", b"drop/1/data", 32)

    messages = ['{"type":"note","text":"first"}', '{"type":"note","text":"héllo ✓"}']
    return {
        "code": code,
        "w": f"{w:064x}",
        "exchange": {
            "x": f"{x:064x}",
            "y": f"{y:064x}",
            "idA": id_a.decode(),
            "idB": id_b.decode(),
            "aad": aad.decode(),
            "valueA": result.value_a.hex(),
            "valueB": result.value_b.hex(),
            "ke": result.ke.hex(),
            "macA": result.mac_a.hex(),
            "macB": result.mac_b.hex(),
        },
        "sessionKeys": {
            "controlFromSender": control_from_sender.hex(),
            "controlFromReceiver": control_from_receiver.hex(),
            "data": data.hex(),
        },
        "controlMessages": [
            {
                "json": message,
                "frame": control_frame(control_from_sender, counter, message.encode()).hex(),
            }
            for counter, message in enumerate(messages)
        ],
        "files": [
            file_vector(data, 0, 0),
            file_vector(data, 1, 5),
            file_vector(data, 2, CHUNK_BYTES * 2 + 5),
        ],
    }


if __name__ == "__main__":
    check_against_rfc()
    OUTPUT_PATH.write_text(
        json.dumps(make_vectors(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"Wrote {OUTPUT_PATH}")
