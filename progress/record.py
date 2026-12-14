"""Add one reviewed observation to the dashboard from a local commit."""
import argparse
import json
from pathlib import Path
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('revision')
parser.add_argument('title')
parser.add_argument('--pr', type=int, help='Prototype PR number, omit for master')
parser.add_argument('--add', nargs='+', default=[])
parser.add_argument('--remove', nargs='+', default=[])
parser.add_argument('--games', type=int, default=0)
parser.add_argument('--missions', type=int, default=0)
parser.add_argument('--art', help='Updated assessment of art direction')
parser.add_argument('--graphics', help='Updated live assessment with measurements and limitations')
args = parser.parse_args()
root = Path(__file__).resolve().parent


def git(*args):
    return subprocess.check_output(['git', *args], cwd=root, text=True).strip()


sha = git('rev-parse', '--verify', '--end-of-options', args.revision + '^{commit}')
if args.pr is None and not git('branch', '-r', '--contains', sha, '--list', 'origin/master'):
    parser.error('Expected a master commit. Fetch origin or specify --pr for draft evidence.')
if args.pr is not None and args.pr <= 0:
    parser.error('Use a positive PR number')
file = root / 'history.json'
history = json.loads(file.read_text())
if any(entry['sha'] == sha for entry in history):
    parser.error('Already recorded. Use a new revision for corrections.')
entry = dict(sha=sha, time=int(git('show', '-s', '--format=%ct', sha)),
             title=args.title, pr=args.pr or 0,
             files=len(git('diff-tree', '-m', '--first-parent', '--root', '--no-commit-id',
                           '--name-only', '-r', sha).splitlines()))
for key in ['add', 'remove', 'games', 'missions', 'art', 'graphics']:
    if getattr(args, key):
        entry[key] = getattr(args, key)
history.append(entry)
history.sort(key=lambda frame: frame['time'])
file.write_text(json.dumps(history, indent=2, ensure_ascii=False) + '\n')
