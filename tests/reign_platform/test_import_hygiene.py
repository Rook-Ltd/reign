from __future__ import annotations

import os
from pathlib import Path
import subprocess
import sys


def test_platform_modules_only_import_stdlib_and_reign_platform() -> None:
    root = Path(__file__).resolve().parents[2]
    code = """
import sys
before = set(sys.modules)
import reign_platform.host.facts
import reign_platform.host.gpu_adapters
import reign_platform.host.cuda_driver
import reign_platform.host.filesystems
import reign_platform.host.runtime
import reign_platform.host.products
import reign_platform.host.summary
import reign_platform.declaration
import reign_platform.resolver
import reign_platform.resolver.app
import reign_platform.resolver.availability
import reign_platform.resolver.known_dirs
new_top_levels = {name.partition('.')[0] for name in set(sys.modules) - before}
unexpected = sorted(
    name
    for name in new_top_levels
    if name not in sys.stdlib_module_names and not name.startswith('reign_platform')
)
assert not unexpected, unexpected
"""
    env = os.environ.copy()
    env["PYTHONPATH"] = "."

    subprocess.run(
        [sys.executable, "-c", code],
        cwd=root,
        env=env,
        check=True,
    )
