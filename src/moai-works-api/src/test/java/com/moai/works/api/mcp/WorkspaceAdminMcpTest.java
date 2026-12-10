package com.moai.works.api.mcp;

import static com.jayway.jsonpath.JsonPath.read;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import com.moai.works.api.mcplog.McpOperation;
import com.moai.works.api.support.ApiTest;
import com.moai.works.api.support.McpTestClient;
import com.moai.works.api.support.RecordingMailer;
import com.moai.works.api.support.TestApi;
import com.moai.works.api.support.TestUser;

/**
 * 워크스페이스 관리 MCP 도구 (2026-11-29, 일감 #417) — 워크스페이스 관리 입구에서 키 주인이 화면의 워크스페이스 관리에서 할 수 있는 일을 한다:
 * 설정 · 역할과 권한 · 멤버 · 초대 · 가입 신청 · 나가기 · 감사 · MCP 접근 기록 · MCP 키 보기와 내 키 만료 · 공수. 권한 · 권한 상승 방지는 REST 와
 * 같고, 감사에는 via MCP. 키 발급 도구는 없고, 키 결과에 원문 · 해시가 없다.
 */
@ApiTest
class WorkspaceAdminMcpTest {

  @Autowired
  TestApi api;
  @Autowired
  MockMvc mvc;
  @Autowired
  JdbcTemplate jdbc;
  @Autowired
  RecordingMailer mailer;

  private record Space(String ws, TestUser owner, TestUser admin, TestUser curator, TestUser member) {
  }

  private Space space() throws Exception {
    TestUser owner = api.user("owner");
    String ws = api.teamWorkspace(owner, "워크스페이스 관리");
    TestUser admin = api.user("admin");
    TestUser curator = api.user("curator");
    TestUser member = api.user("member");
    api.join(ws, owner, admin, "admin");
    api.join(ws, owner, curator, "curator");
    api.join(ws, owner, member, "member");
    return new Space(ws, owner, admin, curator, member);
  }

  private String key(TestUser who) throws Exception {
    return TestApi.read(api.post(who, "/me/mcp-keys", Map.of("name", "관리 키")).andExpect(status().isCreated()), "$.key");
  }

