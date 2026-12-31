"""riverside, version 1, a third time: written from the page in Python,
sharing no code with riverside.mjs or riverside.rs. Runs cases.json and
the example package's record, and folds the package with the Python
reference.

    python3 conformance/generator/check.py
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "python"))
import openworldformat as owf  # noqa: E402

M64, M32 = (1 << 64) - 1, (1 << 32) - 1
MUL = 6364136223846793005
LINES = {
    "river": [(-5000, 5000), (100, 2000)],
    "bridge": [(-3000, 3000)],
    "houses": [(1, 64), (-5000, 5000), (500, 3000)],
}


def draws(seed, name):
    h = 2166136261
    for byte in name.encode("ascii"):
        h = ((h ^ byte) * 16777619) & M32
    inc = 2 * h + 1
    state = ((inc + seed) * MUL + inc) & M64

    def draw(low, high):
        nonlocal state
        old, state = state, (state * MUL + inc) & M64
        x, rot = (((old >> 18) ^ old) >> 27) & M32, old >> 59
        out = ((x >> rot) | (x << (32 - rot))) & M32
        return low + (out * (high - low + 1) >> 32)
    return draw


def plan_of(program):
    if not isinstance(program, str):
        raise ValueError("no program")
    plan = {}
    for line in filter(None, program.split("\n")):
        word, *numbers = line.split(" ")
        ranges = LINES.get(word)
        if ranges is None or word in plan or len(numbers) != len(ranges):
            raise ValueError(line)
        if not all(re.fullmatch("0|-?[1-9][0-9]*", n) for n in numbers):
            raise ValueError(line)
        values = [int(n) for n in numbers]
        if not all(low <= v <= high for v, (low, high) in zip(values, ranges)):
            raise ValueError(line)
        plan[word] = values
    if "bridge" in plan and "river" not in plan:
        raise ValueError("a bridge needs a river")
    return plan


def riverside(seed, params, program):
    wind = params.get("wind", 3)
    if set(params) - {"wind"} or not isinstance(wind, int) or not 0 <= wind <= 10:
        raise ValueError("params")
    plan, made = plan_of(program), []

    def add(name, parent=None, at=None, box=None, color=None, audio=None, **material):
        thing = {"id": len(made) + 1, "name": name}
        if parent is not None:
            thing["parent"] = parent
        if at is not None:
            thing["transform"] = {"position": at}
        if box is not None:
            thing["shape"] = {"Cuboid": dict(zip("xyz", box))}
            thing["material"] = {"color": color, **material}
        if audio is not None:
            thing["audio"] = audio
        made.append(thing)
        return thing["id"]

    add("air", audio={"kind": "ambient", "volume": 0.4,
                      "source": {"Wind": {"speed": wind / 10, "gustiness": 0.5}}})
    if "river" in plan:
        z, width = plan["river"]
        river = add("river", at=[0, 0.05, z / 100], box=[60, 0.1, width / 100],
                    color=[0.2, 0.42, 0.5, 1], roughness=0.2)
        add("river/water", river, audio={
            "kind": "sfx", "volume": 0.7, "radius": (width + 1000) / 100,
            "source": {"Stream": {"flow_rate": 0.6}}})
        if "bridge" in plan:
            add("bridge", at=[plan["bridge"][0] / 100, 0.4, z / 100],
                box=[3, 0.3, (width + 200) / 100], color=[0.5, 0.42, 0.33, 1])
    if "houses" in plan:
        count, z, step = plan["houses"]
        houses = []
        for i in range(1, count + 1):
            draw = draws(seed, f"house-{i}")
            height, u, w = draw(250, 450), draw(-50, 50), draw(-50, 50)
            houses.append((f"house-{i}", height, (i - 1) * step - (count - 1) * step // 2 + u, z + w))
        if "bridge" in plan:
            nearest = min(range(count), key=lambda k: (abs(houses[k][2] - plan["bridge"][0]), k))
            houses[nearest] = ("inn", *houses[nearest][1:])
        for name, height, x, z_at in houses:
            house = add(name, at=[x / 100, height / 200, z_at / 100],
                        box=[4, height / 100, 4], color=[0.8, 0.76, 0.68, 1])
            add(f"{name}/door", house, at=[0, (200 - height) / 200, 2.05],
                box=[0.9, 2, 0.1], color=[0.35, 0.22, 0.14, 1])
            if name == "inn":
                add("inn/hearth", house, audio={
                    "kind": "sfx", "volume": 0.5, "radius": 8,
                    "source": {"Fire": {"intensity": 0.5, "crackle": 0.6}}})
    return {"version": 3, "meta": {"name": "riverside"}, "entities": made}


def digest(world):
    return hashlib.sha256(owf.manifest_text(world).encode("utf-8")).hexdigest()


cases = json.loads((ROOT / "conformance/generator/cases.json").read_text("utf-8"))
for case in cases["runs"]:
    got = digest(riverside(case["seed"], case.get("params", {}), case["program"]))
    assert got == case["made_sha256"], case["name"]
for case in cases["refused"]:
    try:
        riverside(case["seed"], case.get("params", {}), case.get("program"))
    except ValueError:
        continue
    raise AssertionError(f"ran, and must not: {case['name']}")

package = ROOT / "examples/riverside-hamlet"
base = owf.parse_manifest((package / "snapshots/base.json").read_text("utf-8"), strict=True)
entries = [owf.parse_log_line(line, strict=True)
           for line in (package / "ops.jsonl").read_text("utf-8").splitlines()]
head = owf.to_manifest(owf.fold_log(base, entries))
assert owf.manifest_text(head) == (package / "manifest.json").read_text("utf-8")
[record] = [e["ext-generator"] for e in head["entities"] if "ext-generator" in e]
assert digest(riverside(record["seed"], record["params"], record["program"])) == record["made_sha256"]
print(f"python: {len(cases['runs'])} runs, {len(cases['refused'])} refusals; "
      "the example folds to its head, and its run matches")
