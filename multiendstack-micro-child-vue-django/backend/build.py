"""Create a standalone Django-backed backend artifact directory."""
from pathlib import Path
from shutil import copy2, copytree, rmtree

root = Path(__file__).resolve().parent
compile(root.joinpath('server.py').read_text(), 'server.py', 'exec')
compile(root.joinpath('manage.py').read_text(), 'manage.py', 'exec')
output = root / 'dist'
output.mkdir(exist_ok=True)
for filename in ['server.py', 'manage.py', 'schema.sql']:
    copy2(root / filename, output / filename)
for name in ['config', 'apps']:
    dest = output / name
    if dest.exists():
        rmtree(dest)
    copytree(root / name, dest)