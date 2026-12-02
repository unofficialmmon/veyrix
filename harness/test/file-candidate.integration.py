"""Exercise the packaged data-only candidate inspector. No host, network or task writes."""
import hashlib,json,os,subprocess,sys,tempfile,unittest
from pathlib import Path

SCRIPT=Path(sys.argv.pop(1)).resolve(strict=True)/'tools/file-candidate.py'
BASE=b'alpha\n';CANDIDATE='베타\n'.encode();FILE='src/a.mjs'
def sha(data): return 'sha256:'+hashlib.sha256(data).hexdigest()
CONTRACT=sha(b'contract')

class Transfer(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        for name,data in [('base',BASE),('candidate',CANDIDATE)]:
            p=self.root/name;p.write_bytes(data);p.chmod(0o600)
        self.args=['--contract',CONTRACT,'--file',FILE]
        p=self.invoke('capture',*self.args,'--base',sha(BASE));self.assertEqual(p.returncode,0,p.stderr)
        self.pin=sha(p.stdout);self.assertEqual(p.stderr.decode().strip(),self.pin)
        self.receipt=self.root/'receipt';self.receipt.write_bytes(p.stdout);self.receipt.chmod(0o600)
    def tearDown(self):self.temp.cleanup()
    def invoke(self,action,*args):
        if action=='capture':
            with (self.root/'candidate').open('rb') as fd:return subprocess.run([sys.executable,'-I','-B',SCRIPT,action,*args],stdin=fd,capture_output=True,timeout=5)
        cmd=['/bin/sh','-c','exec 3<"$1" 4<"$2"; shift 2; exec "$@"','sh',self.root/'base',self.root/'candidate',sys.executable,'-I','-B',SCRIPT,action,*args]
        with self.receipt.open('rb') as fd:return subprocess.run(cmd,stdin=fd,capture_output=True,timeout=5)
    def inspect(self,args=None,pin=None):return self.invoke('inspect',*(args or self.args),'--expect',pin or self.pin)
    def rejected(self,p,err): self.assertEqual((p.returncode,p.stdout,json.loads(p.stderr)),(2,b'',{'error':err}))
    def test_reports_digests_not_source_or_authority(self):
        before={p:p.read_bytes() for p in self.root.iterdir()};p=self.inspect();self.assertEqual(p.returncode,0,p.stderr);m=json.loads(p.stdout);self.assertEqual(m['candidate']['candidateDigest'],sha(CANDIDATE));self.assertEqual(m['executionAuthority'],'NONE');self.assertEqual(m['gates'],'NOT_RUN');self.assertNotIn(CANDIDATE,p.stdout);self.assertEqual(before,{p:p.read_bytes() for p in self.root.iterdir()})
    def test_conflict_already_applied_or_substituted(self):
        for changed in [b'unrelated',CANDIDATE]:
            (self.root/'base').write_bytes(changed);self.rejected(self.inspect(),'BASE_CHANGED_OR_ALREADY_APPLIED')
        (self.root/'base').write_bytes(BASE);(self.root/'candidate').write_bytes(b'different');self.rejected(self.inspect(),'CANDIDATE_CHANGED')
    def test_identity_scope_and_receipt_pin(self):
        self.rejected(self.inspect(['--contract',sha(b'other'),'--file',FILE]),'CANDIDATE_BINDING_MISMATCH');self.rejected(self.inspect(['--contract',CONTRACT,'--file','src/b.mjs']),'CANDIDATE_BINDING_MISMATCH');self.rejected(self.inspect(pin=sha(b'other')),'CANDIDATE_RECEIPT_PIN_MISMATCH')
        self.rejected(self.invoke('capture','--contract',CONTRACT,'--file','../src/a','--base',sha(BASE)),'INVALID_LABEL')
    def test_no_approval_injection_or_ambiguous_encoding(self):
        raw=self.receipt.read_bytes();obj=json.loads(raw)
        for forgery in [json.dumps({**obj,'approved':True}).encode(),raw.replace(b'{',b'{"file":"bad",',1),raw+b'\n']:
            self.receipt.write_bytes(forgery);self.rejected(self.inspect(pin=sha(forgery)),'INVALID_RECEIPT')
    def test_private_bounded_regular_text(self):
        path=self.root/'candidate';path.chmod(0o644);self.rejected(self.inspect(),'PRIVATE_REGULAR_FILE_REQUIRED');path.chmod(0o600)
        os.link(path,self.root/'alias');self.rejected(self.inspect(),'PRIVATE_REGULAR_FILE_REQUIRED');(self.root/'alias').unlink()
        for data,err in [(BASE,'UNCHANGED_CANDIDATE'),(b'x'*65537,'INVALID_FILE_SIZE'),(b'','INVALID_FILE_SIZE'),(b'\xff','INVALID_TEXT'),(b'x\x00','INVALID_TEXT')]:
            path.write_bytes(data);self.rejected(self.invoke('capture',*self.args,'--base',sha(BASE)),err)
        p=subprocess.run([sys.executable,SCRIPT,'capture',*self.args,'--base',sha(BASE)],input=CANDIDATE,capture_output=True);self.rejected(p,'PRIVATE_REGULAR_FILE_REQUIRED')
if __name__=='__main__':unittest.main()
