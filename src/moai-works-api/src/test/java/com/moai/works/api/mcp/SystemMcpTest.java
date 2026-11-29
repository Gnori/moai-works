package com.moai.works.api.mcp;

import static com.jayway.jsonpath.JsonPath.read;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.moai.works.api.mcplog.McpOperation;
import com.moai.works.api.support.ApiTest;
import com.moai.works.api.support.McpTestClient;
import com.moai.works.api.support.TestApi;
import com.moai.works.api.support.TestUser;

/**
 * 시스템 관리 MCP 입구 (2026-11-29 ADR-031, 일감 #418) — 시스템 관리자도 자기 MCP 키를 받고, 그 키는 시스템 관리 입구 {@code /mcp/system} 에서만
 * 일한다. 시스템 관리 입구는 지금 시스템 관리자인 키만 받는다. 도구는 시스템 관리 화면과 같은 서비스 · 규칙이고 감사에는 via MCP.
 */
@ApiTest
class SystemMcpTest {

  private static final String INITIALIZE = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{"
      + "\"protocolVersion\":\"2025-06-18\",\"capabilities\":{},\"clientInfo\":{\"name\":\"test\",\"version\":\"1\"}}}";

  @Autowired
  TestApi api;
  @Autowired
  MockMvc mvc;
  @Autowired
  JdbcTemplate jdbc;

  private String key(TestUser who) throws Exception {
    return TestApi.read(api.post(who, "/me/mcp-keys", Map.of("name", "시스템 키")).andExpect(status().isCreated()), "$.key");
  }

  private ResultActions connect(String path, String token) throws Exception {
    return mvc.perform(post(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
        .accept(MediaType.APPLICATION_JSON, MediaType.TEXT_EVENT_STREAM).contentType(MediaType.APPLICATION_JSON)
        .content(INITIALIZE));
  }

  private static Map<String, Object> args(Object... kv) {
    Map<String, Object> m = new HashMap<>();
    for (int i = 0; i < kv.length; i += 2) {
      m.put((String) kv[i], kv[i + 1]);
    }
    return m;
  }

  private static String code(String result) {
    return read(result, "$.error.code");
  }

  /** 대상의 마지막 감사 줄의 details(JSON 글) */
  private String audit(String action, UUID target) {
    return jdbc.queryForObject("SELECT details::text FROM audit_log WHERE action = ? AND target_id = ? "
        + "ORDER BY occurred_at DESC, id DESC LIMIT 1", String.class, action, target.toString());
  }

  private UUID workspaceId(String slug) {
    return jdbc.queryForObject("SELECT id FROM workspace WHERE slug = ?", UUID.class, slug);
  }

  @Test
  void 시스템_관리자가_자기_키를_받고_보고_만료시킨다() throws Exception {
    TestUser sysadmin = api.user("sysadmin", "system-admin");
    String body = api.post(sysadmin, "/me/mcp-keys", Map.of("name", "시스템 Agent")).andExpect(status().isCreated())
        .andReturn().getResponse().getContentAsString();
    String id = read(body, "$.view.id");
    assertThat((String) read(body, "$.key")).startsWith("mai-wks-");
    api.get(sysadmin, "/me/mcp-keys").andExpect(status().isOk()).andExpect(jsonPath("$[0].id").value(id))
        .andExpect(jsonPath("$[0].mine").value(true));
    // 감사에 시스템 관리 입구의 키라고
    assertThat(audit("mcp.key.issue", UUID.fromString(id))).contains("SYSTEM");
    // 자기 키의 접근 기록도 본다(시스템 관리 입구의 줄은 워크스페이스가 없다)
    connect(McpTestClient.SYSTEM, read(body, "$.key")).andExpect(status().isOk());
    api.get(sysadmin, "/me/mcp-keys/{id}/access-log", id).andExpect(status().isOk())
        .andExpect(jsonPath("$[0].entry").value("SYSTEM"));
    api.post(sysadmin, "/me/mcp-keys/{id}/expire", Map.of("note", "시험 끝"), id).andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("EXPIRED"));
    connect(McpTestClient.SYSTEM, read(body, "$.key")).andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("MCP_KEY_EXPIRED"));
  }

