#!/usr/bin/env python3
"""Export an operator-supplied asset tree without following symlinks.

Use a quiesced or immutable filesystem snapshot. The output is private and must
be outside both this checkout and the source tree; it never overwrites files.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import sys

REPOSITORY = Path(__file__).resolve().parents[1]


def inside(child, parent):
    return child == parent or parent in child.parents


def tree(root):
    result = []
    def walk(folder):
        with os.scandir(folder) as entries:
            for entry in sorted(entries, key=lambda e: e.name):
                info = entry.stat(follow_symlinks=False)
                if stat.S_ISLNK(info.st_mode):
                    raise ValueError('Symlinks are not supported; investigate the source tree')
                if stat.S_ISDIR(info.st_mode):
                    walk(Path(entry.path))
                elif stat.S_ISREG(info.st_mode):
                    result.append((Path(entry.path).relative_to(root).as_posix(), info))
                else:
                    raise ValueError('Non-regular asset encountered; investigate the source tree')
    walk(root)
    return result


def signature(info):
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def export_assets(source, destination):
    source = Path(source).resolve(strict=True)
    destination = Path(destination).resolve()
    if not source.is_dir():
        raise ValueError('Source must be a directory')
    if inside(destination, REPOSITORY) or inside(destination, source) or inside(source, destination):
        raise ValueError('Destination must be outside the repository and source tree')
    if not destination.parent.is_dir():
        raise ValueError('Destination parent must already exist')
    destination.mkdir(mode=0o700)  # exclusive: never merge or overwrite
    entries = tree(source)
    files = {}
    for name, initial in entries:
        src = source / name
        dst = destination / 'files' / name
        dst.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd = os.open(src, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0))
        try:
            opened = os.fstat(fd)
            if not stat.S_ISREG(opened.st_mode) or signature(initial) != signature(opened):
                raise ValueError('Source changed during export; retry from an immutable snapshot')
            h = hashlib.sha256()
            with os.fdopen(fd, 'rb', closefd=False) as inp:
                outfd = os.open(dst, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
                with os.fdopen(outfd, 'wb') as out:
                    while chunk := inp.read(1024 * 1024):
                        h.update(chunk)
                        out.write(chunk)
            if signature(opened) != signature(os.fstat(fd)):
                raise ValueError('Source changed during export; retry from an immutable snapshot')
        finally:
            os.close(fd)
        files[name] = {'size': opened.st_size, 'sha256': h.hexdigest()}
    # Detect additions/removals and ordinary changes while copying.
    after = tree(source)
    if [(n, signature(s)) for n, s in entries] != [(n, signature(s)) for n, s in after]:
        raise ValueError('Source tree changed during export; discard incomplete export')
    manifest = {'format': 1, 'file_count': len(files), 'files': files}
    fd = os.open(destination / 'manifest.json', os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as out:
        json.dump(manifest, out, ensure_ascii=False, indent=2)
        out.write('\n')
    return manifest


def verify(destination):
    destination = Path(destination).resolve(strict=True)
    with open(destination / 'manifest.json', encoding='utf-8') as f:
        expected = json.load(f)
    if expected.get('format') != 1 or expected.get('file_count') != len(expected.get('files', {})):
        raise ValueError('Invalid manifest')
    root = destination / 'files'
    actual = {}
    if root.exists():
        for name, info in tree(root):
            h = hashlib.sha256()
            fd = os.open(root / name, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0))
            try:
                with os.fdopen(fd, 'rb', closefd=False) as f:
                    for chunk in iter(lambda: f.read(1024 * 1024), b''):
                        h.update(chunk)
                if signature(info) != signature(os.fstat(fd)):
                    raise ValueError('Export changed during verification')
            finally:
                os.close(fd)
            actual[name] = {'size': info.st_size, 'sha256': h.hexdigest()}
    if actual != expected['files']:
        raise ValueError('Export does not match manifest')
    return len(actual)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='action', required=True)
    p = sub.add_parser('export'); p.add_argument('source'); p.add_argument('destination')
    p = sub.add_parser('verify'); p.add_argument('destination')
    args = parser.parse_args()
    if args.action == 'export':
        count = export_assets(args.source, args.destination)['file_count']
        print(f'Exported {count} files. Keep the export and manifest private.')
    else:
        print(f'Verified {verify(args.destination)} files against manifest.')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f'Asset export failed: {exc}', file=sys.stderr)
        sys.exit(1)