  private McpTestClient mcp(TestUser who) throws Exception {
    return new McpTestClient(mvc, key(who), McpTestClient.ADMIN);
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

  @Test
  void 워크스페이스_관리_입구에만_있고_키_발급_도구는_없다() throws Exception {
    Space s = space();
    String k = key(s.owner());
    List<String> admin = new McpTestClient(mvc, k, McpTestClient.ADMIN).tools();
    assertThat(admin).contains("list_workspaces", "list_projects", "get_workspace", "update_workspace", "list_permissions",
        "list_roles", "create_role", "update_role", "delete_role", "list_members", "set_member_roles", "remove_member",
        "leave_workspace", "list_invitations", "create_invitation", "cancel_invitation", "list_join_requests",
        "approve_join_request", "reject_join_request", "list_audit", "list_mcp_access_log", "list_my_mcp_access_log",
        "list_my_mcp_keys", "expire_my_mcp_key", "list_workspace_mcp_keys", "get_effort");
    assertThat(admin).noneMatch(t -> t.contains("key") && (t.startsWith("create_") || t.startsWith("issue_")));
    assertThat(new McpTestClient(mvc, k).tools()).doesNotContain("list_members", "set_member_roles", "list_audit");
    assertThat(new McpTestClient(mvc, k, McpTestClient.PROJECT).tools()).doesNotContain("update_workspace", "create_role");
  }

  @Test
  void 설정을_보고_준_것만_고친다() throws Exception {
    Space s = space();
    McpTestClient owner = mcp(s.owner());
    String got = owner.call("get_workspace", args("workspace", s.ws()));
    assertThat((String) read(got, "$.workspace.slug")).isEqualTo(s.ws());
    assertThat((List<String>) read(got, "$.workspace.myPermissions")).contains("workspace.settings.manage");
    assertThat((Map<String, Object>) read(got, "$.workspace")).doesNotContainKey("id");

    String updated = owner.call("update_workspace", args("name", "새 이름", "joinPolicy", "AUTO",
        "allowedJoinDomains", List.of("example.com"), "workspace", s.ws()));
    assertThat((String) read(updated, "$.workspace.name")).isEqualTo("새 이름");
    assertThat((String) read(updated, "$.workspace.joinPolicy")).isEqualTo("AUTO");
    assertThat((String) read(updated, "$.workspace.visibility")).isEqualTo("PUBLIC");
    assertThat((List<String>) read(updated, "$.workspace.allowedJoinDomains")).containsExactly("example.com");
    assertThat(code(owner.call("update_workspace", args("visibility", "SECRET", "workspace", s.ws()))))
        .isEqualTo("INVALID_ARGUMENT");
    assertThat(code(owner.call("update_workspace", args("defaultRoleKey", "owner", "workspace", s.ws()))))
        .isEqualTo("INVALID_DEFAULT_ROLE");
    // 개인 워크스페이스는 공개할 수 없다 — REST 와 같은 code
    assertThat(code(owner.call("update_workspace", args("visibility", "PUBLIC", "workspace",
        api.personalWorkspace(s.owner()))))).isEqualTo("INVALID_REQUEST");

    // 권한은 웹과 같다 — 큐레이터는 설정을 고치지 못한다
    assertThat(code(mcp(s.curator()).call("update_workspace", args("name", "x", "workspace", s.ws()))))
        .isEqualTo("PERMISSION_REQUIRED");
    api.get(s.owner(), "/workspaces/{ws}", s.ws()).andExpect(jsonPath("$.name").value("새 이름"));
    api.get(s.owner(), "/workspaces/{ws}/audit?action=workspace.settings.update", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.containsString("MCP")));
  }

