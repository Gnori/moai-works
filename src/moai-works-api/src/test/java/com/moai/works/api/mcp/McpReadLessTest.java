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
 * MCP 일감 읽기 글자 줄이기(일감 #675 — 2026-12-06 moai-echoworld PM 의 잰 값: get_issue 회당 1만 자 · 같은 댓글을 list_comments 로 또 읽음).
 * 이력의 긴 댓글은 앞부분 · 글자 수만, list_comments since 는 그 뒤 댓글만, search_issues 줄의 lastCommentAt · sort=commented.
 */
@ApiTest
class McpReadLessTest {

  private static final String P = "less";

  @Autowired
  TestApi api;
  @Autowired
  MockMvc mvc;

  private McpTestClient space() throws Exception {
    TestUser owner = api.user("owner");
    String ws = api.teamWorkspace(owner, "덜 읽기");
    TestUser curator = api.user("curator");
    api.join(ws, owner, curator, "curator");
    api.post(owner, "/workspaces/{ws}/projects", Map.of("key", P, "name", "덜 읽기", "visibility", "WORKSPACE"), ws)
        .andExpect(status().isCreated());
    String key = TestApi.read(api.post(curator, "/me/mcp-keys", Map.of("name", "덜 읽기 키")).andExpect(status().isCreated()), "$.key");
    return new McpTestClient(mvc, key);
  }

  private static Map<String, Object> args(Object... kv) {
    Map<String, Object> m = new HashMap<>();
    for (int i = 0; i < kv.length; i += 2) {
      m.put((String) kv[i], kv[i + 1]);
    }
    return m;
  }

  /** 여러 줄 · 표가 든 긴 댓글 — 300자 남짓 */
  private static String longComment() {
    StringBuilder b = new StringBuilder("확인 결과\n\n| 항목 | 값 |\n|---|---|\n");
    for (int i = 0; i < 12; i++) {
      b.append("| 잰 값 ").append(i).append(" | 통과 |\n");
    }
    return b.toString();
  }

  @Test
  @SuppressWarnings("unchecked")
  void 이력의_긴_댓글은_앞부분과_글자_수만_전문은_include_journalNotes() throws Exception {
    McpTestClient mcp = space();
    int n = read(mcp.call("create_issue", args("project", P, "type", "feature", "title", "긴 댓글")), "$.summary.number");
    String text = longComment();
    mcp.call("add_comment", args("number", n, "text", text));
    mcp.call("add_comment", args("number", n, "text", "짧은 댓글\n두 줄"));

    List<Map<String, Object>> lines = read(mcp.call("get_issue", args("number", n)), "$.journal[?(@.id)]");
    assertThat(lines).hasSize(2);
    Map<String, Object> big = lines.get(0);
    assertThat(big).doesNotContainKey("notes").containsEntry("notesChars", text.codePointCount(0, text.length()))
        .containsKeys("id", "rowVersion", "createdAt");
    String head = (String) big.get("notesHead");
    assertThat(head).startsWith("확인 결과 | 항목 | 값 |").endsWith("…").doesNotContain("\n");
    assertThat(head.codePointCount(0, head.length())).isLessThanOrEqualTo(IssueShapes.NOTES_HEAD);
    // 짧은 댓글은 줄바꿈까지 그대로
    assertThat(lines.get(1)).containsEntry("notes", "짧은 댓글\n두 줄").doesNotContainKeys("notesHead", "notesChars");

    // 전문 — get_issue include · update_issue include
    List<String> full = read(mcp.call("get_issue", args("number", n, "include", List.of("journalNotes"))), "$.journal[?(@.id)].notes");
    assertThat(full).containsExactly(text, "짧은 댓글\n두 줄");
    int rv = read(mcp.call("get_issue", args("number", n)), "$.summary.rowVersion");
    String updated = mcp.call("update_issue", args("number", n, "rowVersion", rv, "title", "긴 댓글 2", "include", List.of("journal")));
    assertThat((List<Object>) read(updated, "$.journal[?(@.notesHead)]")).hasSize(1);
    rv = read(updated, "$.summary.rowVersion");
    String withNotes = mcp.call("update_issue", args("number", n, "rowVersion", rv, "title", "긴 댓글 3", "include",
        List.of("journalNotes")));
    assertThat((List<String>) read(withNotes, "$.journal[?(@.id)].notes")).contains(text);
  }

  @Test
  void 긴_댓글이_많은_일감의_get_issue_크기() throws Exception {
    // 확인 댓글 열 개(표 · 잰 값, 하나 1,500자 남짓) — moai-echoworld 의 바쁜 일감 모양
    McpTestClient mcp = space();
    int n = read(mcp.call("create_issue", args("project", P, "type", "feature", "title", "바쁜 일감")), "$.summary.number");
    String text = longComment().repeat(5);
    for (int i = 0; i < 10; i++) {
      mcp.call("add_comment", args("number", n, "text", "확인 " + i + "\n" + text));
    }
    int trimmed = mcp.call("get_issue", args("number", n)).length();
    int full = mcp.call("get_issue", args("number", n, "include", List.of("journalNotes"))).length();
    System.out.println("[mcp-size] get_issue(긴 댓글 10개) 기본 " + trimmed + "자 · 댓글 전문 " + full + "자");
    assertThat(trimmed).isLessThan(full / 2);
  }

  @Test
  @SuppressWarnings("unchecked")
  void list_comments_since_는_그_뒤에_달리거나_고친_댓글만() throws Exception {
    McpTestClient mcp = space();
    int n = read(mcp.call("create_issue", args("project", P, "type", "feature", "title", "새 댓글만")), "$.summary.number");
    mcp.call("add_comment", args("number", n, "text", "첫째"));
    mcp.call("add_comment", args("number", n, "text", "둘째"));
    List<Map<String, Object>> all = read(mcp.call("list_comments", args("number", n)), "$.items");
    String firstId = (String) all.get(0).get("id");
    int firstRv = (Integer) all.get(0).get("rowVersion");
    String seen = (String) all.get(1).get("createdAt");

    // 읽은 마지막 댓글의 createdAt 그대로 — 그 댓글은 다시 나오지 않는다(밀리초까지만 보이는 시각)
    assertThat((List<Object>) read(mcp.call("list_comments", args("number", n, "since", seen)), "$.items")).isEmpty();
    mcp.call("add_comment", args("number", n, "text", "셋째"));
    assertThat((List<String>) read(mcp.call("list_comments", args("number", n, "since", seen)), "$.items[*].notes"))
        .containsExactly("셋째");
    // 앞서 읽은 댓글을 고치면 다시 나온다(차례는 단 때)
    mcp.call("update_comment", args("number", n, "commentId", firstId, "rowVersion", firstRv, "text", "첫째 고침"));
    assertThat((List<String>) read(mcp.call("list_comments", args("number", n, "since", seen)), "$.items[*].notes"))
        .containsExactly("첫째 고침", "셋째");
    // 날짜만 — 그날 0시 뒤 모두
    assertThat((List<Object>) read(mcp.call("list_comments", args("number", n, "since", "2000-01-01")), "$.items")).hasSize(3);
    // 틀린 꼴
    String bad = mcp.call("list_comments", args("number", n, "since", "어제"));
    assertThat((String) read(bad, "$.error.code")).isEqualTo("INVALID_ARGUMENT");
    assertThat((String) read(bad, "$.error.field")).isEqualTo("since");
  }

  @Test
  @SuppressWarnings("unchecked")
  void 찾기_줄의_마지막_댓글_시각과_정렬_댓글은_rowVersion_을_바꾸지_않는다() throws Exception {
    McpTestClient mcp = space();
    int quiet = read(mcp.call("create_issue", args("project", P, "type", "feature", "title", "댓글 없음")), "$.summary.number");
    String created = mcp.call("create_issue", args("project", P, "type", "feature", "title", "댓글 있음"));
    int talked = read(created, "$.summary.number");
    int rv = read(created, "$.summary.rowVersion");
    int third = read(mcp.call("create_issue", args("project", P, "type", "bug", "title", "까닭 댓글")), "$.summary.number");

    mcp.call("add_comment", args("number", talked, "text", "하나"));
    String rows = mcp.call("search_issues", args("project", P, "sort", "number"));
    Map<String, Object> row = ((List<Map<String, Object>>) read(rows, "$.items[?(@.number == " + talked + ")]")).get(0);
    // 댓글은 일감의 판 · 고친 때를 바꾸지 않는다 — 쥔 rowVersion 그대로 고칠 수 있다
    assertThat(row).containsEntry("rowVersion", rv).containsKey("lastCommentAt");
    assertThat((String) row.get("lastCommentAt")).matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}\\+09:00");
    Map<String, Object> none = ((List<Map<String, Object>>) read(rows, "$.items[?(@.number == " + quiet + ")]")).get(0);
    assertThat(none).doesNotContainKey("lastCommentAt");

    // 고치며 단 까닭도 댓글이다 — 마지막 댓글 시각이 그것으로
    int thirdRv = read(mcp.call("get_issue", args("number", third)), "$.summary.rowVersion");
    mcp.call("update_issue", args("number", third, "rowVersion", thirdRv, "status", "ON_HOLD", "reason", "결정을 기다린다"));
    List<Integer> order = read(mcp.call("search_issues", args("project", P, "sort", "-commented")), "$.items[*].number");
    assertThat(order).containsExactly(third, talked, quiet);
    List<Integer> asc = read(mcp.call("search_issues", args("project", P, "sort", "commented")), "$.items[*].number");
    assertThat(asc).containsExactly(talked, third, quiet);   // 댓글 없는 일감은 어느 쪽이든 끝
    assertThat((Integer) read(mcp.call("update_issue", args("number", talked, "rowVersion", rv, "title", "댓글 있음 2")),
        "$.summary.rowVersion")).isEqualTo(rv + 1);
  }

  @Test
  @SuppressWarnings("unchecked")
  void get_issue_는_작업_시간을_요약만_이력에서_작업_시간_줄과_같은_세션의_경로를_빼고_next_는_짧게() throws Exception {
    McpTestClient mcp = space();
    int n = read(mcp.call("create_issue", args("project", P, "type", "feature", "title", "덜 싣기", "agentSession", "s1")),
        "$.summary.number");
    String moved = mcp.call("update_issue", args("number", n, "rowVersion", 1, "status", "IN_PROGRESS", "startDate", "2026-12-10",
        "plannedEndDate", "2026-12-11", "estimatedHours", 1));
    String first = read(mcp.call("log_work", args("number", n, "hours", 0.1, "note", "첫 기록")), "$.workLogId");
    mcp.call("log_work", args("number", n, "hours", 0.2, "note", "둘째 기록"));
    mcp.call("delete_work_log", args("number", n, "workLogId", first, "reason", "틀림"));
    mcp.call("add_comment", args("number", n, "text", "같은 세션"));
    mcp.call("add_comment", args("number", n, "text", "다른 세션", "agentSession", "s2"));

    String issue = mcp.call("get_issue", args("number", n));
    // 작업 시간은 요약 — 지우지 않은 수 · 지운 수 · 마지막 기록
    assertThat((Map<String, Object>) read(issue, "$")).doesNotContainKey("workLogs");
    assertThat((Integer) read(issue, "$.workLogSummary.count")).isEqualTo(1);
    assertThat((Integer) read(issue, "$.workLogSummary.deleted")).isEqualTo(1);
    assertThat((String) read(issue, "$.workLogSummary.last.note")).isEqualTo("둘째 기록");
    // 이력에 작업 시간만 적은 줄은 없다 — journalCount 는 전체 수
    List<Object> journal = read(issue, "$.journal");
    assertThat((List<Object>) read(issue, "$.journal[?(@.changes[0].field == 'workLog')]")).isEmpty();
    assertThat((Integer) read(issue, "$.journalCount")).isGreaterThan(journal.size());
    // 일감의 세션(s1)이 MCP 로 쓴 줄은 via · agentSession 이 없고, 다른 세션 줄은 그대로
    Map<String, Object> same = ((List<Map<String, Object>>) read(issue, "$.journal[?(@.notes == '같은 세션')]")).get(0);
    assertThat(same).doesNotContainKeys("via", "agentSession");
    Map<String, Object> other = ((List<Map<String, Object>>) read(issue, "$.journal[?(@.notes == '다른 세션')]")).get(0);
    assertThat(other).containsEntry("via", "MCP").containsEntry("agentSession", "s2");
    // next 는 짧게 — 쓰기 결과(update_issue)보다 짧다
    String readNext = String.join("", (List<String>) read(issue, "$.next"));
    String writeNext = String.join("", (List<String>) read(moved, "$.next"));
    assertThat(readNext).contains("log_work").hasSizeLessThan(writeNext.length());

    // include=workLogs 면 기록 모두(지운 것도), include=journal 이면 작업 시간 줄까지
    String full = mcp.call("get_issue", args("number", n, "include", List.of("workLogs", "journal")));
    assertThat((List<Object>) read(full, "$.workLogs")).hasSize(2);
    assertThat((Map<String, Object>) read(full, "$")).doesNotContainKey("workLogSummary");
    assertThat((List<Object>) read(full, "$.journal[?(@.changes[0].field == 'workLog')]")).hasSize(3);
  }

  @Test
  @SuppressWarnings("unchecked")
  void list_comments_latest_는_최신_것부터() throws Exception {
    McpTestClient mcp = space();
    int n = read(mcp.call("create_issue", args("project", P, "type", "feature", "title", "최신 댓글")), "$.summary.number");
    for (int i = 1; i <= 23; i++) {
      mcp.call("add_comment", args("number", n, "text", "댓글 " + i));
    }
    String oldest = mcp.call("list_comments", args("number", n));
    assertThat((List<String>) read(oldest, "$.items[*].notes")).first().isEqualTo("댓글 1");
    String latest = mcp.call("list_comments", args("number", n, "latest", true));
    List<String> notes = read(latest, "$.items[*].notes");
    assertThat(notes).hasSize(20).startsWith("댓글 23", "댓글 22").endsWith("댓글 4");
    assertThat((Boolean) read(latest, "$.hasNext")).isTrue();
    assertThat((List<String>) read(mcp.call("list_comments", args("number", n, "latest", true, "page", 1)), "$.items[*].notes"))
        .containsExactly("댓글 3", "댓글 2", "댓글 1");
  }
}
