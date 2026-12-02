import {prepareCase} from '../bundled-case.mjs';
try { console.log(await prepareCase('pilot')); }
catch(error){ console.error(`pilot 준비 실패: ${error.message}`); process.exitCode=2; }
