from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import pandas as pd
from fastapi import HTTPException

from app.services import private_store as store
from app.services.utils import file_sha256


class PrivateStorageTests(unittest.TestCase):
    def setUp(self):
        obj = {}
        self.objects = obj
        sdk = patch.object(store, "sync")
        self.sdk = sdk.start()
        self.addCleanup(sdk.stop)

        def write(path, data, **options):
            self.assertEqual(options["access"], "private")
            obj[path] = data

        def read(path, **options):
            self.assertEqual(options["access"], "private")
            return SimpleNamespace(body=obj[path])

        self.sdk.put_blob.side_effect = write
        self.sdk.get_blob.side_effect = read

    def test_round_trip_and_expiry(self):
        frame = pd.DataFrame({"value": [1, 2], "month": pd.to_datetime(["2026-01-01", "2026-02-01"])})
        key = "b" * 32
        saved = store.save(key, frame, {"filename": "sales.csv"})
        other, meta = store.fetch(key)
        pd.testing.assert_frame_equal(frame, other)
        self.assertEqual(meta, saved)
        with patch.object(store.time, "time", return_value=meta["uploaded_at"] + store.TTL):
            self.assertIsNone(store.fetch(key, renew=True))

    def test_parts(self):
        data = b"x" * store.PART_SIZE + b"abc"
        digest = file_sha256(data)
        key = "e" * 32
        self.assertIsNone(store.receive_part(key, 0, 2, digest, data[:-3]))
        with self.assertRaises(HTTPException):
            store.receive_part(key, 1, 2, digest, b"xyz")
        self.assertEqual(store.receive_part(key, 1, 2, digest, b"abc"), data)
        self.sdk.delete_blob.assert_called_once()

    def test_cleanup(self):
        now = datetime.now(timezone.utc)
        self.sdk.query_blobs.return_value = [
            SimpleNamespace(pathname=store.PREFIX + name, url=name, uploaded_at=now - timedelta(hours=h), etag="old")
            for name, h in [("datasets/keep", 2), ("datasets/stale", 25), ("parts/stale", 2)]
        ]
        self.assertEqual(store.cleanup(), 2)
        self.sdk.delete_blob.assert_any_call("datasets/stale", if_match="old")
        self.sdk.delete_blob.assert_any_call("parts/stale", if_match="old")
