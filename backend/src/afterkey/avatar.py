"""Private, fixed-size profile images. Only decoded pixels cross the upload API."""
import base64
import os
import struct
import uuid
import zlib

import boto3
from botocore.exceptions import ClientError

from .http import ApiError

SIZE = 160


def _encode_png(encoded):
    stride = SIZE * 4
    if not isinstance(encoded, str) or len(encoded) != ((stride * SIZE + 2) // 3) * 4:
        raise ApiError(400, "頭像尺寸不符")
    try:
        pixels = base64.b64decode(encoded, validate=True)
    except ValueError as exc:
        raise ApiError(400, "無法讀取頭像") from exc
    if len(pixels) != stride * SIZE:
        raise ApiError(400, "頭像尺寸不符")

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    rows = b"".join(b"\0" + pixels[i:i+stride] for i in range(0, len(pixels), stride))
    header = struct.pack(">IIBBBBB", SIZE, SIZE, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


def avatar(uid, method, body):
    s3 = boto3.client("s3")
    target = dict(Bucket=os.environ["FILES_BUCKET"], Key=f"avatars/{uuid.UUID(uid)}.png")
    if method == "GET":
        try:
            image = s3.get_object(**target)["Body"].read()
        except ClientError as exc:
            if exc.response["Error"]["Code"] != "NoSuchKey":
                raise
            return {"image": None}
    elif body == {"remove": True}:
        s3.delete_object(**target)
        return {"image": None}
    else:
        if not isinstance(body, dict) or set(body) != {"pixels"}:
            raise ApiError(400, "請選擇頭像")
        image = _encode_png(body["pixels"])
        s3.put_object(**target, Body=image, ContentType="image/png", CacheControl="private, no-store")
    return {"image": "data:image/png;base64," + base64.b64encode(image).decode("ascii")}
