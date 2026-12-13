"""Package the standalone desktop test using local, pinned renderer sources."""
import argparse
import base64
import hashlib
import json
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


def food_script(plums, larva):
    # Inert PNGs only. Keep the original renderer for unrequested types.
    def png(rev, name, digest):
        data = source(rev, f'assets/food/{name}.png')
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f'Unexpected food image: {name}')
        return encode(data)

    tiles = [None, None, None]
    if plums:
        rev = '34fa058a80be587eaabdb6a23745cd6117630d86'
        tiles[0] = png(rev, 'plum/plum-crescent-skin',
                       '4b246daf4b2de6b440dc36261971831822c85de4ed546f508e44857f2903d70f')
        tiles[1] = png(rev, 'plum/plum-bruised-wedge',
                       'a70d2360ef42bd4ae2e3c0bbe48885f27df5ed8c03e78317dfa4a0f4fc01860f')
    if larva:
        tiles[2] = png('e6c8ee242f27212ee83d5aea7ad5ba59d7cdda28', 'larva/larva-curled',
                       '78f16892d4e54c77ee3adca51c4803075303edaeff9ca202d8f63984755e328a')
    return (ROOT / 'food-tiles.js').read_text().replace('FOOD_IMAGES', json.dumps(tiles))


def build(plums, larva):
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
    if plums or larva:
        scripts.append(food_script(plums, larva))
    scripts.extend((ROOT / name).read_text() for name in ['actors.js', 'shelter.js', 'radar.js', 'field-audio.js', 'field.js', 'reports.js', 'march.js', 'play.js', 'frontier-resume.js', 'field-files.js'])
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
    parser = argparse.ArgumentParser()
    parser.add_argument('--plums', action='store_true', help='Use the two PNGs from #90')
    parser.add_argument('--larva', action='store_true', help='Use the curled larva from #94')
    args = parser.parse_args()
    build(args.plums, args.larva)
