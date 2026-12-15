package com.moai.works.api.office;

import static com.jayway.jsonpath.JsonPath.read;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

import com.moai.works.api.support.ApiTest;
import com.moai.works.api.support.McpTestClient;
import com.moai.works.api.support.TestApi;
import com.moai.works.api.support.TestUser;

/**
 * 회사 빌리지 · 팀 사무실 (2026-12-13, 일감 #1058) — 에이전트 상태(쏠림 · 일하는 중 · 막힘 · 대기 · 쉬는 중) · 몫 · 담당 모듈 · 모듈 × 에이전트 ·
 * 사람(관리자 · 확인 대기) · 빌리지는 읽을 수 있는 프로젝트만 · MCP 는 같은 서비스.
 */
@ApiTest
class OfficeTest {

  private static final String P = "office";
  private static final String BASE = "/workspaces/{ws}/projects/{p}";
  private static final String OFFICE = BASE + "/office";
  private static final String VILLAGE = "/workspaces/{ws}/village";
  private static final String ISSUE = "/workspaces/{ws}/issues/{n}";

  @Autowired
  TestApi api;
  @Autowired
  MockMvc mvc;

  private record Space(String ws, TestUser owner, TestUser member) {
  }

  private Space space() throws Exception {
    TestUser owner = api.user("owner");
    String ws = api.teamWorkspace(owner, "빌리지");
    TestUser member = api.user("member");
    api.join(ws, owner, member, "member");
    api.post(owner, "/workspaces/{ws}/projects", Map.of("key", P, "name", "팀 사무실", "visibility", "WORKSPACE"), ws)
        .andExpect(status().isCreated());
    api.post(owner, BASE + "/modules", Map.of("key", "api", "name", "API"), ws, P).andExpect(status().isCreated());
    api.post(owner, BASE + "/modules", Map.of("key", "web", "name", "웹"), ws, P).andExpect(status().isCreated());
    return new Space(ws, owner, member);
  }

  private int issue(Space s, String project, Map<String, Object> extra) throws Exception {
    Map<String, Object> body = new HashMap<>(Map.of("type", "feature", "title", "사무실 일감"));
    body.putAll(extra);
    return TestApi.read(api.post(s.owner(), BASE + "/issues", body, s.ws(), project).andExpect(status().isCreated()), "$.number");
  }

  private void move(Space s, int n, Map<String, Object> change) throws Exception {
    int rv = TestApi.read(api.get(s.owner(), ISSUE, s.ws(), n), "$.rowVersion");
    Map<String, Object> body = new HashMap<>(change);
    body.put("rowVersion", rv);
    api.patch(s.owner(), ISSUE, body, s.ws(), n).andExpect(status().isOk());
  }

