"""Build one portable dashboard. Run from any directory, no network or dependencies."""
import json
from pathlib import Path
import re

folder = Path(__file__).resolve().parent
ledger = json.loads((folder / 'history.json').read_text())
seen = set()
for frame in ledger:
    sha = frame['sha']
    if not re.fullmatch('[a-f0-9]{40}', sha) or sha in seen:
        raise ValueError(f'Invalid or duplicate commit {sha}')
    seen.add(sha)
    if not isinstance(frame['time'], int) or not frame['title']:
        raise ValueError(f'Invalid metadata for {sha}')

html = (folder / 'index.html').read_text()
html = html.replace('/*STYLE*/', (folder / 'style.css').read_text() + '\n' + (folder / 'lanes.css').read_text())
html = html.replace('/*SCRIPT*/', (folder / 'tracker.js').read_text() + '\n;' + (folder / 'lanes.js').read_text())
html = html.replace('DATA_HERE', json.dumps(ledger).replace('<', r'\u003c'))
out = folder / 'target'
out.mkdir(exist_ok=True)
(out / 'index.html').write_text(html)
print(out / 'index.html')
