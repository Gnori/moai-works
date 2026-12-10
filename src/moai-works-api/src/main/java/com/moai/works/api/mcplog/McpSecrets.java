package com.moai.works.api.mcplog;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 접근 기록에 넣기 전에 바깥 값을 다듬는다 — 키 원문 · 긴 글 본문이 기록에 들어가지 않게(FR-MCP-006 "키 원문 · 일감 본문 전체 · 응답 본문은 남기지 않는다").
 *
 * <ul>
 *   <li>{@link #mask}: MCP 키({@code mai-wks-…}) · 첨부 티켓({@code mwt_…}) 모양의 글은 앞부분만 두고 가린다 — 누가 실수로 인자 · User-Agent 에
 *       키를 넣어도 기록에 남지 않는다</li>
 *   <li>{@link #summarizeArguments}: 도구 인자 요약 — 설명 · 댓글 · 메모 · 이유 같은 글과 200자를 넘는 글은 길이와 sha256 만, 전체 8KB 상한</li>
 *   <li>{@link #SEARCH_ARGUMENTS}: 찾기 도구의 찾은 글은 짧아도 길이 · sha256 · 묶음 해시만 — 글은 따로 두어 보존 기간 뒤 지운다(일감 #982)</li>
 * </ul>
 */
public final class McpSecrets {

  /** 본문으로 보는 인자 이름 — 짧아도 길이와 해시만 남긴다 */
  static final Set<String> BODY_ARGUMENTS = Set.of("description", "text", "comment", "body", "note", "notes", "reason");
  private static final int SHORT_TEXT = 200;
  private static final int MAX_SUMMARY_CHARS = 8 * 1024;
  private static final Pattern KEY_LIKE = Pattern.compile("(mai-wks-|mwt_)[A-Za-z0-9_-]{8,}");

  private McpSecrets() {
  }

  /** 키 · 티켓 모양을 가린다(앞말만 남김) */
  public static String mask(String value) {
    if (value == null) {
      return null;
    }
    return KEY_LIKE.matcher(value).replaceAll(m -> m.group(1) + "…(가림)");
  }

  public static String cut(String value, int max) {
    if (value == null) {
      return null;
    }
    return value.length() <= max ? value : value.substring(0, max);
  }

  /** 도구 인자 요약 — 순서는 받은 그대로. 비면 null */
  static Map<String, Object> summarizeArguments(Map<String, Object> arguments) {
    if (arguments == null || arguments.isEmpty()) {
      return null;
    }
    Map<String, Object> out = new LinkedHashMap<>();
    int size = 0;
    for (Map.Entry<String, Object> e : arguments.entrySet()) {
      String name = cut(String.valueOf(e.getKey()), 60);
      Object value = summarize(name, e.getValue());
      size += name.length() + String.valueOf(value).length() + 6;
      if (size > MAX_SUMMARY_CHARS) {
        out.put("truncated", true);
        break;
      }
      out.put(name, value);
    }
    return out;
  }

  private static Object summarize(String name, Object value) {
    if (value == null || value instanceof Number || value instanceof Boolean) {
      return value;
    }
    if (value instanceof String s) {
      if (BODY_ARGUMENTS.contains(name) || s.length() > SHORT_TEXT) {
        return digest(s);
      }
      return mask(s);
    }
    if (value instanceof Map<?, ?> m) {
      return Map.of("type", "object", "size", m.size());
    }
    if (value instanceof List<?> l) {
      return Map.of("type", "array", "size", l.size());
    }
    return digest(String.valueOf(value));
  }

  /**
   * 찾기 도구 → 찾은 글을 담는 인자(일감 #982 — moai-wiki 보안 결정과 같다). 그 글은 접근 기록에 두지 않고 따로 둔다({@code mcp_search_text}).
   * list_workspaces 는 시스템 관리 입구에만 query 가 있다(다른 입구의 list_workspaces 에는 그 인자가 없다)
   */
  static final Map<String, String> SEARCH_ARGUMENTS = Map.of("search_issues", "q", "list_skills", "q", "list_workspaces", "query");
  /** 따로 두는 찾은 글의 상한 */
  static final int SEARCH_TEXT_MAX = 1000;

  /**
   * 찾은 글의 요약 — 길이 · sha256 과 묶음 해시({@code key}: 앞뒤 빈칸을 떼고 소문자로 바꾼 글의 sha256). 글을 지운 뒤에도 대소문자 ·
   * 앞뒤 빈칸만 다른 같은 말을 이 해시로 묶어 셀 수 있다(moai-wiki 와 같은 셈 — PostgreSQL {@code lower(btrim(text))})
   */
  static Map<String, Object> searchDigest(String text) {
    Map<String, Object> m = digest(text);
    m.put("key", sha256(searchKey(text)));
    return m;
  }

  /** 묶음 해시의 글 — PostgreSQL {@code lower(btrim(text))} 와 같게(빈칸만 뗀다) */
  static String searchKey(String text) {
    int from = 0;
    int to = text.length();
    while (from < to && text.charAt(from) == ' ') {
      from++;
    }
    while (to > from && text.charAt(to - 1) == ' ') {
      to--;
    }
    return text.substring(from, to).toLowerCase(Locale.ROOT);
  }

  /** 글의 길이와 sha256 — 같은 글인지만 알 수 있고 내용은 남지 않는다 */
  static Map<String, Object> digest(String text) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("length", text.length());
    m.put("sha256", sha256(text));
    return m;
  }

  private static String sha256(String text) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
