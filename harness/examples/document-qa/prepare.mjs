import {prepareCase} from '../bundled-case.mjs';
try { console.log(await prepareCase('document-qa')); }
catch(error){ console.error(`문서 QA 준비 실패: ${error.message}`); process.exitCode=2; }
