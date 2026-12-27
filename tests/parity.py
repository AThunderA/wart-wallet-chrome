import sys,os,tempfile,subprocess
from pathlib import Path
sys.path.insert(0,str(Path('../mac50').resolve()))
import wallet as w
with tempfile.TemporaryDirectory() as folder:
 for i in range(4):
  k=os.urandom(32);p='Temporary only 🔒 '+os.urandom(8).hex()
  a=w.address(k);dest=w.address(os.urandom(32));pin=os.urandom(32).hex()
  nonce=4294967295-i
  w.secrets.randbits=lambda n:nonce
  tx,h=w.payment(k,dest,89000000,1000448,dict(pinHash=pin,pinHeight=5450368))
  path=Path(folder)/'test.wartbackup'
  path.write_bytes(b'WRT3'+bytes.fromhex(a)+w.seal(k,p))
  args=[str(path),p,a,dest,pin,str(nonce),h,tx['signature65']]
  subprocess.run(['node','--experimental-strip-types','tests/vector.mjs',*args],check=True)
  subprocess.run(['java','-cp',sys.argv[1],'community.wart.beta.Parity',*args],check=True)
  subprocess.run(['node','--experimental-strip-types','tests/vector.mjs',*args],check=True)
  assert w.unlock(path.read_bytes()[28:],p,a)==k
print('4 cross-platform backup, address, SHA-256 and signature vectors passed')
