import unittest
from check_receipt import check_source_recovery, SOURCE_RECOVERY, TARGET_RECOVERY


def receipt():
    return {"status": "OBSERVED_SOURCE", "source": dict(SOURCE_RECOVERY), "target": {**TARGET_RECOVERY, "commit": "a" * 40, "blob": "b" * 40}, "runtimeVerified": False, "mutationAuthorized": False}


class SourceRecoveryTests(unittest.TestCase):
    def test_valid_metadata_only(self):
        self.assertEqual(check_source_recovery(receipt()), [])

    def test_never_promotes_source_to_runtime_or_authority(self):
        for key in ("runtimeVerified", "mutationAuthorized"):
            r = receipt()
            r[key] = True
            self.assertTrue(check_source_recovery(r))

    def test_rejects_wrong_identity_or_unpinned_revision(self):
        for key, value in (("id", 1246557167), ("commit", "main"), ("blob", None)):
            r = receipt()
            r["target"][key] = value
            self.assertTrue(check_source_recovery(r))

    def test_rejects_unexpected_payload(self):
        r = receipt()
        r["source"]["content"] = "not receipt metadata"
        self.assertTrue(check_source_recovery(r))
        self.assertTrue(check_source_recovery(None))

    def test_default_checker_cannot_bypass_recovery_flags(self):
        from check_receipt import check
        r = receipt()
        self.assertEqual(check(r), [])
        r['mutationAuthorized'] = True
        self.assertTrue(check(r))
        self.assertTrue(check({'source': {}, 'runtimeVerified': True}))
        self.assertTrue(check(None))
