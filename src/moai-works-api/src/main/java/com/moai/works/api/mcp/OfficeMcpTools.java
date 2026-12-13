package com.moai.works.api.mcp;

import java.util.Map;

import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import com.moai.works.api.office.OfficeService;
import com.moai.works.api.security.access.ProjectContext;
import com.moai.works.api.workspace.Permission;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 팀 사무실 보기 MCP 도구({@code get_project_office}) — 일감 입구({@code /mcp/issue}). PM 세션이 정기 점검에서 세션별 진행 · 쏠림 · 막힘 ·
 * 확인 대기를 한 번에 본다(2026-12-13, 일감 #1058). REST {@code GET …/office} 와 같은 {@link OfficeService} · 같은 판정({@code issue.read}).
 */
@Component
public class OfficeMcpTools {

  private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
  };

  private final McpScope scope;
  private final OfficeService office;
  private final JsonMapper json;

  public OfficeMcpTools(McpScope scope, OfficeService office, JsonMapper json) {
    this.scope = scope;
    this.office = office;
    this.json = McpTime.mapper(json);
  }

  @Tool(name = "get_project_office", description = "팀 사무실(프로젝트) 한눈에 — 에이전트(세션)마다 mood(OVERLOADED 쏠림 · WORKING 일하는 중 · "
      + "BLOCKED 막힘: 열린 일감이 모두 보류 · 확인 대기 · WAITING 등록만 · IDLE 열린 일감 없음) · open · openByStatus · overdue · sharePercent(몫) · "
      + "loadRatio(평균의 배수) · now(지금 하는 일감) · next(6건) · modules(맡은 모듈 = 열린 일감의 모듈) · done7d · hours7d · "
      + "waits(막힘 · 대기의 까닭: HOLD 보류 까닭 · REVIEW 기다리는 관리자 · PREDECESSOR 열린 앞 일감 blockedBy · NOT_STARTED 등록만, since 부터) · waitCounts, 사람(humans — 관리하는 "
      + "일감 · 나에게 온 확인요청 · 주인인 에이전트), modules(모듈 × 에이전트). 쏠림 = 열린 일감이 있는 에이전트가 둘 이상이고 평균의 2배 이상이거나 몫 50% 이상. "
      + "일을 나누거나 막힌 일감을 풀 때 먼저 본다.")
  public Map<String, Object> getProjectOffice(@ToolParam(description = "프로젝트 key") String project,
      @ToolParam(required = false, description = McpScope.WORKSPACE_PARAM) String workspace, ToolContext toolContext) {
    return McpScope.run(() -> {
      ProjectContext ctx = McpScope.require(scope.project(toolContext, workspace, project), Permission.ISSUE_READ);
      Map<String, Object> out = json.convertValue(office.office(ctx), MAP);
      out.put("workspace", ctx.workspace().workspace().getSlug());
      return out;
    });
  }
}