  @Test
  void 팀_사무실은_에이전트마다_상태_몫_담당_모듈과_사람의_확인_대기를_모은다() throws Exception {
    Space s = space();
    // big — 열린 일감 6(진행 1 · 등록 5, api 4 · web 1) → 쏠림
    move(s, issue(s, P, Map.of("agentSession", "big", "modules", List.of("api"))), Map.of("status", "IN_PROGRESS"));
    for (int i = 0; i < 2; i++) {
      issue(s, P, Map.of("agentSession", "big", "modules", List.of("api")));
    }
    issue(s, P, Map.of("agentSession", "big", "modules", List.of("api"), "type", "bug"));
    issue(s, P, Map.of("agentSession", "BIG", "modules", List.of("web")));
    issue(s, P, Map.of("agentSession", "big"));
    // small — 진행 1 → 일하는 중
    move(s, issue(s, P, Map.of("agentSession", "small", "modules", List.of("web"))), Map.of("status", "IN_PROGRESS"));
    // stuck — 보류 1 · 요구사항 확인요청 1 → 막힘, 관리자(owner)에게 확인 대기 1
    move(s, issue(s, P, Map.of("agentSession", "stuck")), Map.of("status", "ON_HOLD", "notes", "결정 기다림"));
    move(s, issue(s, P, Map.of("agentSession", "stuck")), Map.of("status", "REQUIREMENT_REVIEW", "notes", "이해한 요구사항"));
    // waiter — 등록만 → 대기
    issue(s, P, Map.of("agentSession", "waiter"));
    // resting — 끝낸 일감만 → 쉬는 중(7일 완료 1)
    move(s, issue(s, P, Map.of("agentSession", "resting")), Map.of("status", "DONE"));
    // 세션 없는 열린 일감
    issue(s, P, Map.of());

    String o = api.get(s.member(), OFFICE, s.ws(), P).andExpect(status().isOk())
        .andExpect(jsonPath("$.project").value(P)).andExpect(jsonPath("$.openIssues").value(11))
        .andExpect(jsonPath("$.unassignedOpen").value(1)).andExpect(jsonPath("$.reviewWaiting").value(1))
        .andExpect(jsonPath("$.overloaded").value("big"))
        .andReturn().getResponse().getContentAsString();

    // 일이 많은 에이전트부터 — 대소문자만 다른 세션은 같은 에이전트
    assertThat((List<String>) read(o, "$.agents[*].name")).containsExactly("big", "stuck", "small", "waiter", "resting");
    assertThat((String) read(o, "$.agents[0].mood")).isEqualTo("OVERLOADED");
    assertThat((Integer) read(o, "$.agents[0].open")).isEqualTo(6);
    assertThat((Integer) read(o, "$.agents[0].sharePercent")).isEqualTo(60);
    assertThat((Integer) read(o, "$.agents[0].now.number")).isNotNull();
    assertThat((List<String>) read(o, "$.agents[0].modules[*].key")).containsExactly("api", "web");
    assertThat((List<Integer>) read(o, "$.agents[0].modules[*].open")).containsExactly(4, 1);
    assertThat((List<Object>) read(o, "$.agents[0].next")).hasSize(6);
    assertThat((String) read(o, "$.agents[0].next[0].status")).isEqualTo("IN_PROGRESS");
    assertThat((String) read(o, "$.agents[1].mood")).isEqualTo("BLOCKED");
    assertThat((String) read(o, "$.agents[2].mood")).isEqualTo("WORKING");
    assertThat((String) read(o, "$.agents[3].mood")).isEqualTo("WAITING");
    assertThat((String) read(o, "$.agents[4].mood")).isEqualTo("IDLE");
    assertThat((Integer) read(o, "$.agents[4].done7d")).isEqualTo(1);
    assertThat((List<Object>) read(o, "$.agents[4].doneByDay")).hasSize(7);
    assertThat((String) read(o, "$.agents[0].owner.username")).isEqualTo(s.owner().username());

    // 모듈 × 에이전트
    List<Integer> apiBig = read(o, "$.modules[?(@.key == 'api')].byAgent.big");
    assertThat(apiBig).containsExactly(4);
    List<Integer> webSmall = read(o, "$.modules[?(@.key == 'web')].byAgent.small");
    assertThat(webSmall).containsExactly(1);
    // 칸마다 상태별 수(일감 #1132) — big 의 api 칸은 진행 1 · 등록 3, 상태 차례대로
    List<Map<String, Integer>> apiBigStatus = read(o, "$.modules[?(@.key == 'api')].byAgentStatus.big");
    assertThat(apiBigStatus).hasSize(1);
    assertThat(apiBigStatus.get(0)).containsExactly(Map.entry("NEW", 3), Map.entry("IN_PROGRESS", 1));
    List<Map<String, Integer>> webSmallStatus = read(o, "$.modules[?(@.key == 'web')].byAgentStatus.small");
    assertThat(webSmallStatus.get(0)).containsExactly(Map.entry("IN_PROGRESS", 1));
    // 유형별 수 — 많은 유형부터(새기능 3 · 버그 1)
    List<Map<String, Integer>> apiBigType = read(o, "$.modules[?(@.key == 'api')].byAgentType.big");
    assertThat(apiBigType.get(0)).containsExactly(Map.entry("feature", 3), Map.entry("bug", 1));

    // 사람 — 관리자(owner)가 열린 일감 11 을 관리하고 요구사항 확인요청 1 을 기다린다, 에이전트 다섯의 주인
    assertThat((String) read(o, "$.humans[0].person.username")).isEqualTo(s.owner().username());
    assertThat((Integer) read(o, "$.humans[0].managing")).isEqualTo(11);
    assertThat((Integer) read(o, "$.humans[0].requirementReview")).isEqualTo(1);
    assertThat((String) read(o, "$.humans[0].waitingSince")).isNotNull();
    assertThat((Integer) read(o, "$.humans[0].agentsOwned")).isEqualTo(5);
  }

