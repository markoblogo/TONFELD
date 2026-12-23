"""Relocate uv's generated Python build settings in the staging copy."""
import re


def relocate(settings):
    pattern = r'/Users/[^/\s]+/\.local/share/uv/python/cpython-[\w.-]+'
    if not re.search(pattern, settings):
        return settings
    template = re.sub(pattern, '@TF_PREFIX@', settings)
    return template + """
import sys as _sys
for _key, _value in build_time_vars.items():
    if isinstance(_value, str):
        build_time_vars[_key] = _value.replace('@TF_PREFIX@', _sys.base_prefix)
"""


def check(settings):
    if '/Users/' in settings:
        raise ValueError('Personal build path in Python metadata')
