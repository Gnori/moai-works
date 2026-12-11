package com.moai.works.api.issue;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;

import com.moai.works.api.support.ApiTest;
import com.moai.works.api.support.TestApi;
import com.moai.works.api.support.TestUser;

/**
 * WBS · 칸반이 한 번에 읽는 것 — GET …/projects/{project}/issue-plan (일감 #1019 · #1020).
 * 이 프로젝트의 일감(번호순) · 그 사이의 연결만 · 상태 거르기(비우면 열린 일감, 칸반은 open + DONE) · 판정은 목록과 같다.
 */
@ApiTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class IssuePlanTest {

  @Autowired
  TestApi api;

  TestUser owner;
  TestUser outsider;
  String ws;

  static final String P = "plan";
  static final String OTHER = "other";
  static final String PLAN = "/workspaces/{ws}/projects/{project}/issue-plan";

  @BeforeAll
  void setUp() throws Exception {
    owner = api.user("plan-owner");
    outsider = api.user("plan-outsider");
    ws = api.teamWorkspace(owner, "WBS 시험");
    for (String key : List.of(P, OTHER)) {
      api.post(owner, "/workspaces/{ws}/projects", Map.of("key", key, "name", key, "visibility", "WORKSPACE"), ws)
          .andExpect(status().isCreated());
    }
  }

  private int newIssue(String project, Map<String, Object> extra) throws Exception {
    Map<String, Object> body = new HashMap<>(Map.of("type", "feature", "title", "일감"));
    body.putAll(extra);
    return TestApi.<Integer>read(api.post(owner, "/workspaces/{ws}/projects/{project}/issues", body, ws, project)
        .andExpect(status().isCreated()), "$.number");
  }

  private void link(int source, int target, String type) throws Exception {
    api.post(owner, "/workspaces/{ws}/issues/{n}/links", Map.of("target", target, "type", type), ws, source)
        .andExpect(status().isOk());
  }

  private void setStatus(int number, String status) throws Exception {
    int rv = TestApi.<Integer>read(api.get(owner, "/workspaces/{ws}/issues/{n}", ws, number), "$.rowVersion");
    api.patch(owner, "/workspaces/{ws}/issues/{n}", Map.of("rowVersion", rv, "status", status), ws, number)
        .andExpect(status().isOk());
  }

  @Test
  void 프로젝트의_일감과_그_사이의_연결만_상태로_거른다() throws Exception {
    int parent = newIssue(P, Map.of("title", "상위", "startDate", "2026-12-07", "plannedEndDate", "2026-12-20"));
    int a = newIssue(P, Map.of("title", "앞", "parent", parent, "startDate", "2026-12-07", "plannedEndDate", "2026-12-09"));
    int b = newIssue(P, Map.of("title", "뒤", "parent", parent, "startDate", "2026-12-10", "plannedEndDate", "2026-12-12"));
    int done = newIssue(P, Map.of("title", "끝냄"));
    int closed = newIssue(P, Map.of("title", "닫음"));
    int elsewhere = newIssue(OTHER, Map.of("title", "다른 프로젝트"));
    link(a, b, "PRECEDES");
    link(b, done, "RELATES");
    link(a, elsewhere, "RELATES");   // 다른 프로젝트 일감과의 연결은 싣지 않는다
    setStatus(done, "DONE");
    setStatus(closed, "CLOSED");

    // 비우면 열린 일감만 — 번호순, 목록 줄과 같은 꼴(상위 번호 · 날짜 · rowVersion)
    api.get(owner, PLAN, ws, P).andExpect(status().isOk())
        .andExpect(jsonPath("$.items[*].number").value(org.hamcrest.Matchers.contains(parent, a, b)))
        .andExpect(jsonPath("$.items[1].parent").value(parent))
        .andExpect(jsonPath("$.items[1].startDate").value("2026-12-07"))
        .andExpect(jsonPath("$.items[1].plannedEndDate").value("2026-12-09"))
        .andExpect(jsonPath("$.items[1].rowVersion").isNumber())
        .andExpect(jsonPath("$.links.length()").value(1))
        .andExpect(jsonPath("$.links[0].source").value(a))
        .andExpect(jsonPath("$.links[0].target").value(b))
        .andExpect(jsonPath("$.links[0].type").value("PRECEDES"))
        .andExpect(jsonPath("$.links[0].id").isString())
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.truncated").value(false));

    // 칸반 — 열린 일감 + 완료(종료는 싣지 않는다). 완료 일감과의 연결도 함께
    String body = api.get(owner, PLAN + "?status=open&status=DONE", ws, P).andExpect(status().isOk())
        .andExpect(jsonPath("$.items[*].number").value(org.hamcrest.Matchers.contains(parent, a, b, done)))
        .andExpect(jsonPath("$.links.length()").value(2))
        .andReturn().getResponse().getContentAsString();
    assertThat(body).doesNotContain("다른 프로젝트").doesNotContain("\"number\":" + closed + ",");

    // 모두(WBS 의 닫힌 일감도)
    api.get(owner, PLAN + "?status=open&status=closed", ws, P).andExpect(status().isOk())
        .andExpect(jsonPath("$.items[*].number").value(org.hamcrest.Matchers.contains(parent, a, b, done, closed)));

    api.get(owner, PLAN + "?status=NOPE", ws, P).andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_FILTER"));
  }

  @Test
  void 워크스페이스_밖의_사람은_찾을_수_없다() throws Exception {
    api.get(outsider, PLAN, ws, P).andExpect(status().isNotFound());
  }
}
