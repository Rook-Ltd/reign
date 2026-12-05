"""The engine tests share the dry-run tests' fixtures: a temp ``REIGN_HOME`` and the standard-root pin."""

from tests.reign_cli.test_gateway_migrate_backends_apply import (  # the fixtures, imported for pytest
    _standard_root,
    home,
)
