# 문서·발표 Skill 선택표

> **참고 (2026-12-10):** 아래 13개 중 8개(`frontend-slides`, `slide-design`, `marp-slide`, `baoyu-slide-deck`, `draw-io`, `documd-visuals`, `baoyu-infographic`, `baoyu-article-illustrator`)와 기존 항목 `theme-factory`를 보관함에서 삭제했습니다. 표에서 "2026-12-10 삭제"로 표시한 행은 추가 당시 기록입니다. 지금 고를 수 있는 것은 `pdf`, `pptx-generator`, `mermaid-diagrams`, `documentation`, `crafting-effective-readmes`, 그리고 기존 `writing-clearly-and-concisely`, `humanizer-ko`입니다. 이유는 [Removed Skills (2026-12-10)](CATALOG.md#removed-skills-2026-12-10)에 있습니다.

요청한 33개 중 13개를 새로 등록했습니다. 3개는 기존 항목을 유지했고, 17개는 아래 이유로 추가하지 않았습니다. 키트나 전역·프로젝트 선택은 바꾸지 않습니다. 같은 파일을 만들 때는 **최종 형식과 독자에 맞는 Skill 하나**를 고릅니다.

이 중 `pdf`, `documentation`, `draw-io`, `mermaid-diagrams`, `baoyu-infographic`, `slide-design` 6개는 `veyrix2 library add`로 등록했습니다. 이 6개는 큐레이션 카탈로그(`catalog/additions.json`)가 아니라 `sources/<id>.json` 출처 기록을 따릅니다. 아래 표의 `pptx`는 BOM 오탐을 고치기 전 스캐너에서 `library add --allow hidden-unicode`로 등록했습니다(`sources/pptx.json`). `docx`와 `xlsx`는 등록하지 않았습니다.

## 새로 등록한 13개

| 산출물·작업 | Skill | 선택 기준과 실행 조건 |
| --- | --- | --- |
| PDF 추출·분할·병합·폼 | `pdf` | Anthropic의 Python 스크립트. 작업에 따라 PDF 라이브러리, Poppler, OCR 도구가 필요합니다. |
| 편집 가능한 PowerPoint | `pptx-generator` | MiniMax의 PptxGenJS 생성·XML 편집 지침입니다. 본문 추출에는 MarkItDown을 씁니다. |
| 브라우저에서 발표할 HTML | `frontend-slides` | **2026-12-10 삭제.** PPTX를 웹 덱으로 옮길 때도 씁니다. PDF 내보내기 스크립트는 서버를 열고 Playwright를 내려받으므로 별도 검토가 필요합니다. |
| 발표용 슬라이드 가독성 검토 | `slide-design` | **2026-12-10 삭제.** hunkim의 저장소 이름은 `slide-skill`, 실제 `name`은 `slide-design`입니다. 렌더러가 아닌 라이브 발표 체크리스트입니다. 별칭을 추가하지 않았습니다. |
| Marp Markdown 덱 | `marp-slide` | **2026-12-10 삭제.** Marp 지시문과 테마 CSS가 필요할 때 씁니다. 렌더러는 포함하지 않습니다. |
| 발표자 없이 읽는 이미지 덱 | `baoyu-slide-deck` | **2026-12-10 삭제.** 슬라이드마다 래스터 이미지 한 장을 만듭니다. 병합에는 Bun 및 외부 라이브러리가 필요합니다. PPTX에 담아도 개별 도형을 편집하는 덱은 아닙니다. |
| Mermaid 도표·C4 | `mermaid-diagrams` | Mermaid를 지원하는 Markdown 뷰어용입니다. 도표 유형 지원은 렌더러에 따라 다릅니다. |
| 편집 가능한 `.drawio` 파일 | `draw-io` | **2026-12-10 삭제.** XML 편집용입니다. PNG 변환 스크립트는 `drawio` 실행 후 결과에 `git add`까지 합니다. 스테이징이 승인되지 않았다면 실행하지 않습니다. |
| 문서 안에서 렌더링하는 차트·카드 | `documd-visuals` | **2026-12-10 삭제.** Markdown Viewer용 PlantUML·Vega·ECharts·HTML입니다. Mermaid용이 아닙니다. 선택적 파일 내보내기에 쓰는 `documd` CLI와 Chromium은 별도입니다. |
| 독립 인포그래픽 한 장 | `baoyu-infographic` | **2026-12-10 삭제.** 내용을 한 이미지로 요약합니다. 편집 가능한 SVG·HTML 도표라면 기존 `diagram-design`을 고릅니다. |
| 기존 글의 삽화 배치 | `baoyu-article-illustrator` | **2026-12-10 삭제.** 문단별로 삽화가 필요한 위치와 이미지를 정합니다. 인포그래픽 한 장을 만드는 작업과 구분합니다. |
| 기술 문서 체계 | `documentation` | mcollina의 Diátaxis 지침입니다. 튜토리얼·방법 안내·참조·설명을 구분합니다. |
| 프로젝트 README | `crafting-effective-readmes` | 독자와 프로젝트 유형에 맞는 README 템플릿을 고릅니다. 일반 문장 교정보다 앞 단계입니다. |

이 카탈로그는 의존 도구나 폰트를 설치하지 않습니다. [같은 산출물에서 피할 조합](SKILL_OVERLAP.md#충돌-규칙)은 선택 지침이며 v2 CLI의 차단 기능이 아닙니다.

## 기존 항목과 보류한 20개

| 요청 항목 | 판정 | 근거 |
| --- | --- | --- |
| `theme-factory` | 기존 | **2026-12-10 삭제.** Anthropic의 같은 ID가 있습니다. 기존 스냅샷을 유지합니다. |
| `writing-clearly-and-concisely` | 기존 | 같은 ID의 Softaworks판 README가 `obra/the-elements-of-style`에서 파생됐음을 명시합니다. obra판과 바이트가 같다는 뜻은 아닙니다. |
| `pptx`, `docx`, `xlsx` | 스캔 통과·`pptx`만 등록 | [Anthropic 고정본](https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0/skills)의 세 Skill 모두 XML 스키마의 UTF-8 BOM 때문에 차단됐습니다. 수정한 스캐너로 각각 다시 검사한 결과 차단 항목이 없습니다. 원본 및 Apache-2.0 라이선스는 그대로입니다. 등록과 실행 검증은 별도입니다. |
| `minimax-docx` | 스캔 통과·미등록 | [MiniMax 고정본](https://github.com/MiniMax-AI/skills/tree/02853d885acb1abc157477ce00c4d98a8ed14a71/skills/minimax-docx)의 두 `.csproj`에 있던 BOM 오탐도 해소됐습니다. 사용하려면 .NET 도구 체인이 필요합니다. |
| `kami` | 전문 조판 후보·스캔 차단 | [한글 조판 소스](https://github.com/tw93/Kami/blob/e2e167c17a0646d49504cb030e044bc6cf659cb0/skills/kami/scripts/hangul.py#L19)의 `JOINER` 문자열은 `U+2060`입니다. 파일 시작의 BOM이 아니므로 `hidden-unicode` 차단은 유지합니다. |
| `ppt-master` | 별도 선택형 패키지 후보 | [고정본](https://github.com/hugohe3/ppt-master/tree/834bbdf93b61262ef3d0db1289c3b6e1227a1634/skills/ppt-master)은 일반 PPTX 편집과 다른 SVG·템플릿 제작 시스템입니다. 대용량 리소스를 기본 보관함에 넣지 않는 배포 방식이 적합합니다. |
| `minimax-pdf` | 디자인 보고서용 개별 등록 권장 | [고정본](https://github.com/MiniMax-AI/skills/tree/02853d885acb1abc157477ce00c4d98a8ed14a71/skills/minimax-pdf)은 표지와 본문에 공통 디자인 토큰을 적용합니다. 폼 작업은 `pdf`와 겹치지만, 편집 디자인은 별개입니다. |
| `guizang-ppt-skill` | 역할 중복 | WebGL·발표자 화면을 갖춘 단일 HTML 덱입니다. 이 형식에는 `frontend-slides` 하나를 선택했습니다. |
| `presentation-creator` | 역할 중복 | 스토리·발표자 노트가 강점이지만 기본 산출물은 Marp입니다. 이 형식에는 `marp-slide`를 선택했습니다. |
| `humanize-ppt` | 동반 도구 필요 | [LearnPrompt의 원본](https://github.com/LearnPrompt/humanize-ppt/blob/ff96752c04ce4902d9a714da9fb72db6c1fb4f4b/SKILL.md)은 자체 렌더러가 아닙니다. 언어·미디어별 다른 Skill에 제작을 넘기며 중국어 덱에는 `guizang-ppt-skill`을 요구합니다. |
| `presentation-design` | 역할 중복 | jwynia의 발표 구조·인지 부하 진단은 `slide-design`의 발표 검토와 겹칩니다. |
| `polished-presentations` | 역할 중복·호스트 의존 | 풀 슬라이드 이미지 덱은 `baoyu-slide-deck`과 겹칩니다. 이 워크플로는 Codex `imagegen`과 별도 비평 단계를 전제합니다. |
| `c4-architecture` | 역할 중복 | `mermaid-diagrams/references/c4-diagrams.md`가 이미 C4 표기와 예시를 제공합니다. C4 전용 두 번째 진입점을 추가하지 않았습니다. |
| `excalidraw` | 호스트 의존 | 검토한 Softaworks판은 `.excalidraw` 작업을 **항상** 서브에이전트에 위임하게 합니다. 위임 도구나 승인이 없는 환경의 대체 경로가 없습니다. |
| `reports-pdfs-and-slide-automation` | 독립 배포 불가 | [OpenAI 플러그인](https://github.com/openai/plugins/tree/981b02c0c44058b595f3b4180002c3ae3c806d40/plugins/build-web-data-visualization)의 매니페스트는 MIT를 선언하지만, Skill이 필수로 읽는 `../../references/foundations/`는 배포 폴더 밖에 있습니다. 플러그인 전체를 가져오지 않았습니다. |
| `doc-coauthoring` | 라이선스 확인 필요 | 해당 폴더 또는 저장소 전체에 적용되는 라이선스 원문을 확인하지 못했습니다. 다른 Anthropic Skill의 라이선스를 대신 쓰지 않습니다. |
| `markdown` | 라이선스 확인 필요 | [Domush 고정본](https://github.com/Domush/AI-Agent-Web-Development-Skills/tree/ef5f30e6b249e7c43d87b78fcddbd09a91cb95ce/skills/markdown)에 재배포 조건을 확인할 라이선스가 없습니다. |
| `humanizer-ko` | 기존 | 한국어 윤문용 [IsaacEryn/humanizer-ko](https://github.com/IsaacEryn/humanizer-ko/tree/e038289e6b16ca271170a48410276c7534e0bcd8)가 이미 `main`에 있습니다. `humanizer`와 별개이며 기존 스냅샷을 유지합니다. |

"역할 중복" 행이 비교한 `frontend-slides`, `marp-slide`, `slide-design`, `baoyu-slide-deck`은 2026-12-10에 삭제했습니다. 보류 판정은 그때의 기록입니다.

## 전문 문서 디자인 재평가

- **MiniMax PDF — 먼저 시험할 후보.** 원본 12개 파일에 색상·타이포그래피·간격을 정하는 토큰, Playwright/Chromium 기반 표지, ReportLab 본문, `pypdf` 병합 단계가 있습니다. 기존 PDF 추출·병합은 `pdf`, 새 브랜드 보고서·제안서는 `minimax-pdf`가 맞습니다. `make.sh fix`는 전역 npm 설치와 시스템 Python 변경을 시도하므로 자동 실행하지 않습니다. 개별 등록 전 격리된 환경에서 승인된 도구와 로컬 자산으로 표지·한글 글꼴·쪽 나눔을 확인하는 것을 권장합니다.
- **Kami — 조판 용도는 확인했고 예외는 부여하지 않았습니다.** `render.py`가 WeasyPrint에 HTML을 넘기기 전 `join_hangul_words`를 호출합니다. `hangul.py`는 한글 어절이 음절 사이에서 끊어지지 않도록 렌더링 사본에 `JOINER`를 넣습니다. 숨은 문자는 식별자가 아닌 문자열 리터럴 안에 있습니다. upstream이 같은 값을 보이는 표기(`"\u2060"`)로 배포하면 새 커밋을 다시 검사할 수 있습니다. 그전에는 보류합니다. 업데이트 조회, Windows의 WSL 권장 사항, 중국어 폰트 TsangerJinKai02의 상업용 라이선스는 별도 조건입니다.
- **PPT Master — 형식이 아니라 배포 비용으로 분리합니다.** 디자인 명세·재사용 마스터·SVG에서 편집 가능한 PowerPoint 도형으로 이어지는 제작 방식은 `pptx-generator`의 일반 생성·편집과 다릅니다. 고정 커밋의 `skills/ppt-master` Git 트리를 NUL 구분으로 다시 세면 **13,099개 파일 중 12,450개가 `templates/` 아래**입니다. 키트에서 선택만 해제해도 기본 보관함의 크기는 줄지 않습니다. 기본 카탈로그에는 링크와 판단 근거를 두고, 필요한 팀만 고정 커밋의 전체 폴더와 아이콘·음원 고지를 별도 보관함에서 심사하는 방식을 권장합니다. 일부 파일만 추려 원본이라고 배포하지 않습니다.

세 디자인 Skill 모두 이 재평가로 설치하거나 활성화하지 않았습니다. 소스 검사와 디자인 산출물 검증은 별개입니다.

## 출처·검증 범위

고정 커밋과 파일별 출처는 `catalog/additions.json`, 배포 바이트의 SHA-256은 `sources/<id>.json`에 있습니다. 폴더 단위 원본은 전체 트리를 보존합니다. 소스 갱신 시 부가 라이선스·고지도 다시 검토해야 합니다.

- `crafting-effective-readmes`에는 Softaworks 외에 Josh Thomas, Danny Guo, Richard Littauer의 MIT 고지와 *Art of README*의 CC BY 2.0 출처 표시가 있습니다. `pdf`에는 Anthropic의 원본 `THIRD_PARTY_NOTICES.md`를 함께 둡니다.
- `catalog/quality.json`의 `WARN`은 원본을 수정할 이유가 아닙니다. 스캔·파일 복사 성공은 렌더링 결과나 에이전트의 실제 호출을 보증하지 않습니다.
