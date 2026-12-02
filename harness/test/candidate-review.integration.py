"""Test the portable historical byte comparison against synthetic packet/receipt pairs."""
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

PACKAGE=Path(sys.argv.pop(1)).resolve(strict=True)
NODE=shutil.which('node'); LABEL='src/result.mjs'

def sha(data):return 'sha256:'+hashlib.sha256(data).hexdigest()
def wire(value):return (json.dumps(value,separators=(',',':'))+'\n').encode()

class Compare(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.d=Path(self.tmp.name)
        self.base=b'old\n';self.candidate=b'new\n';contract=sha(b'contract');self.write('base',self.base);self.write('candidate',self.candidate)
        self.packet=dict(format='vh-detached-review-v1',taskId='case',contractDigest=contract,planDigest=sha(b'plan'),handoffDigest=sha(b'handoff'),
                         sourceStatus='REVIEW_INPUTS_AVAILABLE',materializedInputDigest=sha(b'all'),attemptsUsed=1,maxAttempts=2,stopRequested=False,
                         gates=[dict(gateId='check',evidenceId='01234567-1234-1234-1234-123456789abc',status='ACTUAL_PASS',namedTests='SATISFIED')],
                         criteria=[dict(id='one',claimDigest=sha(b'claim'),gateIds=['check'])],files=[dict(path=LABEL,materializedDigest=sha(self.candidate))],
                         executionAuthority='NONE',freshness='UNKNOWN',completion='UNAVAILABLE',claimTruth='NOT_ESTABLISHED')
        self.packet_pin=self.write('packet',wire(self.packet));self.capture(contract)
    def write(self,name,data):
        p=self.d/name;p.write_bytes(data);p.chmod(0o600);return sha(data)
    def capture(self,contract):
        with (self.d/'candidate').open('rb') as f:
            x=subprocess.run([sys.executable,'-I','-B',PACKAGE/'tools/file-candidate.py','capture','--contract',contract,'--file',LABEL,'--base',sha(self.base)],stdin=f,capture_output=True,check=True)
        self.receipt_pin=self.write('receipt',x.stdout);self.assertEqual(x.stderr.decode().strip(),self.receipt_pin)
    def run_tool(self,label=LABEL):
        return subprocess.run(['/bin/sh','-c','exec "$@" <packet 3<receipt 4<base 5<candidate','sh',NODE,PACKAGE/'tools/candidate-review.mjs','--packet-pin',self.packet_pin,'--receipt-pin',self.receipt_pin,'--file',label],cwd=self.d,capture_output=True,timeout=8)
    def reject(self,code,label=LABEL):
        r=self.run_tool(label);self.assertEqual((r.returncode,r.stdout,json.loads(r.stderr)),(2,b'',{'error':code}))
    def test_historical_match_does_not_execute_or_complete(self):
        before={p:p.read_bytes() for p in self.d.iterdir()};res=self.run_tool();self.assertEqual(res.returncode,0,res.stderr);view=json.loads(res.stdout)
        self.assertEqual((view['materializedDigest'],view['executionAuthority'],view['applicationOrder'],view['completion']),(sha(self.candidate),'NONE','NOT_ESTABLISHED','UNAVAILABLE'))
        self.assertEqual(before,{p:p.read_bytes() for p in self.d.iterdir()})
    def test_same_bytes_different_contract(self):
        self.capture(sha(b'another contract'));self.reject('CANDIDATE_INSPECTION_FAILED')
    def test_same_contract_valid_receipt_wrong_result(self):
        self.write('candidate',b'wrong but properly captured\n');self.capture(self.packet['contractDigest']);self.reject('CANDIDATE_NOT_IN_RECORDED_INPUTS')
    def test_changed_base_or_substituted_file(self):
        self.write('base',self.candidate);self.reject('CANDIDATE_INSPECTION_FAILED');self.write('base',self.base)
        self.write('candidate',b'substitution\n');self.reject('CANDIDATE_INSPECTION_FAILED')
    def test_independent_pins_private_packet_and_label(self):
        self.reject('FILE_NOT_IN_PACKET','src/other.mjs');pin=self.packet_pin;self.packet_pin=sha(b'wrong packet');self.reject('REVIEW_PACKET_UNAVAILABLE');self.packet_pin=pin
        (self.d/'packet').chmod(0o644);self.reject('REVIEW_PACKET_UNAVAILABLE');(self.d/'packet').chmod(0o600);self.receipt_pin=sha(b'wrong receipt');self.reject('CANDIDATE_INSPECTION_FAILED')
    def test_rechecksummed_failure_packet_is_not_reviewable(self):
        self.packet['gates'][0]['status']='ACTUAL_FAIL';self.packet_pin=self.write('packet',wire(self.packet));self.reject('REVIEW_PACKET_UNAVAILABLE')

if __name__=='__main__':unittest.main()