  @Test
  void 시스템_관리자의_키는_시스템_입구에서만_보통_키는_시스템_입구에서_안_된다() throws Exception {
    TestUser sysadmin = api.user("sysadmin", "system-admin");
    String systemKey = key(sysadmin);
    for (String entry : List.of(McpTestClient.ISSUE, McpTestClient.PROJECT, McpTestClient.ADMIN)) {
      connect(entry, systemKey).andExpect(status().isForbidden())
          .andExpect(jsonPath("$.code").value("SYSTEM_ADMIN_KEY_SYSTEM_ONLY"));
    }
    connect(McpTestClient.SYSTEM, systemKey).andExpect(status().isOk());

    TestUser person = api.user("person");
    String personKey = key(person);
    connect(McpTestClient.SYSTEM, personKey).andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("SYSTEM_ADMIN_REQUIRED"));
    connect(McpTestClient.ISSUE, personKey).andExpect(status().isOk());

    // 입구의 도구 — 시스템 관리만, 일감 · 프로젝트 도구는 없다
    McpTestClient system = new McpTestClient(mvc, systemKey, McpTestClient.SYSTEM);
    assertThat(system.tools()).contains("get_signup_policy", "update_signup_policy", "list_accounts", "approve_account",
        "reject_account", "suspend_account", "resume_account", "set_team_workspace_limit", "list_workspaces",
        "suspend_workspace", "resume_workspace", "get_workspace_deletion_preview", "delete_workspace", "list_skills",
        "get_skill", "list_skill_revisions", "create_skill", "update_skill", "delete_skill", "undelete_skill",
        "restore_skill_revision", "import_skill", "list_my_mcp_keys", "expire_my_mcp_key")
        .doesNotContain("create_issue", "list_projects", "create_project");
    // 연결 안내는 이 서버의 것
    assertThat(system.initializeResult().getResponse().getContentAsString()).contains("moai-works-system-admin");
  }

  @Test
  void 역할을_거두면_다음_호출부터_막힌다() throws Exception {
    TestUser sysadmin = api.user("sysadmin", "system-admin");
    String k = key(sysadmin);
    McpTestClient system = new McpTestClient(mvc, k, McpTestClient.SYSTEM);
    assertThat((Integer) read(system.call("get_signup_policy", Map.of()), "$.policy.rateLimitPerIpHour")).isPositive();

    // Keycloak 에서 역할을 거둔 뒤의 첫 요청이 사본을 맞춘다
    TestUser demoted = new TestUser(sysadmin.id(), sysadmin.username(), sysadmin.email(), sysadmin.displayName(), List.of());
    api.get(demoted, "/me").andExpect(status().isOk());
    connect(McpTestClient.SYSTEM, k).andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("SYSTEM_ADMIN_REQUIRED"));
    mvc.perform(post(McpTestClient.SYSTEM).header(HttpHeaders.AUTHORIZATION, "Bearer " + k)
            .accept(MediaType.APPLICATION_JSON, MediaType.TEXT_EVENT_STREAM).contentType(MediaType.APPLICATION_JSON)
            .content("{\"jsonrpc\":\"2.0\",\"id\":5,\"method\":\"tools/call\",\"params\":{\"name\":\"get_signup_policy\","
                + "\"arguments\":{}}}"))
        .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("SYSTEM_ADMIN_REQUIRED"));
  }

  @Test
  void 가입_정책을_보고_고친다() throws Exception {
    TestUser sysadmin = api.user("sysadmin", "system-admin");
    McpTestClient system = new McpTestClient(mvc, key(sysadmin), McpTestClient.SYSTEM);
    String before = system.call("get_signup_policy", Map.of());
    int rate = read(before, "$.policy.rateLimitPerIpHour");
    // 빈 목록은 결과에 싣지 않는다(McpResults) — 없으면 누구나
    List<String> domains = before.contains("allowedEmailDomains") ? read(before, "$.policy.allowedEmailDomains") : List.of();
    try {
      String changed = system.call("update_signup_policy", args("rateLimitPerIpHour", rate + 1,
          "allowedEmailDomains", List.of("Example.COM")));
      assertThat((Integer) read(changed, "$.policy.rateLimitPerIpHour")).isEqualTo(rate + 1);
      assertThat((List<String>) read(changed, "$.policy.allowedEmailDomains")).containsExactly("example.com");
      assertThat((List<String>) read(changed, "$.changed")).contains("rateLimitPerIpHour", "allowedEmailDomains");
      // 화면과 같은 검사
      String bad = system.call("update_signup_policy", args("rateLimitPerIpHour", 0));
      assertThat(code(bad)).isEqualTo("INVALID_ARGUMENT");
      assertThat((String) read(bad, "$.error.field")).isEqualTo("rateLimitPerIpHour");
      assertThat(code(system.call("update_signup_policy", args("allowedEmailDomains", List.of("not a domain")))))
          .isEqualTo("INVALID_ARGUMENT");
      assertThat(jdbc.queryForObject("SELECT details::text FROM audit_log WHERE action = 'platform.signup_policy.update' "
          + "AND actor_id = ? ORDER BY occurred_at DESC LIMIT 1", String.class, sysadmin.id())).contains("MCP");
    } finally {
      // 같이 쓰는 시험 DB — 정책을 되돌린다(다른 시험의 가입에 닿지 않게)
      system.call("update_signup_policy", args("rateLimitPerIpHour", rate, "allowedEmailDomains", domains));
    }
  }

  @Test
  void 계정을_승인하고_정지하고_다시_쓰게_하고_팀_워크스페이스_수를_정한다() throws Exception {
    TestUser sysadmin = api.user("sysadmin", "system-admin");
    McpTestClient system = new McpTestClient(mvc, key(sysadmin), McpTestClient.SYSTEM);
    TestUser person = api.user("person");

    // 승인 대기 계정(가입 정책이 승인을 요구할 때의 상태)
    TestUser waiting = api.user("waiting");
    jdbc.update("UPDATE user_profile SET account_status = 'PENDING_APPROVAL' WHERE id = ?", waiting.id());
    assertThat((List<String>) read(system.call("list_accounts", args("status", "PENDING_APPROVAL")), "$.accounts[*].username"))
        .contains(waiting.username());
    String approved = system.call("approve_account", args("account", waiting.username()));
    assertThat((String) read(approved, "$.account.status")).isEqualTo("ACTIVE");
    assertThat(code(system.call("approve_account", args("account", waiting.id().toString())))).isEqualTo("INVALID_STATE");
    assertThat(audit("account.approve", waiting.id())).contains("MCP");

    TestUser rejected = api.user("rejected");
    jdbc.update("UPDATE user_profile SET account_status = 'PENDING_APPROVAL' WHERE id = ?", rejected.id());
    assertThat((String) read(system.call("reject_account", args("account", rejected.username(), "reason", "모르는 사람")),
        "$.account.status")).isEqualTo("REJECTED");
    assertThat(audit("account.reject", rejected.id())).contains("MCP", "모르는 사람");

    // 정지는 이유 필수 · 자기 계정은 안 된다
    assertThat(code(system.call("suspend_account", args("account", person.username(), "reason", " ")))).isEqualTo("REASON_REQUIRED");
    assertThat(code(system.call("suspend_account", args("account", sysadmin.username(), "reason", "x")))).isEqualTo("SELF_SUSPEND");
    assertThat(code(system.call("suspend_account", args("account", "nobody-at-all", "reason", "x")))).isEqualTo("ACCOUNT_NOT_FOUND");
    String suspended = system.call("suspend_account", args("account", person.username(), "reason", "규칙 위반"));
    assertThat((String) read(suspended, "$.account.status")).isEqualTo("SUSPENDED");
    assertThat(audit("account.suspend", person.id())).contains("MCP", "규칙 위반");
    api.get(person, "/me").andExpect(status().isForbidden());
    assertThat((String) read(system.call("resume_account", args("account", person.username())), "$.account.status"))
        .isEqualTo("ACTIVE");
    assertThat(audit("account.resume", person.id())).contains("MCP");

    String limited = system.call("set_team_workspace_limit", args("account", person.username(), "limit", 3));
    assertThat((Integer) read(limited, "$.account.teamWorkspaceLimit")).isEqualTo(3);
    assertThat(code(system.call("set_team_workspace_limit", args("account", sysadmin.username(), "limit", 1))))
        .isEqualTo("SYSTEM_ADMIN_ACCOUNT");
    assertThat(code(system.call("set_team_workspace_limit", args("account", person.username(), "limit", 101))))
        .isEqualTo("INVALID_ARGUMENT");
    assertThat(audit("account.team_workspace_limit", person.id())).contains("MCP");
  }

  @Test
  void 워크스페이스를_사용_중지하고_다시_쓰게_하고_지운다() throws Exception {
    TestUser sysadmin = api.user("sysadmin", "system-admin");
    McpTestClient system = new McpTestClient(mvc, key(sysadmin), McpTestClient.SYSTEM);
    TestUser owner = api.user("owner");
    String ws = api.teamWorkspace(owner, "시스템 관리 시험");
    UUID wsId = workspaceId(ws);

    assertThat((List<String>) read(system.call("list_workspaces", args("query", ws)), "$.workspaces[*].slug")).containsExactly(ws);
    assertThat(code(system.call("suspend_workspace", args("workspace", ws)))).isEqualTo("INVALID_ARGUMENT");
    assertThat(code(system.call("suspend_workspace", args("workspace", api.personalWorkspace(owner), "reason", "x"))))
        .isEqualTo("PERSONAL_WORKSPACE");
    // 지우기는 사용 중지한 뒤에만
    assertThat(code(system.call("delete_workspace", args("workspace", ws, "confirm", ws, "reason", "정리"))))
        .isEqualTo("WORKSPACE_NOT_SUSPENDED");
    String suspended = system.call("suspend_workspace", args("workspace", ws, "reason", "요금 미납"));
    assertThat((String) read(suspended, "$.workspace.status")).isEqualTo("SUSPENDED");
    assertThat(audit("admin.workspace.suspend", wsId)).contains("MCP", "요금 미납");
    api.get(owner, "/workspaces/{ws}", ws).andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("WORKSPACE_SUSPENDED"));
    assertThat((String) read(system.call("resume_workspace", args("workspace", ws)), "$.workspace.status")).isEqualTo("ACTIVE");
    assertThat(audit("admin.workspace.resume", wsId)).contains("MCP");

    system.call("suspend_workspace", args("workspace", ws, "reason", "닫음"));
    String preview = system.call("get_workspace_deletion_preview", args("workspace", ws));
    assertThat((Integer) read(preview, "$.members")).isEqualTo(1);
    assertThat((String) read(preview, "$.status")).isEqualTo("SUSPENDED");
    assertThat(code(system.call("delete_workspace", args("workspace", ws, "confirm", ws + "x", "reason", "정리"))))
        .isEqualTo("CONFIRM_MISMATCH");
    assertThat(code(system.call("delete_workspace", args("workspace", ws, "confirm", ws, "reason", ""))))
        .isEqualTo("REASON_REQUIRED");
    String deleted = system.call("delete_workspace", args("workspace", ws, "confirm", ws, "reason", "끝난 팀"));
    assertThat((String) read(deleted, "$.status")).isEqualTo("DELETED");
    assertThat(audit("admin.workspace.delete", wsId)).contains("MCP", "끝난 팀");
    assertThat(code(system.call("resume_workspace", args("workspace", ws)))).isEqualTo("WORKSPACE_NOT_FOUND");
  }

  @Test
  void 스킬을_만들고_고치고_되돌리고_지우고_되살리고_가져온다() throws Exception {
    TestUser sysadmin = api.user("sysadmin", "system-admin");
    McpTestClient system = new McpTestClient(mvc, key(sysadmin), McpTestClient.SYSTEM);
    String name = "sys-mcp-" + UUID.randomUUID().toString().substring(0, 8);

    String created = system.call("create_skill", args("name", name, "description", "시험 스킬", "body", "# 첫 본문\n"));
    assertThat((Integer) read(created, "$.skill.revisionNo")).isEqualTo(1);
    String got = system.call("get_skill", args("name", name));
    assertThat((String) read(got, "$.body")).contains("첫 본문");

    assertThat(code(system.call("update_skill", args("name", name, "baseRevisionNo", 1, "changeNote", "", "body", "# 둘\n"))))
        .isEqualTo("CHANGE_NOTE_REQUIRED");
    String updated = system.call("update_skill", args("name", name, "baseRevisionNo", 1, "changeNote", "본문을 바꿈",
        "body", "# 두 번째 본문\n"));
    assertThat((Integer) read(updated, "$.skill.revisionNo")).isEqualTo(2);
    assertThat((String) read(updated, "$.skill.description")).isEqualTo("시험 스킬");
    assertThat(code(system.call("update_skill", args("name", name, "baseRevisionNo", 1, "changeNote", "낡은 리비전으로",
        "body", "# 셋\n")))).isEqualTo("SKILL_CHANGED");

    String revisions = system.call("list_skill_revisions", args("name", name));
    assertThat((List<Integer>) read(revisions, "$.revisions[*].no")).containsExactly(2, 1);
    assertThat((String) read(revisions, "$.revisions[0].via")).isEqualTo("MCP");
    assertThat((String) read(system.call("get_skill", args("name", name, "revision", 1)), "$.body")).contains("첫 본문");

    String restored = system.call("restore_skill_revision", args("name", name, "revision", 1, "baseRevisionNo", 2,
        "changeNote", "처음으로 되돌림"));
    assertThat((Integer) read(restored, "$.skill.revisionNo")).isEqualTo(3);

    assertThat(code(system.call("delete_skill", args("name", name)))).isEqualTo("INVALID_ARGUMENT");
    String deleted = system.call("delete_skill", args("name", name, "reason", "안 씀"));
    assertThat((Boolean) read(deleted, "$.skill.deleted")).isTrue();
    // 지운 것은 일감 입구에서 숨고, 시스템 관리에서는 includeDeleted 로 본다
    assertThat((List<String>) read(system.call("list_skills", Map.of()), "$.skills[*].name")).doesNotContain(name);
    assertThat((List<String>) read(system.call("list_skills", args("includeDeleted", true)), "$.skills[*].name")).contains(name);
    assertThat(code(system.call("import_skill", args("content", "---\nname: " + name + "\ndescription: 다시\n---\n\n# 본문\n",
        "changeNote", "파일에서 가져옴", "baseRevisionNo", 3)))).isEqualTo("SKILL_DELETED");
    system.call("undelete_skill", args("name", name));

    String imported = system.call("import_skill", args("content", "---\nname: " + name + "\ndescription: 가져온 설명\n---\n\n# 가져온 본문\n",
        "changeNote", "파일로 가져옴", "baseRevisionNo", 3));
    assertThat((Integer) read(imported, "$.skill.revisionNo")).isEqualTo(4);
    assertThat((Map<String, Object>) read(imported, "$")).doesNotContainKey("created");

    UUID skillId = jdbc.queryForObject("SELECT id FROM skill WHERE name = ?", UUID.class, name);
    assertThat(audit("admin.skill.create", skillId)).contains("MCP");
    assertThat(audit("admin.skill.update", skillId)).contains("MCP");
    assertThat(audit("admin.skill.restore", skillId)).contains("MCP");
    assertThat(audit("admin.skill.delete", skillId)).contains("MCP", "안 씀");
    assertThat(audit("admin.skill.undelete", skillId)).contains("MCP");
  }

  @Test
  void 내_키를_보고_만료시킨다() throws Exception {
    TestUser sysadmin = api.user("sysadmin", "system-admin");
    String first = key(sysadmin);
    String second = key(sysadmin);
    McpTestClient system = new McpTestClient(mvc, first, McpTestClient.SYSTEM);
    String list = system.call("list_my_mcp_keys", Map.of());
    assertThat((List<String>) read(list, "$.keys[*].status")).containsOnly("ACTIVE").hasSize(2);
    assertThat((List<Boolean>) read(list, "$.keys[?(@.current == true)].current")).hasSize(1);
    List<String> prefixes = read(list, "$.keys[*].keyPrefix");
    List<String> current = read(list, "$.keys[?(@.current == true)].keyPrefix");
    String prefix = prefixes.stream().filter(p -> !current.contains(p)).findFirst().orElseThrow();
    String expired = system.call("expire_my_mcp_key", args("key", prefix, "note", "안 씀"));
    assertThat((String) read(expired, "$.key.status")).isEqualTo("EXPIRED");
    connect(McpTestClient.SYSTEM, second).andExpect(status().isUnauthorized());
    assertThat(code(system.call("expire_my_mcp_key", args("key", UUID.randomUUID().toString())))).isEqualTo("MCP_KEY_NOT_FOUND");
  }

  @Test
  void 상태를_옮기는_도구는_고치기로_가져오기는_만들기로_접근_기록에() {
    for (String tool : List.of("approve_account", "reject_account", "suspend_account", "resume_account", "suspend_workspace",
        "resume_workspace", "undelete_skill", "restore_skill_revision", "set_team_workspace_limit")) {
      assertThat(McpOperation.ofTool(tool)).as(tool).isEqualTo(McpOperation.UPDATE);
    }
    // 키 만료는 그 키를 쓸 수 없게 한다 — 워크스페이스 관리 입구와 같이 지우기(합칠 때 맞춤)
    assertThat(McpOperation.ofTool("expire_my_mcp_key")).isEqualTo(McpOperation.DELETE);
    assertThat(McpOperation.ofTool("import_skill")).isEqualTo(McpOperation.CREATE);
    assertThat(McpOperation.ofTool("delete_workspace")).isEqualTo(McpOperation.DELETE);
    assertThat(McpOperation.ofTool("get_workspace_deletion_preview")).isEqualTo(McpOperation.READ);
  }
}
