import fs from 'node:fs/promises';
import path from 'node:path';
import {constants} from 'node:fs';
import {digest,byteDigest,within} from '../dist/src/config.js';
import {protectedCodingPath} from '../dist/src/coding-policy.js';

export const roots=['src','lib','tests','test','scripts','migrations','package.json','package-lock.json','tsconfig.json','tsconfig.server.json','vite.config.ts','drizzle.config.ts','index.html','node_modules'];
const deny=code=>{throw Object.assign(new Error(code),{code});};
const same=(a,b)=>['ino','dev','size','mtimeNs','ctimeNs','mode','nlink'].every(k=>a[k]===b[k]);
// Stage only regular input files; the only retained links are relative, verified internal dependency links.
export async function snapshot(root,dest,{staged=false}={}){
  await fs.access(root);if(await fs.realpath(root)!==root)deny('UNSUPPORTED_ALIAS');
  if(staged&&(await fs.readdir(root)).some(n=>!roots.includes(n)))deny('PACKAGE_STAGE_EXTRA_ENTRY');
  let size=0,count=0;const entries=[];const depRoot=path.join(root,'node_modules');
  async function visit(rel,depth){if(++count>50000||depth>35)deny('PACKAGE_INPUT_LIMIT');const p=path.join(root,rel),q=dest&&path.join(dest,rel),dep=rel==='node_modules'||rel.startsWith('node_modules/');
    const base=path.basename(rel);if((base.startsWith('.')&&!(dep&&base==='.bin'))||protectedCodingPath(rel,false)||/(?:^credentials(?:\.|$)|^auth\.json$|\.(?:pem|key|p12|pfx|dump|mwbackup)$)/i.test(base)){if(staged)deny('PACKAGE_STAGE_EXTRA_ENTRY');return;}
    if(/[\x00-\x1f\\]/.test(rel))deny('PACKAGE_INPUT_PATH');const s=await fs.lstat(p,{bigint:true});
    if(s.isDirectory()){
      if(await fs.realpath(p)!==p)deny('UNSUPPORTED_ALIAS');if(q)await fs.mkdir(q,{mode:0o700});entries.push([rel,'dir']);
      for(const n of (await fs.readdir(p)).sort())await visit(rel+'/'+n,depth+1);
      if(!same(s,await fs.lstat(p,{bigint:true})))deny('PACKAGE_INPUT_CHANGED');return;
    }
    if(s.isSymbolicLink()&&dep){const to=await fs.readlink(p);if(path.isAbsolute(to)||!within(depRoot,path.resolve(path.dirname(p),to))||!within(depRoot,await fs.realpath(p))||!(await fs.stat(p)).isFile())deny('PACKAGE_DEPENDENCY_ALIAS');if(q)await fs.symlink(to,q);entries.push([rel,'link',to]);return;}
    if(!s.isFile()||s.nlink!==1n)deny('UNSUPPORTED_PACKAGE_INPUT');if(!dep&&!/\.(?:[cm]?[jt]sx?|css|html|svg|json|sql)$/i.test(base))deny('UNSUPPORTED_PACKAGE_INPUT');
    if(s.size>96n*1024n*1024n||(size+=Number(s.size))>600*1024*1024)deny('PACKAGE_INPUT_LIMIT');
    const fd=await fs.open(p,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);try{if(!same(s,await fd.stat({bigint:true})))deny('PACKAGE_INPUT_CHANGED');const b=Buffer.alloc(Number(s.size));let n=0;while(n<b.length){const a=await fd.read(b,n,b.length-n,n);if(!a.bytesRead)deny('PACKAGE_INPUT_CHANGED');n+=a.bytesRead;}
      if(!same(s,await fs.lstat(p,{bigint:true})))deny('PACKAGE_INPUT_CHANGED');const exec=Boolean(s.mode&0o111n);if(q)await fs.writeFile(q,b,{flag:'wx',mode:exec?0o700:0o600});entries.push([rel,'file',exec,byteDigest(b)]);
    }finally{await fd.close();}
  }
  for(const n of roots){try{await fs.lstat(path.join(root,n));}catch(e){if(e.code==='ENOENT')continue;throw e;}await visit(n,0);}
  return {id:digest(entries),entries,size};
}
export async function collectEditor(root,scope){const wanted=new Set(scope),dirs=new Set(['.']),files=new Map();for(const p of scope){for(let d=path.dirname(p);d!=='.';d=path.dirname(d))dirs.add(d);}
  let bytes=0;async function walk(dir){const here=path.join(root,dir);if(await fs.realpath(here)!==here)deny('UNSUPPORTED_ALIAS');for(const e of await fs.readdir(here,{withFileTypes:true})){const rel=path.join(dir,e.name);if(e.isDirectory()&&dirs.has(rel)){await walk(rel);continue;}if(!wanted.has(rel)||!e.isFile())deny('UNEXPECTED_ROOM_ENTRY');
    const file=path.join(root,rel),fd=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);try{const s=await fd.stat({bigint:true});if(!s.isFile()||s.uid!==BigInt(process.getuid())||s.nlink!==1n||s.size>65536n||(bytes+=Number(s.size))>2097152)deny('PACKAGE_ROOM_LIMIT');const b=Buffer.alloc(Number(s.size));let n=0;while(n<b.length){const a=await fd.read(b,n,b.length-n,n);if(!a.bytesRead)deny('PACKAGE_INPUT_CHANGED');n+=a.bytesRead;}if(!same(s,await fs.lstat(file,{bigint:true}))||b.includes(0)||!Buffer.from(b.toString()).equals(b))deny('UNSUPPORTED_ROOM_FILE');files.set(rel,b);}finally{await fd.close();}}}
  await walk('.');if(files.size!==wanted.size)deny('ROOM_FILE_MISSING');return files;
}
