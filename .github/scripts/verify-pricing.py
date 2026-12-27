"""Run the Draft PR's Bun test against the base and head of Checkout Pricing."""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.etree import ElementTree

PRICING = Path("src/services/pricing.ts")
BUG = "Calculated checkout total cannot be negative"


def report(message):
    print(message, flush=True)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
            summary.write(message + "\n\n")


def fail(message):
    report(f"**Verification failed** - {message}")
    sys.exit(1)


def find_test(base, patch):
    added = [
        path for path in (patch / "tests").glob("regression-*.test.ts")
        if not (base / "tests" / path.name).exists()
    ]
    if len(added) != 1 or not re.fullmatch(r"regression-[a-z0-9-]+\.test\.ts", added[0].name):
        fail("Expected one new tests/regression-<incident>.test.ts file.")
    test = added[0]
    if test.is_symlink() or not test.is_file() or test.stat().st_size > 20 * 1024:
        fail("Expected a regular regression test up to 20 KiB.")
    return test


def run_test(folder, test_path, baseline):
    result = subprocess.run(
        ["bun", "--no-env-file", "test", f"./{test_path.as_posix()}",
         "--reporter=junit", "--reporter-outfile=result.xml"],
        cwd=folder, timeout=45, check=False,
    )
    root = ElementTree.parse(folder / "result.xml").getroot()
    cases = root.findall(".//testcase")
    if not cases or root.findall(".//error") or root.findall(".//skipped"):
        fail("Test execution error: missing, skipped or incomplete tests.")

    failures = root.findall(".//failure")
    if baseline:
        if result.returncode == 0:
            fail("Bug not reproduced: the regression test already passes on the base.")
        if result.returncode != 1 or not failures or any(
            failure.get("type") != "RangeError" or failure.get("message") != BUG
            or PRICING.as_posix() not in (failure.text or "").replace("\\", "/")
            for failure in failures
        ):
            fail("Baseline failed for a different reason than the pricing bug.")
        report(f"**Bug reproduced** — {len(failures)} of {len(cases)} tests hit the pricing RangeError.")
    elif result.returncode or failures or int(root.get("assertions", "0")) == 0:
        fail("Patch failed or executed no assertions.")
    return sorted(case.get("name", "") for case in cases)


def main(base, patch):
    test = find_test(base, patch)
    report(f"### Checkout Pricing · tests/{test.name}")
    # Only the pricing implementation changes between these two isolated runs.
    with tempfile.TemporaryDirectory() as temp:
        results = []
        for label, source in [("base", base), ("patch", patch)]:
            folder = Path(temp) / label
            (folder / PRICING.parent).mkdir(parents=True)
            (folder / "tests").mkdir()
            (folder / PRICING).write_bytes((source / PRICING).read_bytes())
            (folder / "tests" / test.name).write_bytes(test.read_bytes())
            results.append(run_test(folder, Path("tests") / test.name, label == "base"))
        if results[0] != results[1]:
            fail("The two versions did not execute the same test cases.")
        report(f"**Patch passed** — {len(results[1])} regression cases passed.")

    suite = subprocess.run(
        ["bun", "--no-env-file", "test"], cwd=patch, timeout=90, check=False,
        env={**os.environ, "TRIASE_EXPECT_PRICING_RECOVERY": "1"},
    )
    if suite.returncode:
        fail("Sandbox suite failed. See the Bun output for details.")
    report("**Sandbox suite passed**")


if __name__ == "__main__":
    try:
        main(Path(sys.argv[1]), Path(sys.argv[2]))
    except (OSError, ElementTree.ParseError, subprocess.SubprocessError) as error:
        fail(f"Test execution error: {error}")
