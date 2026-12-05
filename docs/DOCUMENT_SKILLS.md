# 문서·발표 Skill 선택표

요청한 33개 중 13개를 새로 등록했습니다. 3개는 기존 항목을 유지했고, 17개는 아래 이유로 추가하지 않았습니다. 키트나 전역·프로젝트 선택은 바꾸지 않습니다. 같은 파일을 만들 때는 **최종 형식과 독자에 맞는 Skill 하나**를 고릅니다.

이 중 `pdf`, `documentation`, `draw-io`, `mermaid-diagrams`, `baoyu-infographic`, `slide-design` 6개는 `veyrix2 library add`로 등록했습니다. 이 6개는 큐레이션 카탈로그(`catalog/additions.json`)가 아니라 `sources/<id>.json` 출처 기록을 따릅니다. 아래 보류 표의 `pptx`도 이후 `library add --allow hidden-unicode`로 따로 등록했습니다(`sources/pptx.json`).

## 새로 선택할 수 있는 13개

| 산출물·작업 | Skill | 선택 기준과 실행 조건 |
| --- | --- | --- |
| PDF 추출·분할·병합·폼 | `pdf` | Anthropic의 Python 스크립트. 작업에 따라 PDF 라이브러리, Poppler, OCR 도구가 필요합니다. |
| 편집 가능한 PowerPoint | `pptx-generator` | MiniMax의 PptxGenJS 생성·XML 편집 지침입니다. 본문 추출에는 MarkItDown을 씁니다. |
| 브라우저에서 발표할 HTML | `frontend-slides` | PPTX를 웹 덱으로 옮길 때도 씁니다. PDF 내보내기 스크립트는 서버를 열고 Playwright를 내려받으므로 별도 검토가 필요합니다. |
| 발표용 슬라이드 가독성 검토 | `slide-design` | hunkim의 저장소 이름은 `slide-skill`, 실제 `name`은 `slide-design`입니다. 렌더러가 아닌 라이브 발표 체크리스트입니다. 별칭을 추가하지 않았습니다. |
| Marp Markdown 덱 | `marp-slide` | Marp 지시문과 테마 CSS가 필요할 때 씁니다. 렌더러는 포함하지 않습니다. |
| 발표자 없이 읽는 이미지 덱 | `baoyu-slide-deck` | 슬라이드마다 래스터 이미지 한 장을 만듭니다. 병합에는 Bun 및 외부 라이브러리가 필요합니다. PPTX에 담아도 개별 도형을 편집하는 덱은 아닙니다. |
| Mermaid 도표·C4 | `mermaid-diagrams` | Mermaid를 지원하는 Markdown 뷰어용입니다. 도표 유형 지원은 렌더러에 따라 다릅니다. |
| 편집 가능한 `.drawio` 파일 | `draw-io` | XML 편집용입니다. PNG 변환 스크립트는 `drawio` 실행 후 결과에 `git add`까지 합니다. 스테이징이 승인되지 않았다면 실행하지 않습니다. |
| 문서 안에서 렌더링하는 차트·카드 | `documd-visuals` | Markdown Viewer용 PlantUML·Vega·ECharts·HTML입니다. Mermaid용이 아닙니다. 선택적 파일 내보내기에 쓰는 `documd` CLI와 Chromium은 별도입니다. |
| 독립 인포그래픽 한 장 | `baoyu-infographic` | 내용을 한 이미지로 요약합니다. 편집 가능한 SVG·HTML 도표라면 기존 `diagram-design`을 고릅니다. |
| 기존 글의 삽화 배치 | `baoyu-article-illustrator` | 문단별로 삽화가 필요한 위치와 이미지를 정합니다. 인포그래픽 한 장을 만드는 작업과 구분합니다. |
| 기술 문서 체계 | `documentation` | mcollina의 Diátaxis 지침입니다. 튜토리얼·방법 안내·참조·설명을 구분합니다. |
| 프로젝트 README | `crafting-effective-readmes` | 독자와 프로젝트 유형에 맞는 README 템플릿을 고릅니다. 일반 문장 교정보다 앞 단계입니다. |

