#!/usr/bin/env python3
"""Prepare a PRIVATE, offline WSL2/KVM test appliance from local, operator-owned toolchains.
No project code here. Never mount host directories into the VM. No package install or Docker pull.
"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys
from pathlib import Path

IMAGES={'postgres:16-alpine':'sha256:aa6cb33cf4c19c765cefcf48d96176258800870a9a1e930ad126200f9d825139','testcontainers/ryuk:0.12.0':'sha256:dd3f023a6ed7015b3f95a49ccd65a2daf0c56e681422c12952b19a810dfa6298'}
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('new_dir',type=Path);ap.add_argument('--kernel',required=True,type=Path);ap.add_argument('--docker-bin',required=True,type=Path);ap.add_argument('--socket',required=True,type=Path);ap.add_argument('--daemon-id',required=True);a=ap.parse_args();os.umask(0o077);d=a.new_dir.absolute();
 if d!=d.resolve() or not d.is_relative_to(Path.home()/'.local/state'):raise ValueError('PRIVATE_STATE_DIRECTORY_REQUIRED')
 d.mkdir(mode=0o700);r=d/'tree';r.mkdir();env={'PATH':'/usr/sbin:/usr/bin:/bin','HOME':str(d),'LC_ALL':'C'}
 docker=[a.docker_bin/'docker','--config',d/'docker-config','--host','unix://'+str(a.socket)];(d/'docker-config').mkdir();info=json.loads(subprocess.check_output(docker+['info','--format','{{json .}}'],env=env));
 if info['ID']!=a.daemon_id or 'name=rootless' not in info['SecurityOptions'] or a.socket.stat().st_uid!=os.getuid():raise ValueError('LOCAL_DAEMON_MISMATCH')
 def dst(name):return r/str(name).lstrip('/')
 def cp(p,to):
  p=Path(p);q=dst(to);q.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,q);q.chmod(0o755 if p.stat().st_mode&0o111 else 0o644)
 def tree(p,to,ignore=None):shutil.copytree(p,dst(to),symlinks=True,ignore=ignore,dirs_exist_ok=True)
 def elf(p,to):
  cp(p,to);proc=subprocess.run(['/usr/bin/ldd',str(p)],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,env=env);s=proc.stdout
  if 'not found' in s:raise ValueError('MISSING_LIBRARY '+str(p))
  for lib in set(re.findall(r'(/[^\s()]+)\s+\(',s)):cp(lib,lib)
 for n in ['root','home','tmp','dev','sys','proc','etc','run','job','var/lib','opt','usr/local/bin','usr/bin','usr/sbin']:dst(n).mkdir(parents=True,exist_ok=True)
 for n in 'bash sh env mount umount mkdir cat chmod chown cp mv rm rmdir ls ln readlink realpath dirname basename sed awk grep cut head tail tr wc sort uniq find xargs stat date touch sleep sync timeout mktemp sha256sum tar gzip gunzip cmp diff comm tee id getent ps hostname uname expr true false seq ip sysctl modprobe iptables-legacy iptables-legacy-save iptables-legacy-restore ip6tables-legacy ip6tables-legacy-save ip6tables-legacy-restore'.split():
  p=shutil.which(n,path=env['PATH']);elf(Path(p).resolve(),'/usr/bin/'+n)
 for n in ['iptables','ip6tables']:
  for s in ['', '-save','-restore']:dst('/usr/bin/'+n+s).symlink_to(n+'-legacy'+s)
 dst('/bin').symlink_to('usr/bin');dst('/sbin').symlink_to('usr/bin');dst('/lib/modules').mkdir(parents=True,exist_ok=True)
 for n in ['docker','dockerd','containerd','containerd-shim-runc-v2','runc','docker-proxy','docker-init']:elf(a.docker_bin/n,'/usr/bin/'+n)
 tree('/usr/lib/modules/'+os.uname().release,'/lib/modules/'+os.uname().release,shutil.ignore_patterns('build','source'))
 for p in Path('/usr/lib/x86_64-linux-gnu/xtables').glob('*.so'):elf(p,'/usr/lib/x86_64-linux-gnu/xtables/'+p.name)
 py=Path('/usr/bin/python3').resolve();pyver=subprocess.check_output([py,'-I','-c',"import sys;print('python%d.%d'%sys.version_info[:2])"],text=True).strip();elf(py,'/usr/bin/'+pyver);dst('/usr/bin/python3').symlink_to(pyver);tree('/usr/lib/'+pyver,'/usr/lib/'+pyver,shutil.ignore_patterns('__pycache__','sitecustomize.py','dist-packages'))
 for p in Path('/usr/lib',pyver,'lib-dynload').glob('*.so'):elf(p,'/usr/lib/'+pyver+'/lib-dynload/'+p.name)
 jdk=Path('/usr/lib/jvm/temurin-21-jdk-amd64');tree(jdk,'/opt/jdk');elf(jdk/'bin/java','/opt/jdk/bin/java');
 for n in ['libjli.so','libjava.so','libnet.so','libzip.so','server/libjvm.so']:
  p=jdk/'lib'/n
  # JDK's own libraries resolve via its runtime loader.
  for lib in re.findall(r'(/[^\s()]+)\s+\(',subprocess.run(['/usr/bin/ldd',p],capture_output=True,text=True,env=env).stdout):
   if not Path(lib).resolve().is_relative_to(jdk):cp(lib,lib)
 node=Path(shutil.which('node')).resolve();elf(node,'/usr/bin/node');npm=node.parent.parent/'lib/node_modules/npm';tree(npm,'/opt/npm');dst('/usr/bin/npm').symlink_to('/opt/npm/bin/npm-cli.js')
 home=Path.home();mv=home/'.m2/wrapper/dists/apache-maven-3.9.16/56ba1f9f';to='/root/.m2/wrapper/dists/apache-maven-3.9.16/56ba1f9f';
 for n in ['bin','boot','lib']:tree(mv/n,to+'/'+n)
 cp(mv/'bin/m2.conf',to+'/bin/m2.conf');dst(to+'/conf').mkdir();tree(mv/'conf/logging',to+'/conf/logging');dst(to+'/conf/settings.xml').write_text('<settings/>\n');
 # Only artifacts; no Maven settings, credentials, failed requests, user config or transport cache logs.
 repo=home/'.m2/repository';size=0
 for p in repo.rglob('*'):
  if p.suffix not in ('.jar','.pom','.xml') or (p.suffix=='.xml' and not p.name.startswith('maven-metadata-')):continue
  if p.resolve()!=p or not p.is_file():raise ValueError('MAVEN_CACHE_ALIAS')
  size+=p.stat().st_size
  if size>2500000000:raise ValueError('MAVEN_CACHE_LIMIT')
  cp(p,'/root/.m2/repository/'+p.relative_to(repo).as_posix())
 for zone in ['Asia/Seoul','UTC']:cp('/usr/share/zoneinfo/'+zone,'usr/share/zoneinfo/'+zone)
 for n in ['etc/hosts','etc/nsswitch.conf','etc/passwd','etc/group','etc/resolv.conf']:dst(n).touch()
 dst('etc/hosts').write_text('127.0.0.1 localhost verifier\n::1 localhost\n');dst('etc/nsswitch.conf').write_text('hosts: files dns\npasswd: files\ngroup: files\n');dst('etc/passwd').write_text('root:x:0:0:root:/root:/bin/sh\n');dst('etc/group').write_text('root:x:0:\ndocker:x:998:\n');dst('var/run').symlink_to('/run');dst('etc/mtab').symlink_to('/proc/mounts');cp('/usr/share/zoneinfo/UTC','etc/localtime');dst('etc/os-release').write_text('ID=ubuntu\nVERSION_ID=24.04\n');dst('tmp').chmod(0o1777)
 for tag,pin in IMAGES.items():
  if subprocess.check_output(docker+['image','inspect','--format','{{.Id}}',tag],text=True,env=env).strip()!=pin:raise ValueError('IMAGE_MISMATCH')
 subprocess.run(docker+['image','save','-o',dst('opt/images.tar'),*IMAGES],env=env,check=True)
 here=Path(__file__).resolve().parent;cp(here/'micro-guest.py','opt/micro-guest.py');cp(here/'micro-init.sh','init');dst('/init').chmod(0o755);shutil.copyfile(a.kernel,d/'kernel');
 with (d/'base.raw').open('xb') as f:f.truncate(5*1024**3)
 subprocess.run(['/usr/sbin/mkfs.ext4','-q','-F','-d',r,d/'base.raw'],env=env,check=True);manifest={n:sha(d/n) for n in ['kernel','base.raw']};(d/'manifest.json').write_text(json.dumps(manifest)+'\n');print('appliance pin:',sha(d/'manifest.json'),flush=True)
if __name__=='__main__':main()
