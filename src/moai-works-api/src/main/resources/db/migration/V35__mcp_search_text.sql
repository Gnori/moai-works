-- 찾기 도구의 찾은 글을 MCP 접근 기록과 떼어 둔다 — 보존 기간(기본 30일, moai-works.mcp.search-text.days)이 지나면 지운다
-- (일감 #982 — moai-wiki 보안 결정 알림 2026-12-10, moai-wiki V64 와 같은 모양).
-- 찾기 도구: search_issues · list_skills 의 q, 시스템 관리 list_workspaces 의 query.
-- 접근 기록(추가만 하는 표)에는 이 판부터 찾은 글 대신 길이 · sha256 · 묶음 해시(key — 앞뒤 빈칸을 떼고 소문자로 바꾼 글의 sha256)만
-- 남는다. 글은 접근 기록 줄과 같은 SQL 문장으로 쓴다(둘 다 남거나 둘 다 남지 않는다). 워크스페이스가 없는 줄(스킬 · 시스템 관리)은 글을 두지 않는다.
-- 이 판 전에 쓴 줄의 인자 요약에 남은 찾은 말(200자까지)은 추가만 하는 표라 고치지 않는다 — 접근 기록의 보존을 따른다.
CREATE TABLE mcp_search_text (
    log_id       uuid          PRIMARY KEY,   -- mcp_access_log.id
    workspace_id uuid          NOT NULL,
    occurred_at  timestamptz   NOT NULL,
    text         varchar(1000) NOT NULL
);
COMMENT ON TABLE mcp_search_text IS 'MCP 찾기 도구(search_issues · list_skills · list_workspaces)의 찾은 글 — 접근 기록과 떼어 보존 기간 뒤 지운다';

-- 보존 기간이 지난 것 지우기
CREATE INDEX ix_mcp_search_text_at ON mcp_search_text (occurred_at);
