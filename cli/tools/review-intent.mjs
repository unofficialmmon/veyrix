// Deliberately narrow: a complete opening directive, not keyword search over pasted prose.
export const reviewOnly = prompt => typeof prompt==='string' && /^(?:리뷰만 해줘|검토만 해줘|파일은 수정하지 마세요|코드는 수정하지 말고 검토만 해줘|review only|do not edit files)[.!。]?$/iu.test(prompt.trimStart().split(/[\r\n]/u,1)[0].trim());
// A weaker signal is for retrospective review only. It must never deny a tool.
export const mentionsReview = prompt => typeof prompt==='string' && /검토|리뷰|\breview\b/iu.test(prompt.slice(0,280));
export const denyReason = 'Veyrix: review-only request. Do not edit files for this request. Report the finding or proposed change instead. Do not use another tool to perform the edit.';
