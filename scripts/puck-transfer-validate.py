"""Verify a deterministic transport fixture, not evidence of rendering."""
import hashlib, json, pathlib, sys
from importlib.machinery import SourceFileLoader
meta = SourceFileLoader("paint_validate", str(pathlib.Path(__file__).with_name("puck-paint-validate.py"))).load_module()
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def validate(out, nonce):
    p=out/'receipt.json'
    q=json.loads(p.read_bytes())
    assert q['fixture']=='transfer-only-not-screen' and q['nonce']==nonce
    assert (q['width'],q['height'])==(768,1280)
    assert 'receiptSha='+sha(p)+' nonce='+nonce in (out/'receipt.logcat').read_text(), 'receipt digest mismatch'
    assert q['firstSha'] != q['lastSha'], 'identical fixtures'
    for n in ('first','last'):
        f=out/(n+'.png')
        assert meta.image_metadata(f)==(768,1280)
        assert sha(f)==q[n+'Sha'], n+' digest mismatch'
    return {'evidenceTransfer':'VALID', 'kind':q['fixture'], 'receiptSha':sha(p), 'firstSha':q['firstSha'], 'lastSha':q['lastSha']}
if __name__=='__main__':
    try: print(json.dumps(validate(pathlib.Path(sys.argv[1]),sys.argv[2])))
    except Exception as e: print('TRANSFER_INVALID: '+repr(e),file=sys.stderr);sys.exit(2)
