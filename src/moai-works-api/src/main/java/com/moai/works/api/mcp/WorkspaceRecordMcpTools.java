package com.moai.works.api.mcp;

import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import com.moai.works.api.account.UserProfile;
import com.moai.works.api.account.UserProfileRepository;
import com.moai.works.api.audit.AuditService;
import com.moai.works.api.common.ApiException;
import com.moai.works.api.issue.EffortService;
import com.moai.works.api.mcpkey.McpApiKey;
import com.moai.works.api.mcpkey.McpKeyPrincipal;
import com.moai.works.api.mcpkey.McpKeyService;
import com.moai.works.api.mcplog.McpAccessLogService;
import com.moai.works.api.security.access.CurrentUser;
import com.moai.works.api.security.access.WorkspaceContext;
import com.moai.works.api.workspace.Permission;
import com.moai.works.api.workspace.WorkspaceService;
import com.moai.works.api.workspace.WorkspaceViews;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 워크스페이스 관리 입구({@code /mcp/admin})의 기록 도구 — 감사 기록 · MCP 접근 기록 · MCP 키 보기와 내 키 만료 · 공수 집계(2026-11-29
 * ADR-031, 일감 #417). REST 와 같은 서비스 · 같은 권한:
 * <ul>
 *   <li>{@code list_audit} — {@code audit.read}({@code WorkspaceController.audit})</li>
 *   <li>{@code list_mcp_access_log} — {@code audit.read}, 그 워크스페이스에서 쓴 줄만. {@code list_my_mcp_access_log} — 키 주인의 키 한 개의
 *       줄 전부({@code McpAccessLogController}). JSON 만 — CSV 내려받기는 웹에서</li>
 *   <li>{@code list_my_mcp_keys} · {@code expire_my_mcp_key} — 키 주인 본인의 키(남의 키는 없는 것과 같다).
 *       {@code list_workspace_mcp_keys} — {@code mcp.key.manage}, 보기만({@code McpKeyController}). <b>키 발급은 없다</b> — 키 원문이 Agent
 *       대화에 남는다(ADR-031). 결과에 키 원문 · 해시는 없다({@code McpKeyService.KeyView})</li>
 *   <li>{@code get_effort} — {@code workspace.read}, 어느 프로젝트의 기록이 드는지는 {@code EffortService} 가 프로젝트 판정으로 정한다</li>
 * </ul>
 * 사람 조건은 아이디(username)로 받는다 — 없는 아이디는 아무 줄도 맞지 않는다(계정이 있는지 알리지 않는다). 쪽은 {@code cursor}
 * ({@code before} · {@code beforeId} — 정확한 시각이라 같은 밀리초의 줄을 건너뛰지 않는다).
 */
@Component
public class WorkspaceRecordMcpTools {

  private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
  };
  private static final UUID NOBODY = new UUID(0L, 0L);
  private static final String TIME = "ISO 시각(2026-11-29T09:00:00+09:00) 또는 날짜(2026-11-29 — 한국 시간 그날 0시)";
  private static final String LIMIT = "한 번에 받을 줄 수(1~100, 기본 30)";
  private static final String BEFORE = "더 보기 — 앞 결과의 cursor.before 를 그대로";
  private static final String BEFORE_ID = "더 보기 — 앞 결과의 cursor.beforeId 를 그대로";
  private static final String KEY_STATUS = "ACTIVE · EXPIRED · ALL(기본)";

  private final McpScope scope;
  private final WorkspaceService workspaces;
  private final McpAccessLogService logs;
  private final McpKeyService keys;
  private final EffortService effort;
  private final UserProfileRepository users;
  private final JsonMapper raw;
  private final JsonMapper json;

  public WorkspaceRecordMcpTools(McpScope scope, WorkspaceService workspaces, McpAccessLogService logs,
      McpKeyService keys, EffortService effort, UserProfileRepository users, JsonMapper json) {
    this.scope = scope;
    this.workspaces = workspaces;
    this.logs = logs;
    this.keys = keys;
    this.effort = effort;
    this.users = users;
    this.raw = json;
    this.json = McpTime.mapper(json); // 결과의 시각은 한국 시간 ISO(일감 #204)
  }

  // ── 감사 ───────────────────────────────────────────────────────────

  @Tool(name = "list_audit", description = "워크스페이스의 감사 기록 — 최신순. 줄마다 id · occurredAt · actorType · actor(한 사람 이름) · "
      + "ip · action · targetType · targetId · details(JSON — MCP 로 한 일은 via: MCP). 거르기(모두 함께): person(그 사람이 한 일 · 그 사람이 "
      + "대상인 일 · 그 사람의 MCP 키) · action(이름이나 앞부분, 예: member · mcp.key) · targetType · from · to. hasNext 면 cursor 를 "
      + "before · beforeId 로 넣어 다음 쪽. 권한 audit.read.")
  public Map<String, Object> listAudit(
      @ToolParam(required = false, description = "사람의 아이디(username)") String person,
      @ToolParam(required = false, description = "행동 이름이나 묶음 앞부분(예: member.roles.update · role · mcp.key)") String action,
      @ToolParam(required = false, description = "대상 종류(예: user · role · invitation · join_request · project · issue · "
          + "mcp_key)") String targetType,
      @ToolParam(required = false, description = "이 시각부터 — " + TIME) String from,
      @ToolParam(required = false, description = "이 시각 전까지 — " + TIME) String to,
      @ToolParam(required = false, description = BEFORE) String before,
      @ToolParam(required = false, description = BEFORE_ID) String beforeId,
      @ToolParam(required = false, description = LIMIT) Integer limit,
      @ToolParam(required = false, description = WorkspaceAdminMcpTools.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return WorkspaceAdminMcpTools.run(() -> {
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.AUDIT_READ);
      int size = limit(limit);
      AuditService.Filter filter = new AuditService.Filter(person(person), blank(action), blank(targetType),
          instant(from, "from"), instant(to, "to"), instant(before, "before"), uuid(beforeId, "beforeId"));
      List<WorkspaceViews.AuditEntry> rows = workspaces.audit(ws, filter, size + 1);
      boolean more = rows.size() > size;
      List<WorkspaceViews.AuditEntry> page = more ? rows.subList(0, size) : rows;
      List<Map<String, Object>> items = page.stream().map(a -> {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", a.id());
        m.put("occurredAt", McpTime.format(a.occurredAt()));
        m.put("actorType", a.actorType());
        m.put("actor", a.actorName());
        m.put("ip", a.ip());
        m.put("action", a.action());
        m.put("targetType", a.targetType());
        m.put("targetId", a.targetId());
        m.put("details", parsed(a.details()));
        return m;
      }).toList();
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("items", items);
      out.put("hasNext", more);
      if (more) {
        WorkspaceViews.AuditEntry last = page.get(page.size() - 1);
        out.put("cursor", cursor(last.occurredAt(), last.id()));
      }
      return out;
    });
  }

  // ── MCP 접근 기록 ──────────────────────────────────────────────────

  @Tool(name = "list_mcp_access_log", description = "이 워크스페이스에서 쓴 MCP 호출 기록(도구가 이 워크스페이스로 정한 호출) — 최신순. 줄마다 "
      + "id · occurredAt · durationMs · keyId · keyPrefix · keyName · owner(키 주인) · entry(입구) · mcpMethod · tool · operation(READ · "
      + "CREATE · UPDATE · DELETE · LINK · LIST · CONNECT) · projectKey · issueNumber · arguments(인자 요약) · outcome(OK · DENIED · "
      + "ERROR) · httpStatus · errorCode · clientName · clientVersion · sessionId · userAgent · ip · searchText(찾기 도구의 찾은 글 — 인자 "
      + "요약에는 길이 · 해시만, 보존 기간(기본 30일)이 지나면 없다). 거르기는 모두 함께. 키 원문은 없다. hasNext 면 cursor 로 다음 쪽. 권한 "
      + "audit.read.")
  public Map<String, Object> listMcpAccessLog(
      @ToolParam(required = false, description = "키 id(결과의 keyId)") String key,
      @ToolParam(required = false, description = "키 주인의 아이디(username)") String person,
      @ToolParam(required = false, description = "도구 이름") String tool,
      @ToolParam(required = false, description = "작업 종류 — 여럿이면 하나라도(쉼표 글 또는 배열)") List<String> operation,
      @ToolParam(required = false, description = "결과 OK · DENIED · ERROR — 여럿이면 하나라도") List<String> outcome,
      @ToolParam(required = false, description = "클라이언트 이름에 든 말") String client,
      @ToolParam(required = false, description = "프로젝트 key") String project,
      @ToolParam(required = false, description = "MCP 세션 id") String session,
      @ToolParam(required = false, description = "클라이언트 IP") String ip,
      @ToolParam(required = false, description = "이 시각부터 — " + TIME) String from,
      @ToolParam(required = false, description = "이 시각 전까지 — " + TIME) String to,
      @ToolParam(required = false, description = BEFORE) String before,
      @ToolParam(required = false, description = BEFORE_ID) String beforeId,
      @ToolParam(required = false, description = LIMIT) Integer limit,
      @ToolParam(required = false, description = WorkspaceAdminMcpTools.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return WorkspaceAdminMcpTools.run(() -> {
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.AUDIT_READ);
      McpAccessLogService.Filter filter = new McpAccessLogService.Filter(uuid(key, "key"), person(person), tool, operation,
          outcome, client, project, session, ip, instant(from, "from"), instant(to, "to"), instant(before, "before"),
          uuid(beforeId, "beforeId"));
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      page(out, McpAccessLogService.Scope.workspace(ws.workspaceId()), filter, limit(limit));
      return out;
    });
  }

  @Tool(name = "list_my_mcp_access_log", description = "키 주인 내 MCP 키 하나의 호출 기록 전부(워크스페이스가 없는 줄 — 연결 · 도구 목록 · "
      + "거절 — 과 모든 워크스페이스) — 최신순, 줄 모양은 list_mcp_access_log 와 같다. key 를 비우면 지금 이 호출의 키. 남의 키는 "
      + "MCP_KEY_NOT_FOUND. hasNext 면 cursor 로 다음 쪽. 워크스페이스 권한은 보지 않는다(내 키다).")
  public Map<String, Object> listMyMcpAccessLog(
      @ToolParam(required = false, description = "내 키의 id 나 keyPrefix(list_my_mcp_keys) — 비우면 지금 키") String key,
      @ToolParam(required = false, description = "도구 이름") String tool,
      @ToolParam(required = false, description = "작업 종류 — 여럿이면 하나라도") List<String> operation,
      @ToolParam(required = false, description = "결과 OK · DENIED · ERROR — 여럿이면 하나라도") List<String> outcome,
      @ToolParam(required = false, description = "클라이언트 이름에 든 말") String client,
      @ToolParam(required = false, description = "프로젝트 key") String project,
      @ToolParam(required = false, description = "MCP 세션 id") String session,
      @ToolParam(required = false, description = "이 시각부터 — " + TIME) String from,
      @ToolParam(required = false, description = "이 시각 전까지 — " + TIME) String to,
      @ToolParam(required = false, description = BEFORE) String before,
      @ToolParam(required = false, description = BEFORE_ID) String beforeId,
      @ToolParam(required = false, description = LIMIT) Integer limit,
      ToolContext toolContext) {
    return WorkspaceAdminMcpTools.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      CurrentUser me = WorkspaceAdminMcpTools.currentUser(users, p);
      McpApiKey mine = keys.requireMine(me, myKeyId(me, p, key));
      McpAccessLogService.Filter filter = new McpAccessLogService.Filter(null, null, tool, operation, outcome, client,
          project, session, null, instant(from, "from"), instant(to, "to"), instant(before, "before"),
          uuid(beforeId, "beforeId"));
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("key", mine.getKeyPrefix());
      page(out, McpAccessLogService.Scope.key(mine.getId()), filter, limit(limit));
      return out;
    });
  }

  // ── MCP 키 ─────────────────────────────────────────────────────────

  @Tool(name = "list_my_mcp_keys", description = "키 주인 내 MCP 키 — 줄마다 id · name · keyPrefix(앞부분 — 원문이 아니다) · status(ACTIVE · "
      + "EXPIRED) · createdAt · expiresAt · lastUsedAt · issuedIp · issuedUserAgent · expiredBy · expireReason · expireNote · callCount(호출 "
      + "수) · current(지금 이 호출의 키). 키 원문은 다시 볼 수 없고, 새 키는 웹(개인 설정 › 내 MCP 키)에서만 받는다.")
  public Map<String, Object> listMyMcpKeys(
      @ToolParam(required = false, description = KEY_STATUS) String status,
      ToolContext toolContext) {
    return WorkspaceAdminMcpTools.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      CurrentUser me = WorkspaceAdminMcpTools.currentUser(users, p);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("keys", keys.mine(me, status(status)).stream().map(k -> keyRow(k, p)).toList());
      return out;
    });
  }

  @Tool(name = "expire_my_mcp_key", description = "키 주인 내 MCP 키 하나를 지금 만료시킨다 — 되돌릴 수 없고 그 키로는 다음 호출부터 일할 수 "
      + "없다(지금 이 호출의 키면 이 연결도 끝난다). 키는 지우지 않는다. 남의 키는 MCP_KEY_NOT_FOUND(워크스페이스 관리자도 남의 키는 만료시키지 "
      + "못한다), 이미 만료면 MCP_KEY_ALREADY_EXPIRED. 이유를 적는다(감사에 남는다). 사용자가 만료시키라고 분명히 했을 때만 부른다.")
  public Map<String, Object> expireMyMcpKey(
      @ToolParam(description = "내 키의 id 나 keyPrefix(list_my_mcp_keys)") String key,
      @ToolParam(description = "만료시키는 이유(1~500자, 감사에 남는다)") String reason,
      ToolContext toolContext) {
    return WorkspaceAdminMcpTools.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      if (key == null || key.isBlank()) {
        throw ApiException.badRequest("INVALID_ARGUMENT", "만료시킬 키의 id 나 keyPrefix 를 넣으십시오.").with("field", "key");
      }
      CurrentUser me = WorkspaceAdminMcpTools.currentUser(users, p);
      UUID id = myKeyId(me, p, key);
      McpKeyService.KeyView done = keys.expire(me, id, WorkspaceAdminMcpTools.requireReason(reason), null,
          WorkspaceAdminMcpTools.VIA);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("key", keyRow(done, p));
      out.put("message", id.equals(p.keyId()) ? "지금 이 키를 만료시켰습니다 — 다음 호출부터 이 키로는 일할 수 없습니다."
          : "키를 만료시켰습니다.");
      return out;
    });
  }

  @Tool(name = "list_workspace_mcp_keys", description = "이 워크스페이스 멤버들의 MCP 키(만료된 것까지 발급 이력) — 보기만 한다(키는 주인의 다른 "
      + "워크스페이스에도 닿아 주인만 만료시킨다. Agent 를 막으려면 그 사람의 역할에서 mcp.key.issue.personal 을 뺀다). 줄마다 id · name · "
      + "keyPrefix · status · owner · createdAt · expiresAt · lastUsedAt · expiredBy · expireReason · expireNote. 권한 mcp.key.manage.")
  public Map<String, Object> listWorkspaceMcpKeys(
      @ToolParam(required = false, description = KEY_STATUS) String status,
      @ToolParam(required = false, description = "주인의 아이디(username)") String owner,
      @ToolParam(required = false, description = WorkspaceAdminMcpTools.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return WorkspaceAdminMcpTools.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MCP_KEY_MANAGE);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("keys", keys.forWorkspace(ws, status(status), person(owner)).stream().map(k -> keyRow(k, p)).toList());
      return out;
    });
  }

  // ── 공수 ───────────────────────────────────────────────────────────

  @Tool(name = "get_effort", description = "공수 집계 — 예상 공수 대비 실제 투입 공수(작업 시간 기록), 화면의 공수와 같다. 키 주인이 읽을 수 "
      + "있는 프로젝트의 기록만 든다(읽을 수 없는 프로젝트를 주면 PROJECT_NOT_FOUND). 결과: from · to · groupBy · rows(key · label · "
      + "project · issue · person · type · period · estimatedHours · actualHours · diffHours · ratio(실제÷예상 %) · issueCount(시간 "
      + "기록이 있는 일감 수) · logCount · registeredCount(같은 조건으로 그 기간에 등록된 일감 수 — 상태 상관없이, 사람은 등록한 사람, "
      + "일감으로 모으면 null) · statusCounts(등록 일감의 지금 상태별 수)) · total(같은 칸 + personCount) · removedLogs(지운 기록 수) · "
      + "projects · types · people · agentSessions(고를 수 있는 값). 틀린 조건은 INVALID_FILTER. 권한 workspace.read.")
  public Map<String, Object> getEffort(
      @ToolParam(required = false, description = "이날부터(yyyy-MM-dd, 포함)") String from,
      @ToolParam(required = false, description = "이날까지(yyyy-MM-dd, 포함)") String to,
      @ToolParam(required = false, description = "프로젝트 key — 여럿이면 하나라도(쉼표 글 또는 배열)") List<String> project,
      @ToolParam(required = false, description = "일한 사람의 아이디(username) 또는 me — 여럿이면 하나라도") List<String> person,
      @ToolParam(required = false, description = "일감 유형 key — 여럿이면 하나라도") List<String> type,
      @ToolParam(required = false, description = "모으는 기준 person · project(기본) · issue · type · day · week · month") String groupBy,
      @ToolParam(required = false, description = "일감의 에이전트 세션 이름(대소문자 무시) — 여럿이면 하나라도, none 은 세션이 빈 일감")
      List<String> agentSession,
      @ToolParam(required = false, description = WorkspaceAdminMcpTools.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return WorkspaceAdminMcpTools.run(() -> {
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.WORKSPACE_READ);
      List<String> people = null;
      if (person != null) {
        people = new ArrayList<>();
        for (String who : person) {
          if (who == null || who.isBlank()) {
            continue;
          }
          people.add("me".equalsIgnoreCase(who.trim()) ? "me" : person(who).toString());
        }
      }
      EffortService.Report report = effort.report(ws,
          EffortService.parse(ws.userId(), from, to, project, people, type, groupBy == null ? null : groupBy.trim(),
              agentSession));
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.putAll(json.convertValue(report, MAP));
      return out;
    });
  }

  // ── 값 ─────────────────────────────────────────────────────────────

  private void page(Map<String, Object> out, McpAccessLogService.Scope where, McpAccessLogService.Filter filter, int size) {
    List<McpAccessLogService.Entry> rows = logs.search(where, filter, size + 1);
    boolean more = rows.size() > size;
    List<McpAccessLogService.Entry> page = more ? rows.subList(0, size) : rows;
    out.put("items", page.stream().map(this::accessRow).toList());
    out.put("hasNext", more);
    if (more) {
      McpAccessLogService.Entry last = page.get(page.size() - 1);
      out.put("cursor", cursor(last.occurredAt(), last.id()));
    }
  }

  private Map<String, Object> accessRow(McpAccessLogService.Entry e) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("id", e.id());
    m.put("occurredAt", McpTime.format(e.occurredAt()));
    m.put("durationMs", e.durationMs());
    m.put("keyId", e.keyId());
    m.put("keyPrefix", e.keyPrefix());
    m.put("keyName", e.keyName());
    m.put("owner", e.ownerName());
    m.put("entry", e.entry());
    m.put("workspace", e.workspaceSlug());
    m.put("mcpMethod", e.mcpMethod());
    m.put("tool", e.tool());
    m.put("operation", e.operation());
    m.put("projectKey", e.projectKey());
    m.put("issueNumber", e.issueNumber());
    m.put("targetRef", e.targetRef());
    m.put("arguments", parsed(e.arguments()));
    m.put("outcome", e.outcome());
    m.put("httpStatus", e.httpStatus());
    m.put("errorCode", e.errorCode());
    m.put("clientName", e.clientName());
    m.put("clientVersion", e.clientVersion());
    m.put("sessionId", e.sessionId());
    m.put("userAgent", e.userAgent());
    m.put("ip", e.ip());
    m.put("searchText", e.searchText());
    return m;
  }

  /** 키 한 줄 — {@code KeyView} 에는 원문 · 해시가 없다. 지금 호출의 키면 {@code current} */
  private Map<String, Object> keyRow(McpKeyService.KeyView k, McpKeyPrincipal p) {
    Map<String, Object> m = json.convertValue(k, MAP);
    m.put("current", k.id().equals(p.keyId()));
    return m;
  }

  /** 내 키의 id — id 나 표시 앞부분(대소문자 없이)으로, 비우면 지금 키. 내 키가 아니면 404 {@code MCP_KEY_NOT_FOUND} */
  private UUID myKeyId(CurrentUser me, McpKeyPrincipal p, String key) {
    if (key == null || key.isBlank()) {
      return p.keyId();
    }
    String v = key.trim();
    return keys.mine(me, null).stream()
        .filter(k -> k.id().toString().equalsIgnoreCase(v) || (k.keyPrefix() != null && k.keyPrefix().equalsIgnoreCase(v)))
        .findFirst().map(McpKeyService.KeyView::id)
        .orElseThrow(() -> ApiException.notFound("MCP_KEY_NOT_FOUND", "MCP 키를 찾을 수 없습니다."));
  }

  /** 사람 조건 — 아이디로. 없는 아이디는 아무 줄도 맞지 않는 값(계정이 있는지 알리지 않는다) */
  private UUID person(String username) {
    if (username == null || username.isBlank()) {
      return null;
    }
    return users.findByUsernameIgnoreCase(username.trim()).map(UserProfile::getId).orElse(NOBODY);
  }

  private static Map<String, Object> cursor(Instant at, UUID id) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("before", at.toString());
    m.put("beforeId", id.toString());
    return m;
  }

  /** 감사 details · 접근 기록 arguments 는 JSON 글자 — 풀어서 싣고, 못 풀면 글 그대로 */
  private Object parsed(String text) {
    if (text == null || text.isBlank()) {
      return null;
    }
    try {
      return raw.readValue(text, Object.class);
    } catch (RuntimeException e) {
      return text;
    }
  }

  private static String status(String status) {
    return status == null || status.isBlank() ? null : status.trim().toUpperCase(java.util.Locale.ROOT);
  }

  private static int limit(Integer limit) {
    if (limit == null) {
      return 30;
    }
    if (limit < 1 || limit > 100) {
      throw ApiException.badRequest("INVALID_ARGUMENT", "limit 은 1~100 입니다.").with("field", "limit");
    }
    return limit;
  }

  private static String blank(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  private static UUID uuid(String value, String field) {
    if (value == null || value.isBlank()) {
      return null;
    }
    try {
      return UUID.fromString(value.trim());
    } catch (IllegalArgumentException e) {
      throw ApiException.badRequest("INVALID_ARGUMENT", field + " 는 id(UUID)입니다: " + value).with("field", field);
    }
  }

  /** ISO 시각(오프셋 · Z) 또는 날짜(한국 시간 그날 0시) */
  static Instant instant(String value, String field) {
    if (value == null || value.isBlank()) {
      return null;
    }
    String v = value.trim();
    try {
      return OffsetDateTime.parse(v).toInstant();
    } catch (DateTimeParseException e) {
      // 다음 꼴로
    }
    try {
      return LocalDate.parse(v).atStartOfDay(McpTime.SEOUL).toInstant();
    } catch (DateTimeParseException e) {
      throw ApiException.badRequest("INVALID_ARGUMENT", field + " 는 ISO 시각이나 yyyy-MM-dd 날짜입니다: " + value)
          .with("field", field);
    }
  }
}
