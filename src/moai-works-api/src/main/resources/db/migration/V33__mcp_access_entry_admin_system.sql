-- MCP 입구 넷(2026-11-29 ADR-031 — 일감 #417 · #418): 워크스페이스 관리 /mcp/admin · 시스템 관리 /mcp/system 을 더한다.
-- 접근 기록의 입구 칸이 두 이름을 받게 한다. 줄은 고치지 않는다(추가 전용 — 제약만 바꾼다).
ALTER TABLE mcp_access_log DROP CONSTRAINT ck_mcp_access_entry;
ALTER TABLE mcp_access_log ADD CONSTRAINT ck_mcp_access_entry
    CHECK (entry IN ('ISSUE', 'PROJECT', 'ADMIN', 'SYSTEM', 'UNKNOWN'));
