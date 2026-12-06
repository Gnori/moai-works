package com.moai.works.api.mcp;

import static com.jayway.jsonpath.JsonPath.read;
import static org.assertj.core.api.Assertions.assertThat;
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
 * 프로젝트에서 바뀐 것 list_changes(일감 #676 — moai-echoworld PM 세션의 제안 "프로젝트 활동 피드 since · agentSession 거름(정기 점검이 전수
 * 대신 이것만 보게)"). since 뒤의 이력 줄만 오래된 것부터, nextSince 로 다음 점검, 세션 거름, 쪽, 지운 일감 빼기.
 */
@ApiTest
class McpListChangesTest {

  private static final String P = "feed";

  @Autowired
  TestApi api;
  @Autowired
  MockMvc mvc;

  private record Space(String ws, TestUser owner, McpTestClient mcp) {
  }

  private Space space() throws Exception {
    TestUser owner = api.user("owner");
    String ws = api.teamWorkspace(owner, "바뀐 것");
    TestUser curator = api.user("curator");
    api.join(ws, owner, curator, "curator");
    api.post(owner, "/workspaces/{ws}/projects", Map.of("key", P, "name", "바뀐 것", "visibility", "WORKSPACE"), ws)
        .andExpect(status().isCreated());
    String key = TestApi.read(api.post(curator, "/me/mcp-keys", Map.of("name", "피드 키")).andExpect(status().isCreated()), "$.key");
    return new Space(ws, owner, new McpTestClient(mvc, key));
  }

  private static Map<String, Object> args(Object... kv) {
    Map<String, Object> m = new HashMap<>();
    for (int i = 0; i < kv.length; i += 2) {
      m.put((String) kv[i], kv[i + 1]);
    }
    return m;
  }

  @Test
  @SuppressWarnings("unchecked")
  void since_뒤의_줄만_오래된_것부터_nextSince_로_다음_점검() throws Exception {
    Space s = space();
    McpTestClient mcp = s.mcp();
    int a = read(mcp.call("create_issue", args("project", P, "type", "feature", "title", "가", "agentSession", "dev-a")),
        "$.summary.number");
    int b = read(mcp.call("create_issue", args("project", P, "type", "bug", "title", "나", "agentSession", "dev-a")),
        "$.summary.number");
    mcp.call("add_comment", args("number", a, "text", "다른 세션의 확인", "agentSession", "dev-b"));
    // 웹에서 사람이 고친 줄 — 세션 이름이 없다
    int rv = TestApi.read(api.get(s.owner(), "/workspaces/{ws}/issues/{n}", s.ws(), b), "$.rowVersion");
    api.patch(s.owner(), "/workspaces/{ws}/issues/{n}", Map.of("rowVersion", rv, "status", "IN_PROGRESS"), s.ws(), b)
        .andExpect(status().isOk());

    // since 를 비우면 최근 하루 — 모두, 오래된 것부터
    String first = mcp.call("list_changes", args("project", P));
    assertThat((List<Integer>) read(first, "$.items[*].number")).containsExactly(a, b, a, b);
    assertThat((Map<String, Object>) read(first, "$.issues")).containsOnlyKeys(String.valueOf(a), String.valueOf(b));
    assertThat((String) read(first, "$.issues." + b + ".status")).isEqualTo("IN_PROGRESS");
    assertThat((String) read(first, "$.issues." + a + ".title")).isEqualTo("가");
    assertThat((String) read(first, "$.items[2].notes")).isEqualTo("다른 세션의 확인");
    assertThat((String) read(first, "$.items[2].agentSession")).isEqualTo("dev-b");
    assertThat((List<Object>) read(first, "$.items[3].changes[?(@.field == 'status')]")).hasSize(1);
    assertThat((Boolean) read(first, "$.hasNext")).isFalse();
    assertThat((Integer) read(first, "$.total")).isEqualTo(4);
    String next = read(first, "$.nextSince");
    assertThat(next).isEqualTo(read(first, "$.items[3].createdAt"));

    // 다음 점검 — 그 뒤 바뀐 것이 없으면 빈 목록, nextSince 는 그대로
    String quiet = mcp.call("list_changes", args("project", P, "since", next));
    assertThat((List<Object>) read(quiet, "$.items")).isEmpty();
    assertThat((String) read(quiet, "$.nextSince")).isEqualTo(next);

    // 그 뒤의 긴 댓글 하나만 — 일감 보기 이력과 같이 앞부분만
    mcp.call("add_comment", args("number", b, "text", "긴 확인 ".repeat(40), "agentSession", "dev-b"));
    String later = mcp.call("list_changes", args("project", P, "since", next));
    assertThat((List<Integer>) read(later, "$.items[*].number")).containsExactly(b);
    assertThat((String) read(later, "$.items[0].notesHead")).endsWith("…");
    assertThat((Map<String, Object>) read(later, "$.items[0]")).doesNotContainKeys("notes", "revisionNo").containsKey("id");

    // 세션 거름 — 그 세션이 쓴 줄 · 세션 이름이 없는 줄(웹의 사람)
    assertThat((List<Integer>) read(mcp.call("list_changes", args("project", P, "agentSession", "DEV-B")), "$.items[*].number"))
        .containsExactly(a, b);
    String human = mcp.call("list_changes", args("project", P, "agentSession", "none"));
    assertThat((List<Integer>) read(human, "$.items[*].number")).containsExactly(b);
    assertThat((Map<String, Object>) read(human, "$.items[0]")).doesNotContainKey("agentSession");
  }

  @Test
  @SuppressWarnings("unchecked")
  void 쪽을_나누면_마지막_쪽에만_nextSince_지운_일감의_줄은_없다() throws Exception {
    Space s = space();
    McpTestClient mcp = s.mcp();
    int a = read(mcp.call("create_issue", args("project", P, "type", "feature", "title", "가")), "$.summary.number");
    int gone = read(mcp.call("create_issue", args("project", P, "type", "feature", "title", "지울 것")), "$.summary.number");
    for (int i = 0; i < 3; i++) {
      mcp.call("add_comment", args("number", a, "text", "댓글 " + i));
    }
    api.delete(s.owner(), "/workspaces/{ws}/issues/{n}", s.ws(), gone).andExpect(status().is2xxSuccessful());

    String page0 = mcp.call("list_changes", args("project", P, "since", "2000-01-01", "size", 3));
    assertThat((Integer) read(page0, "$.total")).isEqualTo(4);   // 만들기 1 · 댓글 3 — 지운 일감의 줄은 없다
    assertThat((Boolean) read(page0, "$.hasNext")).isTrue();
    assertThat((Integer) read(page0, "$.nextPage")).isEqualTo(1);
    assertThat((Map<String, Object>) read(page0, "$")).doesNotContainKey("nextSince");
    String page1 = mcp.call("list_changes", args("project", P, "since", "2000-01-01", "size", 3, "page", 1));
    assertThat((List<String>) read(page1, "$.items[*].notes")).containsExactly("댓글 2");
    assertThat((String) read(page1, "$.nextSince")).isEqualTo(read(page1, "$.items[0].createdAt"));
    assertThat((Map<String, Object>) read(page1, "$.issues")).containsOnlyKeys(String.valueOf(a));

    // 틀린 since · 없는 프로젝트
    assertThat((String) read(mcp.call("list_changes", args("project", P, "since", "어제")), "$.error.code"))
        .isEqualTo("INVALID_ARGUMENT");
    assertThat((String) read(mcp.call("list_changes", args("project", "nope")), "$.error.code")).isEqualTo("PROJECT_NOT_FOUND");
  }
}
