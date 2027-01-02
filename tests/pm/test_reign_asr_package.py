"""The vendor's pinned Hermes ASR bytes are staged under Reign's product name."""

import hashlib
import io
import os
from pathlib import Path
import shutil
import subprocess
import tarfile

import pytest

from pm import Lockfile, Store, get_package, paths
from pm.downloader import HashError
from pm.install import _prepare_artifacts
from tests.pm._range_server import RangeHandler, url
from tests.pm._range_server import (
    dl_server as dl_server,  # noqa: PLC0414 -- explicit pytest fixture import prevents F811 on the fixture argument
)


TARGETS = (
    "darwin-arm64", "darwin-x64", "linux-arm64", "linux-arm64-bionic",
    "linux-arm64-musl", "linux-x64", "linux-x64-musl", "win32-arm64", "win32-x64",
)


@pytest.mark.parametrize("target", TARGETS)
def test_vendor_asset_name_matches_pin_and_staged_executable(tmp_path, target):
    package = get_package("reign-asr")
    lock = Lockfile(paths.lockfile_path())
    version = lock.version(package.name)
    assert lock.artifacts(package.name, target)[0]["url"] == package.fetch_url(version, target)

    suffix = ".exe" if target.startswith("win32") else ""
    staged = tmp_path / "staged"
    staged.mkdir()
    source = staged / ("hermes-asr" + suffix)
    payload = b"fictional executable fixture"
    source.write_bytes(payload)
    source.chmod(0o755)
    (staged / "LICENSE").write_text("license fixture")
    package.stage(Store(tmp_path / "store"), staged, version, target)
    dest = package.binary(staged, target)
    assert dest == source
    assert dest.read_bytes() == payload
    assert dest.stat().st_mode & 0o100 or target.startswith("win32")
    assert source.exists()
    assert (staged / "LICENSE").read_text() == "license fixture"


@pytest.mark.parametrize("layout", ["missing", "unexpected-name", "directory"])
def test_unexpected_vendor_layout_fails_verification(tmp_path, layout):
    package = get_package("reign-asr")
    staged = tmp_path / "staged"
    staged.mkdir()
    (staged / "NOTICE").write_text("fixture")
    if layout == "unexpected-name":
        (staged / "another-binary").write_bytes(b"fixture")
    elif layout == "directory":
        (staged / "hermes-asr").mkdir()
    assert package.verify(staged, "linux-x64")


def _tar_fixture():
    # ELF64 x86-64 header: never executed, including on x64 hosts.
    binary = bytearray(b"\x7fELF" + b"\0" * 60)
    binary[4:7] = b"\x02\x01\x01"
    binary[18:20] = (0x3E).to_bytes(2, "little")
    archive = io.BytesIO()
    with tarfile.open(fileobj=archive, mode="w:gz") as payload:
        member = tarfile.TarInfo("hermes-asr")
        member.mode = 0o755
        member.size = len(binary)
        payload.addfile(member, io.BytesIO(binary))
    return bytes(binary), archive.getvalue()


@pytest.mark.parametrize("bad_pin", [False, True])
def test_hash_checked_before_asr_staging(tmp_path, dl_server, monkeypatch, bad_pin):
    binary, archive = _tar_fixture()
    server_path = "/hermes-asr-fixture.tar.gz"
    RangeHandler.payloads = {server_path: archive}
    artifact = {"url": url(dl_server, server_path),
                "sha256": "0" * 64 if bad_pin else hashlib.sha256(archive).hexdigest()}
    package = get_package("reign-asr")
    store = Store(tmp_path / "store")
    with store.scratch() as scratch:
        if bad_pin:
            with pytest.raises(HashError):
                _prepare_artifacts(package, store, scratch, [artifact], "fixture", "linux-x64")
            assert not (scratch / "tree").exists()
        else:
            staged = _prepare_artifacts(package, store, scratch, [artifact], "fixture", "linux-x64")
            # Force cross-target structural verification; never run fixture bytes.
            monkeypatch.setattr("pm.packages.current_target", lambda: "darwin-arm64")
            assert package.verify(staged, "linux-x64") == ""
            assert package.binary(staged, "linux-x64").read_bytes() == binary


def test_unsupported_archive_format_rejected_before_alias(tmp_path):
    package = get_package("reign-asr")
    source = tmp_path / "unexpected.bin"
    source.write_bytes(b"not a recognized archive")
    staged = tmp_path / "staged"
    with pytest.raises(ValueError, match="unsupported archive"):
        package.unpack(source, staged, "linux-x64")
    assert not (staged / "reign-asr").exists()


def test_nix_asr_alias_uses_the_exact_vendor_executable(tmp_path):
    bash = shutil.which("bash")
    if not bash:
        pytest.skip("Nix install shell requires Bash")
    source = Path(__file__).resolve().parents[2] / "nix/pm-packages.nix"
    # Exercise the exact package-specific install script, including its failure
    # on an absent vendor executable; no Nix runtime or vendor code is executed.
    snippet = source.read_text(encoding="utf-8").split(
        "${lib.optionalString (name == \"reign-asr\") ''", 1
    )[1].split("''}", 1)[0]
    out = tmp_path / "out"
    (out / "bin").mkdir(parents=True)
    env = dict(os.environ, out=str(out))
    assert subprocess.run([bash, "-ec", snippet], env=env, capture_output=True, check=False).returncode != 0
    vendor = out / "hermes-asr"
    vendor.write_bytes(b"fictional executable bytes")
    vendor.chmod(0o755)
    subprocess.run([bash, "-ec", snippet], env=env, capture_output=True, check=True)
    alias = out / "bin/reign-asr"
    assert alias.is_symlink()
    assert alias.resolve() == vendor.resolve()
    assert alias.read_bytes() == vendor.read_bytes()
