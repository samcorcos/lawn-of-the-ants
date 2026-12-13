"""Fetch only selected Antscan STL geometry from the public CC BY 4.0 catalog."""
from pathlib import Path
import hashlib, html, json, re, struct, subprocess, sys
from urllib.parse import quote
folder = Path(__file__).resolve().parent
dest = folder / 'downloads'
base = 'https://biomedisa.info/antscan/'
dest.mkdir(exist_ok=True)
records = json.loads((folder/'scans.json').read_text())

def get(url, path, limit=4000000):
    if not path.exists():
        part = path.with_suffix('.part')
        subprocess.run(['curl','--fail','--silent','--show-error','--location','--proto','=https',
                        '--max-filesize',str(limit),'--max-time','240',url,'-o',str(part)],check=True)
        part.replace(path)

def fetch(code):
    row, = [r for r in records if r['scan']==code and r['doi']]
    search = dest / (row['id']+'.search.html')
    get(base+'?search='+quote(row['name']),search)
    match = re.search(r'href="/antscan/specimen/(\d+)"><img src="/media/antscan/processed/[^"]*/'+re.escape(code)+r'\.png"',search.read_text())
    if not match: raise ValueError('Specimen absent in search '+code)
    number = match[1]
    url = base+'specimen/'+number
    page = dest / (number+'.html')
    get(url,page)
    text = page.read_text()
    info = {k:html.unescape(v) for k,v in re.findall('name="([^"]+)" value="([^"]+)"',text)}
    if (info.get('license'),info.get('specimen_code'),info.get('name'),info.get('caste')) != ('CC BY 4.0',row['id'],row['name'],row['caste']):
        raise ValueError('Specimen metadata mismatch '+code)
    paragraph, = [p for p in text.split('</p>') if '/'+code+'.stl' in p]
    entry, = re.findall(r"downloadFunction\((\d+),'processed','antscan'\)",paragraph)
    mesh = dest/(code+'.stl')
    get(base+'download/?id='+entry+'&object=processed',mesh,680000000)
    with mesh.open('rb') as f:
        count, = struct.unpack('<I',f.read(84)[80:])
        if mesh.stat().st_size != 84+50*count or count==0: raise ValueError('Invalid STL length')
        f.seek(0)
        sha = hashlib.file_digest(f,'sha256').hexdigest()
    record = dict(source=url, credit='Antscan · '+info.get('antscan_contributor','Consortium')+' · '+row['id'], license=info['license'],doi=row['doi'],triangles=count,sha256=sha)
    print(code,record,flush=True)
    (dest/(code+'.json')).write_text(json.dumps(record,indent=2,ensure_ascii=False)+'\n')

if __name__=='__main__':
    for code in sys.argv[1:]:
        fetch(code)
