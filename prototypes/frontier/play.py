"""Package the standalone desktop test using local, pinned renderer sources."""
import base64
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent
TARGET = ROOT / 'target'
TARGET.mkdir(exist_ok=True)
YARD = 'e27bae841e6de94b6c57f4cf71a7279e3610253e'
GRASS = 'e20ac53667bc11803a4940d96a437466bf44c5f0'
LAYOUT = '92a26ddda8de31936ba94e93ecce03efce3c8f70'


def source(commit, name):
    return subprocess.check_output(['git', 'show', f'{commit}:{name}'], cwd=ROOT)


def encode(blob):
    return base64.b64encode(blob).decode('ascii')


def build():
    for part in ['layout', 'roaming']:
        (TARGET / f'{part}.rs').write_bytes(source(LAYOUT, f'prototypes/yard/{part}.rs'))
    flags = ['rustc', '--edition=2024', '--target=wasm32-unknown-unknown', '-Dwarnings',
             '-O', '-C', 'strip=symbols']
    subprocess.run(flags + ['--cfg', 'skirmish', '--crate-type=rlib', '--crate-name=frontier',
                            'lib.rs', '-o', 'target/libfrontier_wasm.rlib'], cwd=ROOT, check=True)
    subprocess.run(flags + ['--crate-type=cdylib', 'play.rs', '--extern',
                            'frontier=target/libfrontier_wasm.rlib', '-o', 'target/play.wasm'],
                   cwd=ROOT, check=True)
    scripts = [source(YARD, f'prototypes/yard/{name}.js').decode()
               for name in ['terrain', 'objects', 'mist']]
    scripts.append(source(GRASS, 'crates/grass/tactical/swarm.js').decode())
    scripts.extend((ROOT / name).read_text() for name in ['actors.js', 'shelter.js', 'radar.js', 'field-audio.js', 'field.js', 'reports.js', 'march.js', 'play.js'])
    html = (ROOT / 'play.html').read_text()
    html = html.replace('/*STYLE*/', (ROOT / 'play.css').read_text())
    html = html.replace('WASM_BYTES', encode((TARGET / 'play.wasm').read_bytes()))
    html = html.replace('TERRAIN_BYTES', encode(source(YARD, 'prototypes/yard/habitat.png')))
    html = html.replace('/*SCRIPTS*/', '\n;\n'.join(scripts))
    (TARGET / 'frontier.html').write_text(html)
    (TARGET / 'supply-run.html').write_text(html.replace('<html lang="en">','<html lang="en" data-supply>'))
    (TARGET / 'second-wave.html').write_text(html.replace('<html lang="en">','<html lang="en" data-ridge>'))
    print(TARGET / 'frontier.html')


if __name__ == '__main__':
    build()
