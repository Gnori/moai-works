package com.moai.works.api.mcp;

import static com.jayway.jsonpath.JsonPath.read;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

import com.moai.works.api.mcplog.McpOperation;
import com.moai.works.api.support.ApiTest;
import com.moai.works.api.support.McpTestClient;
import com.moai.works.api.support.TestApi;
import com.moai.works.api.support.TestUser;

/**
 * 프로젝트 관리 MCP 도구 (2026-11-29, 일감 #416) — 프로젝트 관리 입구에서 키 주인이 화면에서 할 수 있는 프로젝트 관리를 한다: 만들기 · 설정 ·
 * 보관 · 되살리기 · 지우기(두 단계) · 사람의 프로젝트 역할 · 에이전트. 권한은 REST 와 같고, 감사에는 via MCP.
 */
@ApiTest
class ProjectManageMcpTest {

  @Autowired
  TestApi api;
  @Autowired
  MockMvc mvc;

  private record Space(String ws, TestUser owner, TestUser curator, TestUser member) {
  }

  private Space space() throws Exception {
    TestUser owner = api.user("owner");
    String ws = api.teamWorkspace(owner, "프로젝트 관리");
    TestUser curator = api.user("curator");
    TestUser member = api.user("member");
    api.join(ws, owner, curator, "curator");
    api.join(ws, owner, member, "member");
    return new Space(ws, owner, curator, member);
  }

  private String key(TestUser who) throws Exception {
    return TestApi.read(api.post(who, "/me/mcp-keys", Map.of("name", "관리 키")).andExpect(status().isCreated()), "$.key");
  }

