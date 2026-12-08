# 상태 연결(host-link) 재검증 (2026-12-09)

**판정:** `ACTUAL_PASS` (fixture only). 설치된 host가 바뀐 뒤 `bash test/run-host-link.sh`를 다시 실행했다. 시험 장치는 바이너리 pin만 바꿨다.

|host|버전|관찰|
|---|---|---|
|Claude Code|2.1.340 (이전 2.1.331)|`claude mcp list`에서 프로젝트 서버가 승인 대기. 명시한 같은 config로 실행한 CLI가 로컬 합성 모델의 요청으로 `vh_task_status`를 호출하고, 직접 조회와 같은 상태를 받음|
|Codex CLI|0.172.0 (이전 0.145.0)|신뢰한 방의 `.codex/config.toml` 로드. 실제 app-server의 도구 호출 결과가 직접 조회와 일치. 모델 호출 없음|
|Pi|1.4.0 (변경 없음)|신뢰하지 않은 방은 서버 0개, 신뢰한 방은 `vh_task_status` 하나를 연결|
|OpenCode|v2.0.23 (변경 없음)|native shell `./vh-status`가 같은 작업의 상태를 반환|

프로토콜 거부 시험(설정·결합·이름 충돌 거부, 인자 없는 도구 하나, 승인·재지정·Gate 없음, `DRAFT` → `STOPPED` → 조회 불가, 큰 frame `MCP_FRAME_TOO_LARGE`)도 통과했다. 시험 전후 state와 project 파일 해시가 같았다.

조건: Linux(WSL2), Node 24.15.0, 사용자 HOME과 외부 네트워크가 없는 폐기 namespace. 실제 계정·유료 모델·Docker는 사용하지 않았다. 원시 로그(`logs/`, `run.log`)는 로컬에만 남고 커밋하지 않는다.

**주의:** Claude Code는 자동 업데이트된다. 같은 날 RG-01 사본 편집 재검증은 2.1.339로 실행했고([editor-recheck-20261209](../editor-recheck-20261209/RESULTS.md)), 이 시험 직전에 2.1.340으로 바뀌었다. 버전별 pin은 그 시점의 바이너리에 대한 기록이다.