  @Test
  void 막힘_대기의_까닭_보류_까닭_확인_기다리는_사람_앞_일감_등록만() throws Exception {
    Space s = space();
    move(s, issue(s, P, Map.of("agentSession", "stuck")), Map.of("status", "ON_HOLD", "notes", "디자인 결정을\n기다린다"));
    move(s, issue(s, P, Map.of("agentSession", "stuck")), Map.of("status", "REVIEW", "notes", "결과 확인 부탁"));
    int first = issue(s, P, Map.of("agentSession", "other"));
    int later = issue(s, P, Map.of("agentSession", "waiter"));
    issue(s, P, Map.of("agentSession", "waiter"));
    api.post(s.owner(), ISSUE + "/links", Map.of("target", later, "type", "PRECEDES"), s.ws(), first).andExpect(status().isOk());

    String o = api.get(s.member(), OFFICE, s.ws(), P).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    String stuck = "$.agents[?(@.name == 'stuck')]";
    assertThat((List<String>) read(o, stuck + ".mood")).containsExactly("BLOCKED");
    assertThat((List<String>) read(o, stuck + ".waits[*].kind")).containsExactly("HOLD", "REVIEW");
    assertThat((List<String>) read(o, stuck + ".waits[0].note")).containsExactly("디자인 결정을 기다린다");
    assertThat((List<String>) read(o, stuck + ".waits[1].note")).containsExactly("결과 확인 부탁");
    assertThat((List<String>) read(o, stuck + ".waits[1].waitingOn.username")).containsExactly(s.owner().username());
    assertThat((List<Object>) read(o, stuck + ".waits[0].since")).hasSize(1);
    assertThat((List<Integer>) read(o, stuck + ".waitCounts.HOLD")).containsExactly(1);

    String waiter = "$.agents[?(@.name == 'waiter')]";
    assertThat((List<String>) read(o, waiter + ".mood")).containsExactly("WAITING");
    assertThat((List<String>) read(o, waiter + ".waits[*].kind")).containsExactly("PREDECESSOR", "NOT_STARTED");
    assertThat((List<Integer>) read(o, waiter + ".waits[0].blockedBy[0]")).containsExactly(first);
    assertThat((List<Integer>) read(o, waiter + ".waitCounts.PREDECESSOR")).containsExactly(1);
  }

  @Test
  void 열린_일감이_있는_에이전트가_하나뿐이면_쏠림이_아니다() throws Exception {
    Space s = space();
    for (int i = 0; i < 4; i++) {
      issue(s, P, Map.of("agentSession", "solo"));
    }
    api.get(s.member(), OFFICE, s.ws(), P).andExpect(status().isOk())
        .andExpect(jsonPath("$.agents[0].mood").value("WAITING")).andExpect(jsonPath("$.agents[0].sharePercent").value(100))
        .andExpect(jsonPath("$.overloaded").doesNotExist());
  }