Baoyu 3개에는 이미지 생성기가 들어 있지 않습니다. 원문·참조 이미지를 외부에 보내거나 로그인된 CLI를 사용하거나 `EXTEND.md`를 저장하려면 해당 환경의 승인이 필요합니다. 이 카탈로그는 의존 도구나 폰트를 설치하지 않습니다. [같은 산출물에서 피할 조합](SKILL_OVERLAP.md#충돌-규칙)은 선택 지침이며 v2 CLI의 차단 기능이 아닙니다.

## 기존 항목과 보류한 20개

| 요청 항목 | 판정 | 근거 |
| --- | --- | --- |
| `theme-factory` | 기존 | Anthropic의 같은 ID가 있습니다. 기존 스냅샷을 유지합니다. |
| `writing-clearly-and-concisely` | 기존 | 같은 ID의 Softaworks판 README가 `obra/the-elements-of-style`에서 파생됐음을 명시합니다. obra판과 바이트가 같다는 뜻은 아닙니다. |
| `pptx`, `docx`, `xlsx` | 스캔 차단 | [Anthropic 고정본](https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0/skills)의 각 `LICENSE.txt`는 Apache-2.0입니다. 세 폴더 모두 `opc-contentTypes.xsd`, `opc-coreProperties.xsd`, `opc-relationships.xsd`의 첫 글자 `U+FEFF`(BOM)에서 `hidden-unicode`가 발생합니다. 파일을 고치거나 예외를 적용하지 않았습니다. |
| `minimax-docx` | 스캔 차단 | [MiniMax 고정본](https://github.com/MiniMax-AI/skills/tree/02853d885acb1abc157477ce00c4d98a8ed14a71/skills/minimax-docx)의 두 `.csproj` 첫 글자도 BOM입니다. 별도의 .NET 도구 체인도 필요합니다. |
| `kami` | 스캔 차단 | [Kami 고정본](https://github.com/tw93/Kami/tree/e2e167c17a0646d49504cb030e044bc6cf659cb0/skills/kami)의 `scripts/hangul.py:19`에서 `U+2060`을 검출했습니다. 시작 시 업데이트 조회와 CJK 폰트 사용 조건도 별도 확인 대상입니다. |
| `ppt-master` | 역할 중복 | [HugoHe3 고정본](https://github.com/hugohe3/ppt-master/tree/834bbdf93b61262ef3d0db1289c3b6e1227a1634/skills/ppt-master)은 SVG·템플릿·아이콘 등을 포함한 13,069개 파일의 제작 체계입니다. 일반 편집형 PPTX에는 `pptx-generator`를 선택했습니다. |
| `minimax-pdf` | 역할 중복 | 디자인 중심 보고서라는 차이는 있지만 PDF 생성·폼 채우기가 `pdf`와 겹칩니다. 별도 Chromium 기반 표지 파이프라인은 들이지 않았습니다. |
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

## 출처·검증 범위

고정 커밋과 파일별 출처는 `catalog/additions.json`, 배포 바이트의 SHA-256은 `sources/<id>.json`에 있습니다. 폴더 단위 원본은 전체 트리를 보존합니다. `slide-design`은 upstream이 독립 설치 단위로 설명하는 루트 `SKILL.md`와 원본 라이선스를 보존합니다. 소스 갱신 시 부가 라이선스·고지도 다시 검토해야 합니다.

- [`documd-visuals` — Markdown Viewer](https://github.com/markdown-viewer/skills/tree/2672b6920f6c055caf72a916b414ede62ecbfc2e/documd-visuals): 수정 없이 배포합니다. 예시를 포함한 패키지는 CC BY 4.0입니다. GPL 렌더러는 포함하지 않습니다.
- `crafting-effective-readmes`에는 Softaworks 외에 Josh Thomas, Danny Guo, Richard Littauer의 MIT 고지와 *Art of README*의 CC BY 2.0 출처 표시가 있습니다. `frontend-slides`에는 Zara Zhang의 별도 `beautiful-html-templates` MIT 고지도 포함합니다. `pdf`에는 Anthropic의 원본 `THIRD_PARTY_NOTICES.md`를 함께 둡니다.
- `catalog/quality.json`의 `WARN`은 원본을 수정할 이유가 아닙니다. 이번 스냅샷에서는 참조 체인, 예시 이미지 경로(`marp-slide`, `baoyu-article-illustrator`), 긴 본문(`frontend-slides`)이 경고 대상입니다. 스캔·파일 복사 성공은 렌더링 결과나 에이전트의 실제 호출을 보증하지 않습니다.
