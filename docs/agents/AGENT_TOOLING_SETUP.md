# 에이전트 도구 구성 이관 요청문 (WSL → 다른 PC)

작성: 2026-12-09. 기준 PC: WSL2 (Claude Code 2.1.339, Codex 0.172.0, Pi 1.4.0).

## 사용법

1. `~/.agents/AGENTS.local.md`를 대상 PC의 같은 경로에 직접 복사한다.
   이 파일은 Veyrix 라이브러리에 없어서 `veyrix2 global sync`로 따라가지 않는다.
2. 대상 PC의 Claude Code에 아래 "요청문"을 그대로 붙여 넣는다.

## 요청문

```text
WSL PC에 적용한 Claude Code / Codex / Pi 도구 구성을 이 PC에 똑같이 적용해줘.
먼저 현재 상태를 확인하고, 설정 파일은 바꾸기 전에 백업해.
원래 구성과 다르게 해야 하는 부분이 있으면 적용하기 전에 알려줘.

## 사전 확인
- 설치 여부와 버전: claude, codex, pi, codegraph, veyrix2, uv, node(20 이상), brew
- 이미 있는 MCP 등록과 hook: ~/.claude.json, ~/.claude/settings.json, ~/.codex/config.toml,
  ~/.codex/hooks.json, ~/.pi/agent/mcp.json
- ~/.agents/AGENTS.local.md가 있는지 확인해 (내가 WSL에서 복사해 둠)

## 설치 (버전 고정)
- codeburn: npm install -g codeburn@0.9.28. MCP로 등록하지 않아. 로그만 읽는 CLI야.
- rtk: brew install rtk, 또는 공식 install.sh를 읽어 본 뒤 실행.
  cargo install rtk는 이름이 같은 다른 패키지라 쓰지 마. 설치 후 rtk gain이 동작하는지 확인해.
- serena: uv tool install serena-agent (WSL에서는 1.7.0)
- anydoc: 따로 설치하지 않아. npx -y mcp-server-anydoc@1.0.0으로 실행해.

## Claude Code
- user scope MCP 등록:
  - anydoc: npx -y mcp-server-anydoc@1.0.0
  - serena: serena start-mcp-server --context claude-code --project-from-cwd
    --open-web-dashboard False --add-mode no-memories --add-mode no-onboarding
- ~/.claude/settings.json (기존 내용과 병합):
  - permissions.allow에 "mcp__serena__*", "mcp__anydoc__*" 추가
  - hooks.PreToolUse에 matcher "Bash", command "rtk hook claude" 추가
  - rtk init -g는 쓰지 마. ~/.claude/CLAUDE.md를 건드리기 때문이야.
- Code Mode는 전역으로 켜지 마. 셸 rc(zsh라면 ~/.zshrc, bash라면 ~/.bash_aliases)에만 alias를 추가해:
  alias claude-cm='CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1 claude'
- Serena의 remind hook(serena-hooks)은 넣지 마. CodeGraph 우선 규칙과 부딪혀.

## Codex
- ~/.codex/config.toml에 MCP 추가. 둘 다 default_tools_approval_mode = "approve":
  - anydoc: npx -y mcp-server-anydoc@1.0.0
  - serena: 위와 같은 옵션. 단, --context codex를 써.
- RTK hook은 넣지 마. rtk hook codex는 git push 같은 명령에도 permissionDecision "allow"를 붙여서
  Codex의 승인 확인을 건너뛸 수 있어.
- Codex의 code_mode 기능은 under development 상태라 켜지 마.

## Pi
- pi mcp add로 anydoc과 serena를 추가해. serena는 --context claude-code와 위와 같은 옵션을 써.
  Pi는 호출마다 승인을 묻지 않고, MCP는 기본적으로 codemode를 거쳐 노출돼.
- rtk init -g --agent pi --hook-only

## 전역 지침 (Veyrix)
- veyrix2 global로 현재 상태를 보고, 지침 대상을 claude, opencode, pi로 맞춘 뒤
  veyrix2 global sync --yes를 실행해. 이 PC에 없는 에이전트는 빼.
- Codex는 Veyrix 지침 대상이 아니야. ~/.agents/AGENTS.md를 ~/.codex/AGENTS.md로 복사하고,
  첫 줄은 다음 형식의 주석으로 해:
  <!-- Copy of ~/.agents/AGENTS.md (rendered by veyrix2), made YYYY-MM-DD. Codex is not a Veyrix target: re-copy after `veyrix2 global sync`. -->
  기존 파일이 있으면 직접 고친 내용이 있는지 diff로 먼저 확인해.

## 확인
- claude mcp list, codex mcp get serena, pi mcp list로 연결과 도구 수를 확인해.
- serena 도구 수는 git 저장소 안에서 확인해. mode가 적용되면 15개쯤 돼야 해.
- echo '{"tool_name":"Bash","tool_input":{"command":"git status"}}' | rtk hook claude
  출력이 rtk git status로 바뀌고 permissionDecision이 없는지 확인해.
- codeburn status가 동작하는지 확인해.
- 결과는 ACTUAL_PASS / STATIC / NOT_RUN으로 구분해서 보고해.
```

## 이 구성의 결정 근거 (요약)

- CodeGraph는 탐색·이해의 1순위. Serena는 심볼 단위 편집 전용. 역할 분담은 Veyrix overlay 지침에 있다.
- Serena의 memory·onboarding 기능은 끈다. 기억은 각 에이전트의 메모리, 코드 지식은 CodeGraph가 맡는다.
- Code Mode(Anthropic)는 실험 기능이다. 켜 두면 Claude in Chrome, Remote Control, computer use를 못 쓴다. 그래서 alias로만 켠다.
- Codex에서는 RTK hook을 쓰지 않는다. 승인 확인을 건너뛸 수 있기 때문이다.
- Codex는 전역 지침을 `AGENTS.override.md` 또는 `AGENTS.md` 중 한 파일만 읽는다. 그래서 Veyrix가 자기 파일을 따로 둘 수 없다. 대신 sync할 때마다 직접 복사한다.
