#!/usr/bin/env python3
"""Independent stdlib verifier for tonfeld-selections/1 canonical identities.
Does not grant file access, open local locators or approve media quality.
"""
import argparse
import hashlib
import json
import unicodedata
from pathlib import Path
SAFE = 9007199254740991

def require(ok, message):
    if not ok:
        raise ValueError(message)

def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON key")
        result[key] = value
    return result

def canonical(value):
    if isinstance(value, str):
        value.encode("utf-8", errors="strict")
    elif isinstance(value, bool) or value is None:
        pass
    elif isinstance(value, int):
        require(-SAFE <= value <= SAFE, "unsafe integer")
    elif isinstance(value, list):
        for item in value:
            canonical(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            require(key.isascii(), "contract object keys must be ASCII")
            canonical(item)
    else:
        raise ValueError("identity permits no floating point numbers")
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")

def identity(value):
    return "sha256:" + hashlib.sha256(canonical(value)).hexdigest()

def verify(packet):
    require(packet["schema"] == "tonfeld-selections/1", "schema")
    require(set(packet) <= {"schema", "sources", "selections", "packetId", "local"}, "unexpected packet member")
    sources, selections = packet["sources"], packet["selections"]
    require(0 < len(sources) <= 256 and 0 < len(selections) <= 256, "count")
    require([s["sourceId"] for s in sources] == sorted(set(s["sourceId"] for s in sources)), "source order or duplicate")
    require([s["selectionId"] for s in selections] == sorted(set(s["selectionId"] for s in selections)), "selection order or duplicate")
    by_id = {s["sourceId"]: s for s in sources}
    for source in sources:
        require(source["sourceId"] == "sha256:" + source["sha256"], "source hash identity")
        require(len(source["sha256"]) == 64 and all(c in "0123456789abcdef" for c in source["sha256"]), "source hash syntax")
        require(isinstance(source["bytes"], int) and not isinstance(source["bytes"], bool) and source["bytes"] > 0, "source bytes")
    for choice in selections:
        core = {k: v for k, v in choice.items() if k not in ("selectionId", "labels")}
        require(identity({"schema": packet["schema"], **core}) == choice["selectionId"], "selectionId")
        tags = choice["labels"]
        require(tags == sorted(set(tags)) and all(unicodedata.normalize("NFC", t) == t for t in tags), "label normalization/order")
        require(len(tags) <= 32 and all(t and len(t.encode("utf-16-le")) // 2 <= 80 and not any(ord(c) < 32 for c in t) for t in tags), "labels")
        source = by_id[choice["sourceId"]]
        if choice["kind"] == "image":
            require(source["kind"] == "image" and set(choice) == {"kind", "sourceId", "selectionId", "labels"} and "video" not in source, "image has time")
        else:
            require(choice["kind"] == "video-range" and source["kind"] == "video", "kind")
            time, frames = choice["time"], choice["frames"]
            require(time["unit"] == "source-pts" and time["bounds"] == "[in,out)" and time["out"] > time["in"], "PTS bounds")
            require(frames["outFrameExclusive"] > frames["inFrame"] >= 0, "frame bounds")
            require(choice["streamIndex"] == source["video"]["streamIndex"] and time["timeBase"] == source["video"]["timeBase"], "stream/timebase")
    body = {k: packet[k] for k in ("schema", "sources", "selections")}
    require(identity(body) == packet["packetId"], "packetId")
    if "local" in packet:
        local = packet["local"]
        require(local["schema"] == "tonfeld-selections-local/1", "local schema")
        require([b["selectionId"] for b in local["bindings"]] == [s["selectionId"] for s in selections], "local bindings order/coverage")
        for binding, choice in zip(local["bindings"], selections):
            require(binding["sourceId"] == choice["sourceId"], "local source")
    return {"result": "pass", "packetId": packet["packetId"], "sources": len(sources), "selections": len(selections), "local": "local" in packet}

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packet", type=Path)
    args = parser.parse_args()
    raw = args.packet.read_bytes()
    packet = json.loads(raw, object_pairs_hook=unique_object)
    result = verify(packet)
    require(raw == canonical(packet) + b"\n", "export bytes must be canonical UTF-8 plus one LF")
    result["fileSha256"] = hashlib.sha256(raw).hexdigest()
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
