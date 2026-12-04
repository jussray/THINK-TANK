#!/usr/bin/env python3
"""Validate a runtime-kernel receipt. Exit 0 = consistent, 1 = violations."""
import json
import sys

STATUSES = {"UNKNOWN", "CANDIDATE", "PROVEN"}
ROLES = ["REQUESTED", "AUTHORIZED", "EXECUTED", "OBSERVED", "VERIFIED", "DECIDED"]
STATES = {"VERIFIED", "FAILED", "UNKNOWN", "RECONCILING", "BLOCKED"}
PHASES = ["DECLARE", "PERMIT", "ATTEMPT", "RECORD", "PROVE", "DECIDE"]


SOURCE_RECOVERY = {"repository": "jussray/Sekret-Bip-Parents", "id": 1246557167, "commit": "528bfbf5dbc6f3f7b5fa1c5aac89d06665cac859", "path": "fixed bug", "blob": "f6ca2f430cba395e076ce2ae2a811a9acf923f6e"}
TARGET_RECOVERY = {"repository": "jussray/Sekret-Bip", "id": 1251880174, "path": "screens/GrowthScreen.tsx"}


def check_source_recovery(r):
    """Validate FCR source-recovery receipt structure, never attest runtime or authority."""
    if not isinstance(r, dict):
        return ["invalid source recovery receipt"]
    if set(r) != {"status", "source", "target", "runtimeVerified", "mutationAuthorized"}:
        return ["unexpected source recovery fields"]
    errs = []
    if r["status"] != "OBSERVED_SOURCE":
        errs.append("source recovery status must be OBSERVED_SOURCE")
    if r["runtimeVerified"] is not False or r["mutationAuthorized"] is not False:
        errs.append("source recovery cannot verify runtime or authorize mutation")
    if r["source"] != SOURCE_RECOVERY:
        errs.append("historical repository or blob identity mismatch")
    target = r["target"]
    if not isinstance(target, dict) or set(target) != set(TARGET_RECOVERY) | {"commit", "blob"}:
        errs.append("invalid target source fields")
    else:
        if any(target[k] != v for k, v in TARGET_RECOVERY.items()):
            errs.append("target repository identity mismatch")
        for key in ("commit", "blob"):
            value = target[key]
            if not isinstance(value, str) or len(value) != 40 or any(c not in "0123456789abcdef" for c in value):
                errs.append("invalid target " + key)
    return errs


def check(r):
    if not isinstance(r, dict):
        return ["invalid runtime receipt"]
    if any(key in r for key in ("source", "target", "runtimeVerified", "mutationAuthorized")):
        return check_source_recovery(r)
    errs = []
    slots = r.get("slots", {})
    for name, s in slots.items():
        st = s.get("status", "UNKNOWN")
        if st not in STATUSES:
            errs.append(f"{name}: bad status {st}")
        if st == "PROVEN" and not s.get("evidence"):
            errs.append(f"{name}: PROVEN without evidence")
    why = slots.get("WHY", {})
    if why.get("status") == "PROVEN" and not why.get("causal"):
        errs.append("WHY: PROVEN on correlation/intent only (causal=false)")

    who = r.get("who", {})
    for role in ROLES:
        w = who.get(role, {"status": "UNKNOWN"})
        st = w.get("status", "UNKNOWN")
        if st not in STATUSES:
            errs.append(f"WHO.{role}: bad status {st}")
        if st == "PROVEN":
            if not w.get("actor"):
                errs.append(f"WHO.{role}: PROVEN without actor")
            for k in ("identity", "action", "authority"):
                if not w.get(k):
                    errs.append(f"WHO.{role}: PROVEN missing {k} binding")

    phase = r.get("phase", "DECLARE")
    if phase not in PHASES:
        errs.append(f"bad phase {phase}")
    elif PHASES.index(phase) >= PHASES.index("ATTEMPT"):
        pa = r.get("prospective_authority", {})
        if pa.get("status") != "PROVEN" or not pa.get("evidence"):
            errs.append("acted (phase>=ATTEMPT) without PROVEN prospective authority -> BLOCKED")

    state = r.get("state", "UNKNOWN")
    if state not in STATES:
        errs.append(f"bad state {state}")
    if state == "VERIFIED":
        for m in r.get("must", []):
            if slots.get(m, {}).get("status") != "PROVEN":
                errs.append(f"VERIFIED but Must slot {m} not PROVEN")
        ex = who.get("EXECUTED", {})
        ve = who.get("VERIFIED", {})
        if ve.get("status") != "PROVEN":
            errs.append("VERIFIED but WHO.VERIFIED not PROVEN")
        elif ex.get("actor") and ex.get("actor") == ve.get("actor"):
            errs.append("self-certification: executor == sole verifier")
    return errs


def main():
    recovery = len(sys.argv) == 3 and sys.argv[1] == "--source-recovery"
    if len(sys.argv) != 2 and not recovery:
        print("usage: check_receipt.py [--source-recovery] receipt.json")
        sys.exit(2)
    with open(sys.argv[-1]) as f:
        data = json.load(f)
    errs = check_source_recovery(data) if recovery else check(data)
    if errs:
        print("VIOLATIONS:")
        for e in errs:
            print(" -", e)
        sys.exit(1)
    print("OK: source receipt shape consistent; runtime and authority not verified" if recovery else "OK: receipt consistent with kernel invariants")


if __name__ == "__main__":
    main()
