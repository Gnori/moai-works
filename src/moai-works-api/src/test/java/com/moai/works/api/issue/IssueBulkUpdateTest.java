package com.moai.works.api.issue;

import static com.jayway.jsonpath.JsonPath.read;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.moai.works.api.support.ApiTest;
import com.moai.works.api.support.McpTestClient;
import com.moai.works.api.support.TestApi;
import com.moai.works.api.support.TestUser;

/**
 * 일감 여러 개의 상태 · 유형을 한 번에 (2026-11-29 사용자: "이슈 상태변경 여러개를 한번에 할수 있게 해줘" · "유형 변경도", 일감 #420).
 * 건마다 한 건 고치기와 같은 판정 · 규칙, 모두 되거나 하나도 안 된다(SECURITY §8.3).
 */
@ApiTest
class IssueBulkUpdateTest {

  private static final String ISSUE = "/workspaces/{ws}/issues/{n}";
  private static final String BULK = "/workspaces/{ws}/issues/bulk-update";

  @Autowired
  TestApi api;
  @Autowired
  MockMvc mvc;
  @Autowired
  JdbcTemplate jdbc;

  /** alpha · beta(공개)와 secret(지정 멤버). editor 는 alpha · beta 의 편집자, member 는 그냥 멤버(고치기 없음) */
  private record Space(String ws, TestUser owner, TestUser editor, TestUser member) {
  }

  private Space space() throws Exception {
    TestUser owner = api.user("owner");
    String ws = api.teamWorkspace(owner, "일괄 고치기");
    TestUser editor = api.user("editor");
    TestUser member = api.user("member");
    api.join(ws, owner, editor, "member");
    api.join(ws, owner, member, "member");
    for (String[] p : List.of(new String[] {"alpha", "WORKSPACE"}, new String[] {"beta", "WORKSPACE"},
        new String[] {"secret", "RESTRICTED"})) {
      api.post(owner, "/workspaces/{ws}/projects", Map.of("key", p[0], "name", p[0], "visibility", p[1]), ws)
          .andExpect(status().isCreated());
    }
    for (String p : List.of("alpha", "beta")) {
      api.put(owner, "/workspaces/{ws}/projects/{p}/roles/{user}", Map.of("roles", List.of("project-editor")), ws, p,
          editor.id()).andExpect(status().isOk());
    }
    return new Space(ws, owner, editor, member);
  }

  private int create(Space s, String project, String title) throws Exception {
    return TestApi.read(api.post(s.owner(), "/workspaces/{ws}/projects/{p}/issues", Map.of("type", "feature", "title", title),
        s.ws(), project).andExpect(status().isCreated()), "$.number");
  }

  private int rowVersion(Space s, int n) throws Exception {
    return TestApi.read(api.get(s.owner(), ISSUE, s.ws(), n).andExpect(status().isOk()), "$.rowVersion");
  }

  private List<Map<String, Object>> items(Space s, int... numbers) throws Exception {
    List<Map<String, Object>> out = new ArrayList<>();
    for (int n : numbers) {
      out.add(Map.of("number", n, "rowVersion", rowVersion(s, n)));
    }
    return out;
  }

