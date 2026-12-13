"""Produce normalized, unrigged display meshes from checked Antscan binary STL."""
from pathlib import Path
import json, hashlib, struct, sys
import numpy as np
import fast_simplification as fs
folder = Path(__file__).resolve().parent
dest = folder/'downloads'
def convert(code):
    meta=json.loads((dest/(code+'.json')).read_text())
    path=dest/(code+'.stl')
    with path.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=meta['sha256']: raise ValueError('Source changed')
    m=np.memmap(path,mode='r',dtype=[('n','<f4',(3,)),('p','<f4',(3,3)),('x','<u2')],offset=84)
    p=np.ascontiguousarray(m['p'].reshape(-1,3))
    if len(m)!=meta['triangles'] or not np.isfinite(p).all(): raise ValueError('Bad geometry')
    pts,inv=np.unique(p.view('V12').ravel(),return_inverse=True)
    v=pts.view('<f4').reshape(-1,3)
    tri=inv.reshape(-1,3).astype(np.int32)
    print(code,len(v),len(tri),flush=True)
    v,t=fs.simplify(v,tri,target_count=min(92000,len(tri)),agg=7)
    v=v.astype(np.float64)
    # Align the principal morphological axes, preserving chirality.
    v-=v.mean(0)
    axes=np.linalg.eigh(v.T@v)[1][:,::-1].copy()
    if np.linalg.det(axes)<0: axes[:,2]*=-1
    v=v@axes
    v-=(v.max(0)+v.min(0))/2
    v*=2/np.ptp(v,axis=0).max()
    if not np.isfinite(v).all() or t.min()<0 or t.max()>=len(v): raise ValueError('Bad output')
    with (dest/(code+'.bin')).open('wb') as f:
        f.write(struct.pack('<II',len(v),len(t)))
        f.write(v.astype('<f4').tobytes())
        f.write(t.astype('<u4').tobytes())
    print('Preview',code,len(v),len(t),flush=True)
if __name__=='__main__':
    for code in sys.argv[1:]: convert(code)