  @Test
  void 역할을_만들고_고치고_지운다_권한_상승은_막힌다() throws Exception {
    Space s = space();
    McpTestClient owner = mcp(s.owner());
    String catalog = owner.call("list_permissions", args("workspace", s.ws()));
    assertThat((List<String>) read(catalog, "$.permissions[?(@.mine == true)].code")).contains("workspace.delete");
    assertThat((List<String>) read(catalog, "$.builtinRoles[*].key")).containsExactly("owner", "admin", "curator", "member");

    String created = owner.call("create_role", args("name", "검토자", "permissions", List.of("workspace.read", "issue.read"),
        "workspace", s.ws()));
    String roleKey = read(created, "$.role.key");
    assertThat(roleKey).startsWith("custom-");
    String updated = owner.call("update_role", args("role", roleKey, "description", "읽기만", "workspace", s.ws()));
    assertThat((String) read(updated, "$.role.name")).isEqualTo("검토자");
    assertThat((List<String>) read(updated, "$.role.permissions")).containsExactly("issue.read", "workspace.read");
    assertThat((List<String>) read(owner.call("list_roles", args("workspace", s.ws())), "$.roles[*].key")).contains(roleKey);
    assertThat(code(owner.call("update_role", args("role", "admin", "name", "x", "workspace", s.ws()))))
        .isEqualTo("BUILTIN_ROLE");
    assertThat(code(owner.call("create_role", args("name", "x", "permissions", List.of("no.such"), "workspace", s.ws()))))
        .isEqualTo("UNKNOWN_PERMISSION");

    // 관리자도 소유자 전용 코드는 넣을 수 없다
    assertThat(code(mcp(s.admin()).call("create_role", args("name", "x", "permissions", List.of("workspace.delete"),
        "workspace", s.ws())))).isEqualTo("OWNER_ONLY_PERMISSION");
    // 역할 관리만 받은 사람은 자기에게 없는 권한을 넣지 못하고, 더 큰 역할을 고치지 못한다
    String managerRole = api.customRole(s.ws(), s.owner(), "역할 관리",
        Set.of("workspace.read", "member.read", "role.manage", "mcp.key.issue.personal"));
    TestUser manager = api.user("manager");
    api.join(s.ws(), s.owner(), manager, managerRole);
    McpTestClient m = mcp(manager);
    assertThat(code(m.call("create_role", args("name", "x", "permissions", List.of("issue.delete"), "workspace", s.ws()))))
        .isEqualTo("ESCALATION_DENIED");
    assertThat(code(m.call("update_role", args("role", roleKey, "name", "줄임", "workspace", s.ws()))))
        .isEqualTo("ESCALATION_DENIED");
    assertThat((String) read(m.call("create_role", args("name", "보기", "permissions", List.of("workspace.read"),
        "workspace", s.ws())), "$.role.name")).isEqualTo("보기");
    // 큐레이터는 역할을 다루지 못한다
    assertThat(code(mcp(s.curator()).call("create_role", args("name", "x", "permissions", List.of("workspace.read"),
        "workspace", s.ws())))).isEqualTo("PERMISSION_REQUIRED");

    // 지우기 — 이유 필수, 쓰는 역할은 못 지운다
    assertThat(code(owner.call("delete_role", args("role", roleKey, "reason", " ", "workspace", s.ws()))))
        .isEqualTo("REASON_REQUIRED");
    assertThat(code(owner.call("delete_role", args("role", managerRole, "reason", "정리", "workspace", s.ws()))))
        .isEqualTo("ROLE_IN_USE");
    assertThat((Boolean) read(owner.call("delete_role", args("role", roleKey, "reason", "안 씀", "workspace", s.ws())),
        "$.deleted")).isTrue();

    api.get(s.owner(), "/workspaces/{ws}/audit?action=role.create", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.containsString("MCP")));
    api.get(s.owner(), "/workspaces/{ws}/audit?action=role.delete", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.allOf(Matchers.containsString("MCP"), Matchers.containsString("안 씀"))));
  }

  @Test
  void 멤버_역할을_바꾸고_내보낸다_소유자는_소유자만() throws Exception {
    Space s = space();
    McpTestClient owner = mcp(s.owner());
    String members = owner.call("list_members", args("workspace", s.ws()));
    assertThat((List<String>) read(members, "$.members[*].username")).contains(s.owner().username(), s.member().username());
    assertThat(members).doesNotContain("userId");

    String set = owner.call("set_member_roles", args("username", s.member().username(), "roles", List.of("curator"),
        "workspace", s.ws()));
    assertThat((List<String>) read(set, "$.roles")).containsExactly("curator");
    api.get(s.member(), "/me/notifications").andExpect(jsonPath("$.items[0].params.via").value("MCP"));
    assertThat(code(owner.call("set_member_roles", args("username", "nobody-here", "roles", List.of("member"),
        "workspace", s.ws())))).isEqualTo("MEMBER_NOT_FOUND");
    assertThat(code(owner.call("set_member_roles", args("username", s.member().username(), "roles", List.of(),
        "workspace", s.ws())))).isEqualTo("ROLE_REQUIRED");

    // 관리자는 소유자 역할을 주거나 소유자를 바꾸지 못한다
    McpTestClient admin = mcp(s.admin());
    assertThat(code(admin.call("set_member_roles", args("username", s.member().username(), "roles", List.of("owner"),
        "workspace", s.ws())))).isEqualTo("OWNER_ONLY");
    assertThat(code(admin.call("set_member_roles", args("username", s.owner().username(), "roles", List.of("admin"),
        "workspace", s.ws())))).isEqualTo("OWNER_PROTECTED");
    // 멤버 역할로는 역할을 주지 못한다
    assertThat(code(mcp(s.curator()).call("set_member_roles", args("username", s.member().username(), "roles",
        List.of("member"), "workspace", s.ws())))).isEqualTo("PERMISSION_REQUIRED");

    // 내보내기 — 이유 필수, 자기 자신은 나가기로
    assertThat(code(owner.call("remove_member", args("username", s.member().username(), "workspace", s.ws()))))
        .isNotNull();
    assertThat(code(owner.call("remove_member", args("username", s.owner().username(), "reason", "x", "workspace", s.ws()))))
        .isEqualTo("USE_LEAVE");
    assertThat(code(mcp(s.curator()).call("remove_member", args("username", s.member().username(), "reason", "x",
        "workspace", s.ws())))).isEqualTo("PERMISSION_REQUIRED");
    assertThat((Boolean) read(owner.call("remove_member", args("username", s.member().username(), "reason", "퇴사",
        "workspace", s.ws())), "$.removed")).isTrue();
    api.get(s.member(), "/workspaces/{ws}", s.ws()).andExpect(status().isNotFound());
    api.get(s.owner(), "/workspaces/{ws}/audit?action=member.remove", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.allOf(Matchers.containsString("MCP"), Matchers.containsString("퇴사"))));
    api.get(s.owner(), "/workspaces/{ws}/audit?action=member.roles.update", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.containsString("MCP")));
  }

  @Test
  void 초대와_가입_신청을_다룬다_초대_링크는_돌려주지_않는다() throws Exception {
    Space s = space();
    McpTestClient admin = mcp(s.admin());
    String invited = admin.call("create_invitation", args("email", "guest@example.com", "role", "curator",
        "message", "같이 해요", "workspace", s.ws()));
    assertThat((String) read(invited, "$.invitation.email")).isEqualTo("guest@example.com");
    assertThat((String) read(invited, "$.invitation.roleKey")).isEqualTo("curator");
    assertThat(invited).doesNotContain("/invitations/").doesNotContain("inviteUrl").doesNotContain("token");
    assertThat(mailer.accountMailsTo("guest@example.com")).isNotEmpty();
    assertThat(code(admin.call("create_invitation", args("email", "guest@example.com", "workspace", s.ws()))))
        .isEqualTo("INVITATION_PENDING");
    assertThat(code(admin.call("create_invitation", args("email", "x@example.com", "role", "owner", "workspace", s.ws()))))
        .isEqualTo("OWNER_ONLY");
    assertThat(code(admin.call("create_invitation", args("email", "not-an-email", "workspace", s.ws()))))
        .isEqualTo("INVALID_ARGUMENT");
    assertThat((List<String>) read(admin.call("list_invitations", args("workspace", s.ws())), "$.invitations[*].email"))
        .containsExactly("guest@example.com");
    assertThat(code(mcp(s.curator()).call("list_invitations", args("workspace", s.ws())))).isEqualTo("PERMISSION_REQUIRED");
    String cancelled = admin.call("cancel_invitation", args("email", "GUEST@example.com", "reason", "잘못 보냄",
        "workspace", s.ws()));
    assertThat((String) read(cancelled, "$.invitation.status")).isEqualTo("REVOKED");
    assertThat((List<?>) read(admin.call("list_invitations", args("workspace", s.ws())), "$.invitations")).isEmpty();
    assertThat(code(admin.call("cancel_invitation", args("email", "guest@example.com", "workspace", s.ws()))))
        .isEqualTo("INVITATION_NOT_FOUND");

    // 가입 신청 — 승인 · 거절
    TestUser first = api.user("first");
    TestUser second = api.user("second");
    api.post(first, "/workspaces/{ws}/join-requests", Map.of("message", "들어가고 싶어요"), s.ws()).andExpect(status().isCreated());
    api.post(second, "/workspaces/{ws}/join-requests", Map.of("message", "저도요"), s.ws()).andExpect(status().isCreated());
    assertThat((List<String>) read(admin.call("list_join_requests", args("workspace", s.ws())), "$.requests[*].username"))
        .contains(first.username(), second.username());
    assertThat(code(mcp(s.curator()).call("approve_join_request", args("username", first.username(), "workspace", s.ws()))))
        .isEqualTo("PERMISSION_REQUIRED");
    assertThat(code(admin.call("approve_join_request", args("username", first.username(), "role", "owner",
        "workspace", s.ws())))).isEqualTo("OWNER_ONLY");
    String approved = admin.call("approve_join_request", args("username", first.username(), "role", "curator",
        "workspace", s.ws()));
    assertThat((String) read(approved, "$.request.status")).isEqualTo("APPROVED");
    assertThat((String) read(approved, "$.request.grantedRoleKey")).isEqualTo("curator");
    String rejected = admin.call("reject_join_request", args("username", second.username(), "note", "다음에",
        "workspace", s.ws()));
    assertThat((String) read(rejected, "$.request.status")).isEqualTo("REJECTED");
    assertThat(code(admin.call("approve_join_request", args("username", second.username(), "workspace", s.ws()))))
        .isEqualTo("REQUEST_NOT_FOUND");
    api.get(first, "/workspaces/{ws}", s.ws()).andExpect(status().isOk());
    api.get(second, "/me/notifications").andExpect(jsonPath("$.items[0].params.via").value("MCP"));
    api.get(s.owner(), "/workspaces/{ws}/audit?action=join_request.approve", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.containsString("MCP")));
    api.get(s.owner(), "/workspaces/{ws}/audit?action=invitation.revoke", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.allOf(Matchers.containsString("MCP"), Matchers.containsString("잘못 보냄"))));
  }

  @Test
  void 나가기는_주소를_다시_넣고_마지막_소유자와_개인은_못_나간다() throws Exception {
    Space s = space();
    McpTestClient member = mcp(s.member());
    assertThat(code(member.call("leave_workspace", args("workspace", s.ws(), "confirm", "workspace-other", "reason", "x"))))
        .isEqualTo("CONFIRM_MISMATCH");
    assertThat(code(member.call("leave_workspace", args("workspace", s.ws(), "confirm", s.ws(), "reason", " "))))
        .isEqualTo("REASON_REQUIRED");
    String personal = api.personalWorkspace(s.member());
    assertThat(code(member.call("leave_workspace", args("workspace", personal, "confirm", personal, "reason", "x"))))
        .isEqualTo("PERSONAL_WORKSPACE");
    assertThat(code(mcp(s.owner()).call("leave_workspace", args("workspace", s.ws(), "confirm", s.ws(), "reason", "x"))))
        .isEqualTo("LAST_OWNER");
    assertThat((Boolean) read(member.call("leave_workspace", args("workspace", s.ws(), "confirm", s.ws(), "reason", "끝남")),
        "$.left")).isTrue();
    // 나가면 키에게 보이지 않는다
    assertThat(code(member.call("get_workspace", args("workspace", s.ws())))).isEqualTo("WORKSPACE_NOT_FOUND");
    api.get(s.owner(), "/workspaces/{ws}/audit?action=member.leave", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.allOf(Matchers.containsString("MCP"), Matchers.containsString("끝남"))));
  }

  @Test
  void 감사와_접근_기록을_거르고_쪽을_넘긴다() throws Exception {
    Space s = space();
    McpTestClient owner = mcp(s.owner());
    owner.call("list_members", args("workspace", s.ws()));
    owner.call("set_member_roles", args("username", s.member().username(), "roles", List.of("curator"), "workspace", s.ws()));
    owner.call("set_member_roles", args("username", s.member().username(), "roles", List.of("member"), "workspace", s.ws()));

    String first = owner.call("list_audit", args("action", "member.roles.update", "limit", 1, "workspace", s.ws()));
    assertThat((List<?>) read(first, "$.items")).hasSize(1);
    assertThat((Boolean) read(first, "$.hasNext")).isTrue();
    assertThat((String) read(first, "$.items[0].details.via")).isEqualTo("MCP");
    String next = owner.call("list_audit", args("action", "member.roles.update", "limit", 1, "before",
        read(first, "$.cursor.before"), "beforeId", read(first, "$.cursor.beforeId"), "workspace", s.ws()));
    assertThat((String) read(next, "$.items[0].id")).isNotEqualTo(read(first, "$.items[0].id"));
    // 사람으로 거르기 — 없는 아이디는 아무 줄도 맞지 않는다
    assertThat((List<?>) read(owner.call("list_audit", args("person", "nobody-here", "workspace", s.ws())), "$.items"))
        .isEmpty();
    assertThat((List<?>) read(owner.call("list_audit", args("person", s.member().username(), "action", "member",
        "workspace", s.ws())), "$.items")).isNotEmpty();
    assertThat(code(owner.call("list_audit", args("from", "어제", "workspace", s.ws())))).isEqualTo("INVALID_ARGUMENT");
    assertThat(code(mcp(s.curator()).call("list_audit", args("workspace", s.ws())))).isEqualTo("PERMISSION_REQUIRED");

    // 접근 기록 — 그 워크스페이스의 줄, 작업 종류는 도구 이름 앞머리로
    String log = owner.call("list_mcp_access_log", args("tool", "set_member_roles", "workspace", s.ws()));
    assertThat((List<String>) read(log, "$.items[*].operation")).containsOnly("UPDATE");
    assertThat((List<String>) read(log, "$.items[*].workspace")).containsOnly(s.ws());
    assertThat((List<?>) read(owner.call("list_mcp_access_log", args("operation", List.of("READ"), "tool", "list_members",
        "workspace", s.ws())), "$.items")).isNotEmpty();
    assertThat(code(owner.call("list_mcp_access_log", args("operation", List.of("EAT"), "workspace", s.ws()))))
        .isEqualTo("INVALID_FILTER");
    assertThat(code(mcp(s.member()).call("list_mcp_access_log", args("workspace", s.ws())))).isEqualTo("PERMISSION_REQUIRED");
    // 찾기 도구의 찾은 글 — 인자 요약에는 길이 · 해시만, 글은 따로 둔 칸 searchText 로(일감 #982)
    new McpTestClient(mvc, key(s.owner())).call("search_issues", args("q", "찾은말982", "workspace", s.ws()));
    String searched = owner.call("list_mcp_access_log", args("tool", "search_issues", "limit", 1, "workspace", s.ws()));
    assertThat((String) read(searched, "$.items[0].searchText")).isEqualTo("찾은말982");
    assertThat((Integer) read(searched, "$.items[0].arguments.q.length")).isEqualTo(6);
    // 내 키의 기록 — 비우면 지금 키, 워크스페이스가 없는 줄(연결 시작)까지
    String mine = owner.call("list_my_mcp_access_log", args("limit", 100));
    assertThat((List<String>) read(mine, "$.items[*].mcpMethod")).contains("initialize");
  }

  @Test
  void 키는_보고_내_것만_만료시킨다_원문과_해시는_없다() throws Exception {
    Space s = space();
    String token = key(s.owner());
    McpTestClient owner = new McpTestClient(mvc, token, McpTestClient.ADMIN);
    String spareId = TestApi.read(api.post(s.owner(), "/me/mcp-keys", Map.of("name", "예비")).andExpect(status().isCreated()),
        "$.view.id");
    String memberKeyId = TestApi.read(api.post(s.member(), "/me/mcp-keys", Map.of("name", "남의 키"))
        .andExpect(status().isCreated()), "$.view.id");

    String keys = owner.call("list_my_mcp_keys", args());
    assertThat((List<String>) read(keys, "$.keys[?(@.current == true)].name")).containsExactly("관리 키");
    assertThat(keys).doesNotContain(token).doesNotContain("keyHash").doesNotContain("\"key\"");

    // 남의 키는 없는 것과 같다 — 워크스페이스 관리자(소유자)여도
    assertThat(code(owner.call("expire_my_mcp_key", args("key", memberKeyId, "reason", "막자")))).isEqualTo("MCP_KEY_NOT_FOUND");
    assertThat(code(owner.call("list_my_mcp_access_log", args("key", memberKeyId)))).isEqualTo("MCP_KEY_NOT_FOUND");
    assertThat(code(owner.call("expire_my_mcp_key", args("key", spareId, "reason", " ")))).isEqualTo("REASON_REQUIRED");
    String expired = owner.call("expire_my_mcp_key", args("key", spareId, "reason", "안 씀"));
    assertThat((String) read(expired, "$.key.status")).isEqualTo("EXPIRED");
    assertThat((String) read(expired, "$.key.expireNote")).isEqualTo("안 씀");
    assertThat(code(owner.call("expire_my_mcp_key", args("key", spareId, "reason", "또")))).isEqualTo("MCP_KEY_ALREADY_EXPIRED");
    assertThat(jdbc.queryForObject("SELECT details::text FROM audit_log WHERE action = 'mcp.key.expire' AND target_id = ?",
        String.class, spareId)).contains("MCP").contains("안 씀");
    api.get(s.member(), "/me/mcp-keys").andExpect(jsonPath("$[0].status").value("ACTIVE"));

    // 워크스페이스의 키 — mcp.key.manage 로 보기만
    String wsKeys = owner.call("list_workspace_mcp_keys", args("owner", s.member().username(), "workspace", s.ws()));
    assertThat((List<String>) read(wsKeys, "$.keys[*].name")).containsExactly("남의 키");
    assertThat(wsKeys).doesNotContain("issuedIp");
    assertThat((List<?>) read(owner.call("list_workspace_mcp_keys", args("owner", "nobody-here", "workspace", s.ws())),
        "$.keys")).isEmpty();
    assertThat(code(mcp(s.curator()).call("list_workspace_mcp_keys", args("workspace", s.ws()))))
        .isEqualTo("PERMISSION_REQUIRED");

    // 지금 키를 만료시키면 다음 호출부터 들어오지 못한다
    String prefix = ((List<String>) read(keys, "$.keys[?(@.current == true)].keyPrefix")).get(0);
    String self = owner.call("expire_my_mcp_key", args("key", prefix, "reason", "끝"));
    assertThat((String) read(self, "$.key.status")).isEqualTo("EXPIRED");
    api.get(s.owner(), "/me/mcp-keys?status=ACTIVE").andExpect(jsonPath("$.length()").value(0));
  }

  @Test
  void 공수_집계는_화면과_같은_조건을_받는다() throws Exception {
    Space s = space();
    McpTestClient member = mcp(s.member());
    String report = member.call("get_effort", args("groupBy", "person", "person", List.of("me"), "from", "2026-11-01",
        "workspace", s.ws()));
    assertThat((String) read(report, "$.groupBy")).isEqualTo("person");
    assertThat((List<?>) read(report, "$.rows")).isEmpty();
    assertThat(code(member.call("get_effort", args("groupBy", "year", "workspace", s.ws())))).isEqualTo("INVALID_FILTER");
    assertThat(code(member.call("get_effort", args("project", List.of("no-such"), "workspace", s.ws()))))
        .isEqualTo("PROJECT_NOT_FOUND");
  }

  @Test
  void 작업_종류는_도구_이름_앞머리로() {
    assertThat(McpOperation.ofTool("approve_join_request")).isEqualTo(McpOperation.UPDATE);
    assertThat(McpOperation.ofTool("reject_join_request")).isEqualTo(McpOperation.UPDATE);
    assertThat(McpOperation.ofTool("cancel_invitation")).isEqualTo(McpOperation.DELETE);
    assertThat(McpOperation.ofTool("expire_my_mcp_key")).isEqualTo(McpOperation.DELETE);
    assertThat(McpOperation.ofTool("leave_workspace")).isEqualTo(McpOperation.DELETE);
    assertThat(McpOperation.ofTool("remove_member")).isEqualTo(McpOperation.DELETE);
    assertThat(McpOperation.ofTool("create_invitation")).isEqualTo(McpOperation.CREATE);
    assertThat(McpOperation.ofTool("set_member_roles")).isEqualTo(McpOperation.UPDATE);
    assertThat(McpOperation.ofTool("list_audit")).isEqualTo(McpOperation.READ);
  }
}