  @Test
  void 빌리지에는_읽을_수_있는_열린_프로젝트만_나오고_나에게_온_확인요청을_센다() throws Exception {
    Space s = space();
    int n = issue(s, P, Map.of("agentSession", "a1"));
    move(s, n, Map.of("status", "REVIEW", "notes", "결과 확인"));
    issue(s, P, Map.of("agentSession", "a2"));
    api.post(s.owner(), "/workspaces/{ws}/projects", Map.of("key", "secret", "name", "비공개", "visibility", "RESTRICTED"), s.ws())
        .andExpect(status().isCreated());
    issue(s, "secret", Map.of("agentSession", "hidden"));

    String member = api.get(s.member(), VILLAGE, s.ws()).andExpect(status().isOk())
        .andExpect(jsonPath("$.workspace").value(s.ws())).andExpect(jsonPath("$.canCreateProject").value(false))
        .andReturn().getResponse().getContentAsString();
    assertThat((List<String>) read(member, "$.teams[*].key")).contains(P).doesNotContain("secret");
    List<Integer> mineForMember = read(member, "$.teams[?(@.key == '" + P + "')].reviewWaitingForMe");
    assertThat(mineForMember).containsExactly(0);

    String owner = api.get(s.owner(), VILLAGE, s.ws()).andExpect(status().isOk())
        .andExpect(jsonPath("$.canCreateProject").value(true)).andReturn().getResponse().getContentAsString();
    assertThat((List<String>) read(owner, "$.teams[*].key")).contains(P, "secret");
    List<Integer> mine = read(owner, "$.teams[?(@.key == '" + P + "')].reviewWaitingForMe");
    assertThat(mine).containsExactly(1);
    List<Integer> agents = read(owner, "$.teams[?(@.key == '" + P + "')].agentCount");
    assertThat(agents).containsExactly(2);

    // 읽을 수 없는 프로젝트의 사무실은 없는 것과 같다(404)
    api.get(s.member(), OFFICE, s.ws(), "secret").andExpect(status().isNotFound());
  }

  @Test
  void MCP_get_project_office_는_같은_집계를_준다() throws Exception {
    Space s = space();
    issue(s, P, Map.of("agentSession", "mcp-agent"));
    String key = TestApi.read(api.post(s.member(), "/me/mcp-keys", Map.of("name", "사무실 키")).andExpect(status().isCreated()), "$.key");
    McpTestClient mcp = new McpTestClient(mvc, key);
    String out = mcp.call("get_project_office", Map.of("project", P));
    assertThat((String) read(out, "$.project")).isEqualTo(P);
    assertThat((String) read(out, "$.agents[0].name")).isEqualTo("mcp-agent");
    assertThat((String) read(out, "$.agents[0].mood")).isEqualTo("WAITING");
    assertThat((String) read(mcp.call("get_project_office", Map.of("project", "no-such")), "$.error.code")).isNotBlank();
  }

  @Test
  void 사무실_배경은_프로젝트_관리자가_빌리지_바탕은_설정_관리자가_고르고_목록_밖은_400() throws Exception {
    Space s = space();
    Map<String, Object> cafe = new HashMap<>();
    cafe.put("value", "cafe");
    // 멤버는 project.manage · workspace.settings.manage 가 없다
    api.put(s.member(), BASE + "/office-theme", cafe, s.ws(), P).andExpect(status().isForbidden());
    api.put(s.member(), "/workspaces/{ws}/village-ground", Map.of("value", "winter"), s.ws()).andExpect(status().isForbidden());

    api.put(s.owner(), BASE + "/office-theme", cafe, s.ws(), P).andExpect(status().isOk())
        .andExpect(jsonPath("$.officeTheme").value("cafe"));
    api.get(s.member(), "/workspaces/{ws}/projects", s.ws()).andExpect(status().isOk())
        .andExpect(jsonPath("$[0].officeTheme").value("cafe"));
    api.put(s.owner(), BASE + "/office-theme", Map.of("value", "castle"), s.ws(), P).andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_OFFICE_THEME"));
    // 비우면 자동
    api.put(s.owner(), BASE + "/office-theme", Map.of("value", ""), s.ws(), P).andExpect(status().isOk())
        .andExpect(jsonPath("$.officeTheme").doesNotExist());

    api.put(s.owner(), "/workspaces/{ws}/village-ground", Map.of("value", "winter"), s.ws()).andExpect(status().isOk())
        .andExpect(jsonPath("$.villageGround").value("winter"));
    api.get(s.member(), "/workspaces/{ws}", s.ws()).andExpect(jsonPath("$.villageGround").value("winter"));
    api.put(s.owner(), "/workspaces/{ws}/village-ground", Map.of("value", "moon"), s.ws()).andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_VILLAGE_GROUND"));
  }
}
