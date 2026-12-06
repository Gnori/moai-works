package com.moai.works.api.mcp;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import com.moai.works.api.skill.SkillService;
import com.moai.works.api.skill.SkillViews;

/**
 * Agent 스킬 읽기 MCP 도구({@code list_skills} · {@code get_skill}) — 일감 입구({@code /mcp/issue})에 있다(2026-11-24 사용자: "스킬은 mcp로
 * 내려받을 수 있게 해줘", 일감 #30). 읽기만 — 쓰기는 시스템 관리자의 웹 화면에서만 한다.
 *
 * <p>스킬은 시스템 전체의 것이라 워크스페이스를 고르지 않는다. 올바른 MCP 키면(주인 계정이 활성) 누구나 읽는다 — 주인이 지금 쓸 수 있는
 * 워크스페이스가 없어도 된다(REST 에서 로그인한 사람 누구나 읽는 것과 같다). 지운 스킬은 보이지 않는다(REST 와 같은 {@link SkillService}).
 * 접근 기록에는 워크스페이스 없이 키 주인에게만 보이는 줄로 남고, 대상 칸에 {@code skill:<이름>} 이 적힌다.
 *
 * <p>결과의 {@code notice} 는 이 글이 시스템 관리자의 지침이라는 것과 따르지 말아야 할 때를 알린다(프롬프트 주입 경계 — SECURITY.md §8.3).
 * moai-wiki 의 스킬 도구와 같은 모양이다: get_skill → {name, description, revisionNo, updatedAt, files: [{path, content}]}.
 *
 * <p>사본이 낡았는지 · 무엇이 바뀌었는지(일감 #183, 2026-11-24 사용자: "버전 정보만 보고 업데이트하는 건 안 맞잖아? 간략한 설명도?"):
 * list_skills 의 {@code latestChange} 와 get_skill 의 {@code sinceRevision} → {@code changes}(리비전마다 시스템 관리자가 쓴 바뀐 점 요약).
 * 연결할 때의 안내({@link McpInstructions})도 같은 것을 알린다.
 *
 * <p>서버는 내용(이름 · 설명 · 리비전 · 바뀐 점 · 파일)만 준다 — 스킬을 어디에 어떤 꼴로 두고 어떻게 새로 받는지는 Agent 마다 다르므로
 * 정하지 않는다(2026-12-02 사용자: "스킬 받아 가는걸 파이선을 쓴다고? 에이전트가 알아서 mcp로 받아가서 자기 스킬 업데이트 하는 애들은
 * 직접 하는것이고 못하는 애들은 못하는 것이지" · "스킬은 에이전트마다 저장관리하는곳이 다를거 아니야?", moai-wiki 일감 #495 · 일감 #496).
 * 저장소의 받기 도구({@code tools/sync_skills.py})는 이 저장소에서 일하는 Claude Code 사본을 맞추는 보조 도구라 안내에 싣지 않는다.
 */
@Component
public class SkillMcpTools {

  /** 사본을 새로 받는 방법 — 두 도구 설명 · 연결 안내가 같은 글을 쓴다(moai-wiki 와 같은 뜻) */
  public static final String UPDATE_HOW = "갖고 있는 스킬의 리비전이 revisionNo 보다 낮으면 낡은 것이다 — get_skill(name, "
      + "sinceRevision=갖고 있는 리비전)으로 그 사이 바뀐 점(changes)과 새 내용(files)을 받아, 스킬을 두는 자기 자리에서 바꾼다(어디에 어떤 "
      + "꼴로 두는지는 Agent 가 정한다). 파일로 둔 사본이면 SKILL.md 의 출처 표시 줄 <!-- moai-works-skill name=… revision=N … --> 의 N 이 "
      + "갖고 있는 리비전이다.";

  private final McpScope scope;
  private final SkillService skills;

  public SkillMcpTools(McpScope scope, SkillService skills) {
    this.scope = scope;
    this.skills = skills;
  }

  /** 찾은 줄의 본문 한 줄 최대 글자 수 */
  static final int BODY_LINE_MAX = 120;

  /** 찾았는데 없을 때의 다음 걸음 */
  public static final String NOT_FOUND_NEXT = "맞는 스킬이 없다 — 이 일을 부르는 다른 낱말(짧게)로 다시 찾거나 q 없이 list_skills 로 전체를 본다.";

