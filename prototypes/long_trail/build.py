"""Build an offline field with assets from the project’s own pinned branches."""
from pathlib import Path
import base64, subprocess, sys
root = Path(__file__).resolve().parent
repo = Path(sys.argv[1]) if len(sys.argv)>1 else root
yard='e27bae841e6de94b6c57f4cf71a7279e3610253e'
grass='e20ac53667bc11803a4940d96a437466bf44c5f0'
def git(c,name):
    return subprocess.check_output(['git','-C',str(repo),'show',c+':'+name])
def b(data):
    return base64.b64encode(data).decode()
js='\n;\n'.join([git(yard,'prototypes/yard/'+p+'.js').decode() for p in ('terrain','objects')]+[git(grass,'crates/grass/tactical/swarm.js').decode()]+[(root/(p+'.js')).read_text() for p in ['land','resources','ants','audio','field','soil','queen','colony']])
html=(root/'index.html').read_text().replace('/*CODE*/',js).replace('DATA_WASM',b((root/'target/game.wasm').read_bytes())).replace('DATA_DIRT',b(git(yard,'prototypes/yard/habitat.png')))
(root/'target/The-Long-Trail.html').write_text(html)