  private McpTestClient mcp(TestUser who) throws Exception {
    return new McpTestClient(mvc, key(who), McpTestClient.PROJECT);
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
  void 프로젝트_관리_입구에만_있다() throws Exception {
    Space s = space();
    String k = key(s.owner());
    assertThat(new McpTestClient(mvc, k, McpTestClient.PROJECT).tools()).contains("create_project", "update_project",
        "archive_project", "restore_project", "delete_project", "list_project_members", "set_project_member_roles",
        "set_project_agent");
    assertThat(new McpTestClient(mvc, k).tools()).doesNotContain("create_project", "delete_project", "set_project_member_roles");
  }

  @Test
  void 만들고_고치고_보관하고_되살리고_지운다() throws Exception {
    Space s = space();
    McpTestClient owner = mcp(s.owner());
    String created = owner.call("create_project", args("key", "apollo", "name", "아폴로", "description", "달 착륙",
        "workspace", s.ws()));
    assertThat((String) read(created, "$.project.key")).isEqualTo("apollo");
    assertThat((String) read(created, "$.project.visibility")).isEqualTo("WORKSPACE");
    assertThat((String) read(created, "$.workspace")).isEqualTo(s.ws());
    assertThat(code(owner.call("create_project", args("key", "apollo", "name", "또", "workspace", s.ws()))))
        .isEqualTo("PROJECT_KEY_TAKEN");
    assertThat(code(owner.call("create_project", args("key", "Bad_Key", "name", "x", "workspace", s.ws()))))
        .isEqualTo("INVALID_PROJECT_KEY");
    assertThat(code(owner.call("create_project", args("key", "settings", "name", "x", "workspace", s.ws()))))
        .isEqualTo("RESERVED_PROJECT_KEY");

    // 고치기 — 준 것만 바뀐다
    String updated = owner.call("update_project", args("project", "apollo", "name", "아폴로 11", "workspace", s.ws()));
    assertThat((String) read(updated, "$.project.name")).isEqualTo("아폴로 11");
    assertThat((String) read(updated, "$.project.description")).isEqualTo("달 착륙");
    assertThat(code(owner.call("update_project", args("project", "apollo", "visibility", "PUBLIC", "workspace", s.ws()))))
        .isEqualTo("INVALID_ARGUMENT");

    // 지우기는 보관한 것만 · 이유 필수 · key 다시
    assertThat(code(owner.call("delete_project", args("project", "apollo", "confirm", "apollo", "reason", "x",
        "workspace", s.ws())))).isEqualTo("PROJECT_NOT_ARCHIVED");
    assertThat(code(owner.call("archive_project", args("project", "apollo", "reason", " ", "workspace", s.ws()))))
        .isEqualTo("REASON_REQUIRED");
    String archived = owner.call("archive_project", args("project", "apollo", "reason", "끝난 일", "workspace", s.ws()));
    assertThat((String) read(archived, "$.project.status")).isEqualTo("ARCHIVED");
    // 보관한 것은 목록에서 빠지고, archived=true 로 본다
    assertThat((List<String>) read(owner.call("list_projects", args("workspace", s.ws())), "$.projects[*].key"))
        .doesNotContain("apollo");
    assertThat((List<String>) read(owner.call("list_projects", args("workspace", s.ws(), "archived", true)),
        "$.projects[*].key")).contains("apollo");
    String restored = owner.call("restore_project", args("project", "apollo", "workspace", s.ws()));
    assertThat((String) read(restored, "$.project.status")).isEqualTo("ACTIVE");
    owner.call("archive_project", args("project", "apollo", "reason", "다시 보관", "workspace", s.ws()));
    assertThat(code(owner.call("delete_project", args("project", "apollo", "confirm", "apolo", "reason", "정리",
        "workspace", s.ws())))).isEqualTo("CONFIRM_MISMATCH");
    assertThat(code(owner.call("delete_project", args("project", "apollo", "confirm", "apollo", "workspace", s.ws()))))
        .isNotNull();
    String deleted = owner.call("delete_project", args("project", "apollo", "confirm", "apollo", "reason", "정리",
        "workspace", s.ws()));
    assertThat((String) read(deleted, "$.status")).isEqualTo("DELETED");
    assertThat(code(owner.call("restore_project", args("project", "apollo", "workspace", s.ws()))))
        .isEqualTo("PROJECT_NOT_FOUND");

    // 감사 — REST 와 같은 이름에 via MCP, 삭제는 이유도
    api.get(s.owner(), "/workspaces/{ws}/audit?action=project.create", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.allOf(Matchers.containsString("apollo"), Matchers.containsString("MCP"))));
    api.get(s.owner(), "/workspaces/{ws}/audit?action=project.delete", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.allOf(Matchers.containsString("MCP"), Matchers.containsString("정리"))));
    api.get(s.owner(), "/workspaces/{ws}/audit?action=project.archive", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.containsString("다시 보관")));
  }

  @Test
  void 권한은_웹과_같다_큐레이터는_만들지도_관리하지도_못한다() throws Exception {
    Space s = space();
    McpTestClient owner = mcp(s.owner());
    owner.call("create_project", args("key", "gemini", "name", "제미니", "workspace", s.ws()));
    McpTestClient curator = mcp(s.curator());
    assertThat(code(curator.call("create_project", args("key", "mine", "name", "내 것", "workspace", s.ws()))))
        .isEqualTo("PERMISSION_REQUIRED");
    assertThat(code(curator.call("update_project", args("project", "gemini", "name", "바꿈", "workspace", s.ws()))))
        .isEqualTo("PERMISSION_REQUIRED");
    assertThat(code(curator.call("archive_project", args("project", "gemini", "reason", "x", "workspace", s.ws()))))
        .isEqualTo("PERMISSION_REQUIRED");
    assertThat(code(curator.call("set_project_member_roles", args("project", "gemini", "username", s.member().username(),
        "roles", List.of("project-editor"), "workspace", s.ws())))).isEqualTo("PERMISSION_REQUIRED");
    assertThat(code(curator.call("set_project_agent", args("project", "gemini", "name", "bot", "workspace", s.ws()))))
        .isEqualTo("PERMISSION_REQUIRED");
    // 지정 멤버 프로젝트는 독자가 아니면 없는 것과 같다
    owner.call("update_project", args("project", "gemini", "visibility", "RESTRICTED", "workspace", s.ws()));
    assertThat(code(curator.call("list_project_members", args("project", "gemini", "workspace", s.ws()))))
        .isEqualTo("PROJECT_NOT_FOUND");
  }

  @Test
  void 사람의_프로젝트_역할과_에이전트를_고친다() throws Exception {
    Space s = space();
    McpTestClient owner = mcp(s.owner());
    owner.call("create_project", args("key", "mercury", "name", "머큐리", "workspace", s.ws()));
    String set = owner.call("set_project_member_roles", args("project", "mercury", "username", s.member().username(),
        "roles", List.of("project-editor"), "workspace", s.ws()));
    assertThat((List<String>) read(set, "$.roles")).containsExactly("project-editor");
    assertThat(code(owner.call("set_project_member_roles", args("project", "mercury", "username", s.owner().username(),
        "roles", List.of(), "workspace", s.ws())))).isEqualTo("WORKSPACE_OWNER_FIXED");
    assertThat(code(owner.call("set_project_member_roles", args("project", "mercury", "username", "nobody-here",
        "roles", List.of(), "workspace", s.ws())))).isEqualTo("MEMBER_NOT_FOUND");
    assertThat(code(owner.call("set_project_member_roles", args("project", "mercury", "username", s.member().username(),
        "roles", List.of("boss"), "workspace", s.ws())))).isEqualTo("UNKNOWN_PROJECT_ROLE");
    // 받은 사람은 이 프로젝트에서 일감을 만든다(편집자)
    api.post(s.member(), "/workspaces/{ws}/projects/{p}/issues", Map.of("type", "feature", "title", "편집자가 씀"), s.ws(),
        "mercury").andExpect(status().isCreated());
    // 알림에는 MCP 로 한 일이라고
    api.get(s.member(), "/me/notifications").andExpect(jsonPath("$.items[0].params.via").value("MCP"));

    String agent = owner.call("set_project_agent", args("project", "mercury", "name", "builder-bot", "description", "빌드",
        "workspace", s.ws()));
    assertThat((Boolean) read(agent, "$.created")).isTrue();
    assertThat((String) read(agent, "$.agent.owner")).isEqualTo(s.owner().username());
    String off = owner.call("set_project_agent", args("project", "mercury", "name", "Builder-Bot", "active", false,
        "workspace", s.ws()));
    // 맨 위의 false 는 오지 않는다(McpResults — 없는 칸은 false) — 고친 것이다
    assertThat((Map<String, Object>) read(off, "$")).doesNotContainKey("created");
    assertThat((Boolean) read(off, "$.agent.active")).isFalse();
    assertThat((String) read(off, "$.agent.description")).isEqualTo("빌드");

    String members = owner.call("list_project_members", args("project", "mercury", "workspace", s.ws()));
    assertThat((List<String>) read(members, "$.people[*].username")).contains(s.owner().username(), s.member().username());
    assertThat((List<String>) read(members, "$.agents[*].name")).containsExactly("builder-bot");

    api.get(s.owner(), "/workspaces/{ws}/audit?action=project.roles.update", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.containsString("MCP")));
    api.get(s.owner(), "/workspaces/{ws}/audit?action=project.agent.update", s.ws())
        .andExpect(jsonPath("$[0].details").value(Matchers.containsString("MCP")));
  }

  @Test
  void 보관은_지우기_되살리기는_고치기로_접근_기록에() {
    assertThat(McpOperation.ofTool("archive_project")).isEqualTo(McpOperation.DELETE);
    assertThat(McpOperation.ofTool("restore_project")).isEqualTo(McpOperation.UPDATE);
    assertThat(McpOperation.ofTool("create_project")).isEqualTo(McpOperation.CREATE);
    assertThat(McpOperation.ofTool("set_project_member_roles")).isEqualTo(McpOperation.UPDATE);
  }
}