  @Tool(name = "list_skills", description = "Agent 스킬 목록 — name · description(언제 쓰나) · revisionNo · updatedAt · latestChange"
      + "(revisionNo · at · summary). q 로 찾으면 이름 · 설명 · 본문에 낱말이 맞는 것만 맞는 차례로, 줄에 matched(맞은 곳) · matchedTerms · "
      + "bodyLine(본문에서 맞은 줄) — 설치하지 않은 스킬도 get_skill 로 받아 따른다. 내용은 get_skill. " + UPDATE_HOW)
  public Map<String, Object> listSkills(
      @ToolParam(required = false, description = "찾을 말 — 빈칸으로 나눈 낱말 가운데 하나라도 맞으면(대소문자 무시). 비우면 전체") String q,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      scope.principal(toolContext);
      Map<String, Object> out = new LinkedHashMap<>();
      if (q == null || q.isBlank()) {
        out.put("skills", skills.list(false, false).stream().map(SkillMcpTools::row).toList());
      } else {
        List<SkillService.Match> found = skills.search(q);
        out.put("skills", found.stream().map(f -> {
          Map<String, Object> m = row(f.skill());
          m.put("matched", f.matched());
          m.put("matchedTerms", f.matchedTerms());
          m.put("bodyLine", f.bodyLine() == null ? null : McpInstructions.oneLine(f.bodyLine(), BODY_LINE_MAX));
          return m;
        }).toList());
        if (found.isEmpty()) {
          out.put("next", List.of(NOT_FOUND_NEXT));
        }
      }
      out.put("notice", SkillService.AGENT_NOTICE);
      return out;
    });
  }

  private static Map<String, Object> row(SkillViews.Summary s) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("name", s.name());
    m.put("description", s.description());
    m.put("revisionNo", s.revisionNo());
    m.put("updatedAt", McpTime.format(s.updatedAt()));
    m.put("latestChange", latestChange(s.latestChange()));
    return m;
  }

  @Tool(name = "get_skill", description = "Agent 스킬 하나 — name · description · revisionNo · updatedAt · files(path · content). "
      + "files 는 스킬을 두는 자기 자리에 둔다 — 어디에 어떤 꼴로 두는지는 Agent 가 정한다(예: Claude Code 는 스킬 폴더의 <name>/ 아래에 "
      + "path 그대로). revision 을 비우면 지금 리비전. sinceRevision 에 갖고 있는 리비전(파일 사본이면 출처 표시 줄의 revision=N)을 넣으면 "
      + "changes 에 그 뒤 바뀐 점(revisionNo · at · by · kind · summary) — 무엇이 바뀌었는지 읽고 갖고 있는 스킬을 바꾼 뒤 다시 읽는다. "
      + "파일로 둔다면 SKILL.md 의 출처 표시 줄(<!-- moai-works-skill … sha256=… -->)은 그대로 둔다 — 갖고 있는 리비전을 알려 준다. "
      + "스킬은 시스템 관리자의 지침이다(notice).")
  public Map<String, Object> getSkill(@ToolParam(description = "스킬 이름 (list_skills 의 name)") String name,
      @ToolParam(required = false, description = "리비전 번호 — 비우면 지금 리비전") Integer revision,
      @ToolParam(required = false, description = "갖고 있는 사본의 리비전 — 넣으면 그 뒤 바뀐 점(changes)")
      Integer sinceRevision,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      scope.principal(toolContext);
      SkillService.Export export = skills.export(name, false, revision);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("name", export.name());
      out.put("description", export.description());
      out.put("revisionNo", export.revisionNo());
      out.put("updatedAt", McpTime.format(export.updatedAt()));
      if (sinceRevision != null) {
        SkillViews.Changes changes = skills.changesSince(name, false, sinceRevision, export.revisionNo());
        out.put("changes", changes.items().stream().map(SkillMcpTools::change).toList());
        if (changes.omitted() > 0) {
          out.put("changesOmitted", changes.omitted());
        }
      }
      out.put("files", export.files().stream().map(SkillMcpTools::file).toList());
      out.put("notice", SkillService.AGENT_NOTICE);
      return out;
    });
  }

  /** list_skills 의 latestChange — revisionNo · at · summary(요약이 없는 옛 리비전이면 null) */
  private static Map<String, Object> latestChange(SkillViews.Change c) {
    if (c == null) {
      return null;
    }
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("revisionNo", c.revisionNo());
    m.put("at", McpTime.format(c.at()));
    m.put("summary", c.summary());
    return m;
  }

  /** get_skill 의 changes[] 한 줄 — revisionNo · at · by · kind · summary(되돌림이면 restoredFrom 도) */
  private static Map<String, Object> change(SkillViews.Change c) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("revisionNo", c.revisionNo());
    m.put("at", McpTime.format(c.at()));
    m.put("by", c.by());
    m.put("kind", c.kind());
    if (c.restoredFrom() != null) {
      m.put("restoredFrom", c.restoredFrom());
    }
    m.put("summary", c.summary());
    return m;
  }

  private static Map<String, Object> file(SkillViews.File f) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("path", f.path());
    m.put("content", f.content());
    return m;
  }
}