  private ResultActions bulk(Space s, TestUser by, List<Map<String, Object>> issues, Object... kv) throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("issues", issues);
    for (int i = 0; i < kv.length; i += 2) {
      body.put((String) kv[i], kv[i + 1]);
    }
    return api.post(by, BULK, body, s.ws());
  }

  private String field(Space s, int n, String path) throws Exception {
    return TestApi.read(api.get(s.owner(), ISSUE, s.ws(), n).andExpect(status().isOk()), path);
  }

  @Test
  void 여러_프로젝트의_일감_상태와_유형을_한_번에_바꾼다() throws Exception {
    Space s = space();
    int a = create(s, "alpha", "가");
    int b = create(s, "beta", "나");
    int c = create(s, "alpha", "다");
    bulk(s, s.editor(), items(s, a, b, c), "status", "IN_PROGRESS", "type", "bug").andExpect(status().isOk())
        .andExpect(jsonPath("$.updated.length()").value(3))
        .andExpect(jsonPath("$.updated[0].number").value(a))
        .andExpect(jsonPath("$.updated[0].status").value("IN_PROGRESS"))
        .andExpect(jsonPath("$.updated[1].project").value("beta"))
        .andExpect(jsonPath("$.updated[2].type").value("bug"))
        .andExpect(jsonPath("$.updated[2].changed").value(true));
    for (int n : List.of(a, b, c)) {
      assertThat(field(s, n, "$.status")).isEqualTo("IN_PROGRESS");
      assertThat(field(s, n, "$.type")).isEqualTo("bug");
      // 건마다 이력 한 줄 · 웹으로
      assertThat(field(s, n, "$.journal[-1].via")).isEqualTo("WEB");
    }
    // 결과의 rowVersion 으로 바로 이어 고칠 수 있다 — 이미 그 값이면 changed false(판이 오르지 않는다)
    String again = bulk(s, s.editor(), items(s, a, b), "status", "IN_PROGRESS").andExpect(status().isOk())
        .andReturn().getResponse().getContentAsString();
    assertThat((List<Boolean>) read(again, "$.updated[*].changed")).containsOnly(false);
    assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_log WHERE action = 'issue.update' AND details->>'via' = 'WEB' "
        + "AND workspace_id = (SELECT id FROM workspace WHERE slug = ?) AND details->>'number' IN (?, ?, ?)", Integer.class, s.ws(),
        String.valueOf(a), String.valueOf(b), String.valueOf(c)))
        .isEqualTo(3);
  }

  @Test
  void 하나라도_막히면_아무것도_바꾸지_않고_건마다_까닭을_준다() throws Exception {
    Space s = space();
    int ok = create(s, "alpha", "고칠 수 있음");
    int hidden = create(s, "secret", "읽을 수 없음");
    int stale = create(s, "beta", "판이 지남");
    List<Map<String, Object>> list = new ArrayList<>(items(s, ok, hidden));
    list.add(Map.of("number", stale, "rowVersion", rowVersion(s, stale)));
    // 판을 하나 올려 둔다 — 받은 rowVersion 이 옛 판이 된다
    api.patch(s.owner(), ISSUE, Map.of("rowVersion", rowVersion(s, stale), "title", "판이 지남!"), s.ws(), stale)
        .andExpect(status().isOk());
    int before = rowVersion(s, ok);
    String body = bulk(s, s.editor(), list, "status", "TESTING").andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("BULK_UPDATE_REJECTED"))
        .andReturn().getResponse().getContentAsString();
    assertThat((List<Integer>) read(body, "$.problems[*].number")).containsExactly(hidden, stale);
    assertThat((List<String>) read(body, "$.problems[*].code")).containsExactly("ISSUE_NOT_FOUND", "CONCURRENT_UPDATE");
    // 읽을 수 없는 일감은 지금 판도 알리지 않는다 · 판이 지난 일감은 지금 판을 준다
    assertThat((Integer) read(body, "$.problems[1].rowVersion")).isEqualTo(rowVersion(s, stale));
    assertThat((Object) read(body, "$.problems[0].rowVersion")).isNull();
    // 고칠 수 있던 건도 되돌려졌다
    assertThat(field(s, ok, "$.status")).isEqualTo("NEW");
    assertThat(rowVersion(s, ok)).isEqualTo(before);
  }

  @Test
  void 권한과_상태_규칙은_한_건_고치기와_같다() throws Exception {
    Space s = space();
    int a = create(s, "alpha", "가");
    int b = create(s, "beta", "나");
    // 그냥 멤버는 읽기만 — 건마다 PERMISSION_REQUIRED
    String denied = bulk(s, s.member(), items(s, a, b), "status", "DONE").andExpect(status().isBadRequest())
        .andReturn().getResponse().getContentAsString();
    assertThat((List<String>) read(denied, "$.problems[*].code")).containsOnly("PERMISSION_REQUIRED");
    // 보류는 까닭이 있어야 한다
    String noReason = bulk(s, s.editor(), items(s, a, b), "status", "ON_HOLD").andExpect(status().isBadRequest())
        .andReturn().getResponse().getContentAsString();
    assertThat((List<String>) read(noReason, "$.problems[*].code")).containsOnly("STATUS_REASON_REQUIRED");
    bulk(s, s.editor(), items(s, a, b), "status", "ON_HOLD", "notes", "결정 기다림").andExpect(status().isOk());
    assertThat(field(s, a, "$.journal[-1].notes")).isEqualTo("결정 기다림");
    assertThat(field(s, b, "$.journal[-1].notes")).isEqualTo("결정 기다림");
    // 없는 유형
    bulk(s, s.editor(), items(s, a), "type", "nope").andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.problems[0].number").value(a));
    // 확인완료는 그 일감의 관리자(또는 project.manage)만 — editor 는 관리자가 아니다
    bulk(s, s.editor(), items(s, a), "status", "CONFIRMED").andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.problems[0].code").value("CONFIRM_BY_MANAGER_ONLY"));
  }

  @Test
  void 받는_모양을_먼저_본다() throws Exception {
    Space s = space();
    int a = create(s, "alpha", "가");
    bulk(s, s.editor(), List.of(), "status", "DONE").andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("ISSUES_REQUIRED"));
    bulk(s, s.editor(), items(s, a)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("NOTHING_TO_CHANGE"));
    List<Map<String, Object>> twice = new ArrayList<>(items(s, a));
    twice.addAll(items(s, a));
    bulk(s, s.editor(), twice, "status", "DONE").andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.problems[0].code").value("DUPLICATE_ISSUE"));
    List<Map<String, Object>> many = new ArrayList<>();
    for (int i = 1; i <= IssueBulkService.MAX_ISSUES + 1; i++) {
      many.add(Map.of("number", i, "rowVersion", 1));
    }
    bulk(s, s.editor(), many, "status", "DONE").andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("TOO_MANY_ISSUES"));
    assertThat(field(s, a, "$.status")).isEqualTo("NEW");
  }

  @Test
  void MCP_update_issues_는_같은_서비스로_모두_되거나_하나도_안_된다() throws Exception {
    Space s = space();
    int a = create(s, "alpha", "가");
    int b = create(s, "beta", "나");
    String key = TestApi.read(api.post(s.owner(), "/me/mcp-keys", Map.of("name", "일괄")).andExpect(status().isCreated()), "$.key");
    McpTestClient mcp = new McpTestClient(mvc, key);
    assertThat(mcp.tools()).contains("update_issues");
    assertThat(new McpTestClient(mvc, key, McpTestClient.PROJECT).tools()).doesNotContain("update_issues");

    // 확인완료는 MCP 로 못 한다 — 한 건이 막혀 둘 다 그대로
    String rejected = mcp.call("update_issues", Map.of("workspace", s.ws(), "issues", items(s, a, b), "status", "CONFIRMED"));
    assertThat((String) read(rejected, "$.error.code")).isEqualTo("BULK_UPDATE_REJECTED");
    assertThat((List<String>) read(rejected, "$.error.problems[*].code")).containsOnly("CONFIRM_BY_MANAGER_ONLY");
    assertThat(field(s, a, "$.status")).isEqualTo("NEW");

    String done = mcp.call("update_issues", Map.of("workspace", s.ws(), "issues", items(s, a, b), "status", "CANCELLED",
        "type", "research", "reason", "중복"));
    assertThat((List<Integer>) read(done, "$.updated[*].number")).containsExactly(a, b);
    assertThat((List<String>) read(done, "$.updated[*].status")).containsOnly("CANCELLED");
    assertThat((List<?>) read(done, "$.unchanged")).isEmpty();
    assertThat(field(s, b, "$.type")).isEqualTo("research");
    assertThat(field(s, b, "$.journal[-1].via")).isEqualTo("MCP");
    assertThat(field(s, b, "$.journal[-1].notes")).isEqualTo("중복");
    // 접근 기록 — 고치기 한 줄
    assertThat(jdbc.queryForObject("SELECT operation FROM mcp_access_log WHERE tool = 'update_issues' AND outcome = 'OK' "
        + "AND workspace_id = (SELECT id FROM workspace WHERE slug = ?)", String.class, s.ws())).isEqualTo("UPDATE");
  }
}
