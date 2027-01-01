"""Do not accept adb error text or stale/malformed PNG as native evidence."""
import json,struct,zlib,sys,pathlib,hashlib

def image_metadata(path):
    data=path.read_bytes()
    if data[:8]!=b'\x89PNG\r\n\x1a\n': raise ValueError(f'{path.name}: not PNG')
    off=8;size=None;idat=False;end=False
    while off<len(data):
        if off+12>len(data):raise ValueError('truncated PNG')
        n=struct.unpack_from('>I',data,off)[0];typ=data[off+4:off+8];stop=off+12+n
        if stop>len(data):raise ValueError('truncated PNG chunk')
        body=data[off+8:off+8+n];crc=struct.unpack_from('>I',data,off+8+n)[0]
        if zlib.crc32(typ+body)&0xffffffff!=crc:raise ValueError('PNG CRC')
        if typ==b'IHDR':
            if size or off!=8 or n!=13:raise ValueError('invalid IHDR')
            size=struct.unpack_from('>II',body)
        if typ==b'IDAT':idat=True
        if typ==b'IEND':
            if n or stop!=len(data):raise ValueError('invalid IEND')
            end=True;break
        off=stop
    if not size or not idat or not end:raise ValueError('incomplete PNG')
    return size

def validate(folder,nonce=None):
    q=json.loads((folder/'receipt.json').read_text())
    if q.get('theme')!='p5-moments-premeasure-320' or type(q.get('strictGatePassed')) is not bool:raise ValueError('wrong receipt')
    shots=[s for s in q.get('samples',[]) if s.get('hasBitmap') is True]
    if not shots:raise ValueError('no screenshot samples')
    for f,s in [('first.png',shots[0]),('last.png',shots[-1])]:
        actual=image_metadata(folder/f)
        if actual!=(s['width'],s['height']):raise ValueError(f'{f}: dimension mismatch')
        if actual!=(768,1280):raise ValueError(f'{f}: not expected Android framebuffer')
    if nonce is not None:
        digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
        if q.get('nonce')!=nonce or 'receiptSha='+digest(folder/'receipt.json')+' nonce='+nonce not in (folder/'receipt.logcat').read_text():raise ValueError('receipt identity/digest mismatch')
        for f in ('first.png','last.png'):
            if digest(folder/f)!=q['fileSha256'][f]:raise ValueError('frame digest mismatch '+f)
        prior=0;streak=0;confirmed=False
        for s in q['samples']:
            a,b,e=s['captureStartMs'],s['captureEndMs'],s['elapsedMs']
            if not prior<=a<=b<=e<=q['gateElapsedMs']:raise ValueError('nonmonotonic timings')
            prior=e
            streak=streak+1 if s['hasBitmap'] and s['matched']>=20 else 0
            if streak>=2:confirmed=True
        if confirmed!=q['strictGatePassed']:raise ValueError('gate receipt inconsistent')
    return {'evidenceTransfer':'VALID','strictGatePassed':q['strictGatePassed'],'samples':len(q['samples'])}

if __name__=='__main__':
    try:print(json.dumps(validate(pathlib.Path(sys.argv[1]),sys.argv[2] if len(sys.argv)>2 else None)))
    except Exception as e:print('EVIDENCE_INVALID: '+str(e),file=sys.stderr);sys.exit(2)
