"""Create a standalone backend artifact directory without third-party dependencies."""
from pathlib import Path
from shutil import copy2, copytree

root = Path(__file__).resolve().parent
compile(root.joinpath('server.py').read_text(), 'server.py', 'exec')
output = root / 'dist'
output.mkdir(exist_ok=True)
for filename in ['server.py', 'schema.sql']:
    copy2(root / filename, output / filename)
app_src = root / 'app'
app_dst = output / 'app'
if app_dst.exists():
    import shutil
    shutil.rmtree(app_dst)
copytree(app_src, app_dst)
