package com.moai.works.api.mcp;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import com.moai.works.api.common.ApiException;
import com.moai.works.api.mcpkey.McpKeyPrincipal;
import com.moai.works.api.project.Project;
import com.moai.works.api.project.ProjectAgentService;
import com.moai.works.api.project.ProjectRoleService;
import com.moai.works.api.project.ProjectService;
import com.moai.works.api.project.ProjectViews;
import com.moai.works.api.security.access.ProjectContext;
import com.moai.works.api.security.access.WorkspaceContext;
import com.moai.works.api.workspace.Permission;

/**
 * 프로젝트 관리 MCP 도구 — 만들기 · 설정 · 보관 · 되살리기 · 지우기 · 멤버(사람의 프로젝트 역할 · 에이전트). 프로젝트 관리 입구
 * ({@code /mcp/project})에만 있다(2026-11-29 사용자, 일감 #416: "없으면 만들어" · "해당 mcp 키가 프로젝트 관리 권한도 있으면 가능해야해" ·
 * "mcp 는 사용자와 연결되어 있잖아"). 키는 사람의 것이라(ADR-024) 키 주인이 화면에서 할 수 있는 프로젝트 관리를 Agent 도 한다 — moai-wiki 의
 * 위키 관리 도구(create_wiki · update_wiki · archive_wiki · restore_wiki · delete_wiki)와 같은 모양.
 *
 * <p>REST 와 같은 서비스 · 같은 권한 코드 · 같은 규칙:
 * <ul>
 *   <li>{@code create_project} — 워크스페이스의 {@code project.create}. 주소 규칙 · 예약어 · 겹침은 서비스가 본다</li>
 *   <li>{@code update_project} — {@code project.manage}. 주지 않은 값은 그대로(REST 는 설정 전부를 보낸다)</li>
 *   <li>{@code archive_project} · {@code restore_project} · {@code delete_project} — {@code project.delete}. 삭제는 보관한 프로젝트만,
 *       {@code confirm} 에 key 를 다시(두 단계). 보관 · 삭제는 이유 필수(화면의 삭제는 이유를 받지 않는다 — MCP 는 받아 감사에)</li>
 *   <li>{@code set_project_member_roles} — {@code project.manage} + 권한 상승 방지(손대는 역할의 권한을 모두 가져야 — 서비스)</li>
 *   <li>{@code set_project_agent} — {@code project.manage}. 에이전트는 이름표일 뿐 권한이 없다</li>
 * </ul>
 * 프로젝트는 {@link McpScope} 가 정하고(독자가 아니면 404, 보관한 것은 관리하는 사람에게만), 한 사람은 키 주인, 감사는 REST 와 같은 이름에
 * {@code via: MCP}. 워크스페이스의 멤버 · 역할 · 설정은 여기서 다루지 않는다(웹에서만).
 */
@Component
public class ProjectManageMcpTools {

  private static final String VIA = "MCP";
  private static final String PROJECT_PARAM = "프로젝트 key (list_projects 의 key — 보관한 것은 archived=true 로 본다)";
  private static final String VISIBILITY = "공개 범위 — WORKSPACE(워크스페이스 멤버 모두가 읽는다) · RESTRICTED(프로젝트 역할을 받은 멤버와 "
      + "소유자 · 관리자만)";

  private final McpScope scope;
  private final ProjectService projects;
  private final ProjectRoleService roles;
  private final ProjectAgentService agents;

  public ProjectManageMcpTools(McpScope scope, ProjectService projects, ProjectRoleService roles, ProjectAgentService agents) {
    this.scope = scope;
    this.projects = projects;
    this.roles = roles;
    this.agents = agents;
  }

  @Tool(name = "create_project", description = "워크스페이스에 새 프로젝트를 만든다 — 키 주인이 화면에서 만드는 것과 같다(워크스페이스 권한 "
      + "project.create). key 는 주소 이름이라 만든 뒤 바꿀 수 없다. 사용자가 프로젝트를 만들라고 했을 때만 부른다. 결과: project(key · name · "
      + "description · visibility · status · myRoles · myPermissions) · workspace. 오류: INVALID_PROJECT_KEY · RESERVED_PROJECT_KEY · "
      + "PROJECT_KEY_TAKEN · PERMISSION_REQUIRED.")
  public Map<String, Object> createProject(
      @ToolParam(description = "주소 이름 — 영문 소문자로 시작하는 2~32자(소문자 · 숫자 · 하이픈, 하이픈으로 끝나지 않음). 만든 뒤 바꿀 수 없다")
      String key,
      @ToolParam(description = "이름(100자까지)") String name,
      @ToolParam(required = false, description = "설명(1000자까지)") String description,
      @ToolParam(required = false, description = VISIBILITY + ". 비우면 WORKSPACE") String visibility,
      @ToolParam(required = false, description = "워크스페이스 slug(list_workspaces 의 slug) — 키로 일할 수 있는 워크스페이스가 하나면 "
          + "비워도 된다") String workspace,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.PROJECT_CREATE);
      String projectKey = key == null ? "" : key.trim();
      // REST 의 입력 검사(@Size(min = 2, max = 32))와 같은 한도 — 주소 규칙은 서비스가 본다
      if (projectKey.length() < 2 || projectKey.length() > 32) {
        throw ApiException.badRequest("INVALID_PROJECT_KEY",
            "주소 이름은 영문 소문자로 시작하는 2~32자(소문자 · 숫자 · 하이픈)이고 하이픈으로 끝날 수 없습니다.");
      }
      ProjectViews.Detail d = projects.create(ws, projectKey, requireName(name), text(description, 1000, "설명"),
          visibility(visibility, Project.Visibility.WORKSPACE), McpScope.actor(p), VIA);
      return view(ws, d, "프로젝트를 만들었습니다.");
    });
  }

  @Tool(name = "update_project", description = "프로젝트의 이름 · 설명 · 공개 범위를 고친다(권한 project.manage). 주지 않은 값은 그대로 "
      + "둔다(설명은 빈 글이면 지운다). RESTRICTED 로 좁히면 키 주인도 독자가 아니게 될 수 있다. 사용자가 고치라고 했을 때만 부른다. "
      + "결과: 고친 뒤의 project.")
  public Map<String, Object> updateProject(
      @ToolParam(description = PROJECT_PARAM) String project,
      @ToolParam(required = false, description = "새 이름(100자까지) — 비우면 그대로") String name,
      @ToolParam(required = false, description = "새 설명(1000자까지) — 비우면 그대로, 빈 글이면 지운다") String description,
      @ToolParam(required = false, description = VISIBILITY + ". 비우면 그대로") String visibility,
      @ToolParam(required = false, description = McpScope.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      ProjectContext ctx = McpScope.require(scope.project(toolContext, workspace, project), Permission.PROJECT_MANAGE);
      Project now = ctx.project();
      ProjectViews.Detail d = projects.update(ctx, name == null ? now.getName() : requireName(name),
          description == null ? now.getDescription() : text(description, 1000, "설명"),
          visibility(visibility, now.getVisibility()), McpScope.actor(p), VIA);
      return view(ctx.workspace(), d, "프로젝트 설정을 고쳤습니다.");
    });
  }

  @Tool(name = "archive_project", description = "프로젝트를 보관한다 — 독자 모두에게서 사라진다(목록 · 일감 · MCP 읽기). 되돌릴 수 있다"
      + "(restore_project). 권한 project.delete(화면과 같다). 이유를 적는다(감사에 남는다). 사용자가 보관하라고 했을 때만 부른다. 이미 "
      + "보관했으면 PROJECT_ALREADY_ARCHIVED.")
  public Map<String, Object> archiveProject(
      @ToolParam(description = PROJECT_PARAM) String project,
      @ToolParam(description = "보관하는 이유(1~500자, 감사에 남는다)") String reason,
      @ToolParam(required = false, description = McpScope.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      ProjectContext ctx = McpScope.require(scope.project(toolContext, workspace, project), Permission.PROJECT_DELETE);
      ProjectViews.Detail d = projects.archive(ctx, requireReason(reason), McpScope.actor(p), VIA);
      return view(ctx.workspace(), d, "프로젝트를 보관했습니다 — 독자에게 보이지 않습니다.");
    });
  }

  @Tool(name = "restore_project", description = "보관한 프로젝트를 되살린다 — 다시 독자에게 보인다. 권한 project.delete. 보관하지 않은 "
      + "프로젝트면 PROJECT_NOT_ARCHIVED. 사용자가 되살리라고 했을 때만 부른다.")
  public Map<String, Object> restoreProject(
      @ToolParam(description = PROJECT_PARAM) String project,
      @ToolParam(required = false, description = McpScope.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      ProjectContext ctx = McpScope.require(scope.project(toolContext, workspace, project), Permission.PROJECT_DELETE);
      ProjectViews.Detail d = projects.restore(ctx, McpScope.actor(p), VIA);
      return view(ctx.workspace(), d, "프로젝트를 되살렸습니다.");
    });
  }

  @Tool(name = "delete_project", description = "보관한 프로젝트를 지운다 — 누구에게도 보이지 않고 되돌릴 수 없다. 화면과 같이 두 단계다: "
      + "먼저 archive_project 로 보관하고, confirm 에 프로젝트 key 를 다시 넣는다. 보관하지 않았으면 PROJECT_NOT_ARCHIVED, key 가 다르면 "
      + "CONFIRM_MISMATCH. 이유를 적는다(감사에 남는다). 권한 project.delete. 사용자가 지우라고 분명히 했을 때만 부른다.")
  public Map<String, Object> deleteProject(
      @ToolParam(description = PROJECT_PARAM) String project,
      @ToolParam(description = "확인 — 지울 프로젝트의 key 를 똑같이 넣는다") String confirm,
      @ToolParam(description = "지우는 이유(1~500자, 감사에 남는다)") String reason,
      @ToolParam(required = false, description = McpScope.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      ProjectContext ctx = McpScope.require(scope.project(toolContext, workspace, project), Permission.PROJECT_DELETE);
      projects.delete(ctx, confirm == null ? "" : confirm.trim(), McpScope.actor(p), VIA, requireReason(reason));
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("workspace", ctx.workspace().workspace().getSlug());
      result.put("key", ctx.project().getKey());
      result.put("status", Project.Status.DELETED.name());
      result.put("message", "프로젝트를 지웠습니다.");
      return result;
    });
  }

  @Tool(name = "list_project_members", description = "프로젝트의 멤버 — 사람(people: username · displayName · roles(프로젝트 역할) · "
      + "workspaceOwner(워크스페이스 소유자 — 늘 프로젝트 관리자, 바꿀 수 없다))과 에이전트(agents: name · owner(주인 아이디) · "
      + "description · active · source(AUTO 일감에서 · MANUAL 손으로) · openIssues · totalIssues · rowVersion). 프로젝트 역할은 "
      + "project-reader(독자) · project-editor(편집자) · project-curator(큐레이터) · project-admin(프로젝트 관리자). 권한 issue.read.")
  public Map<String, Object> listProjectMembers(
      @ToolParam(description = PROJECT_PARAM) String project,
      @ToolParam(required = false, description = McpScope.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      ProjectContext ctx = McpScope.require(scope.project(toolContext, workspace, project), Permission.ISSUE_READ);
      List<Map<String, Object>> people = roles.list(ctx).stream().map(h -> {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("username", h.username());
        m.put("displayName", h.displayName());
        m.put("roles", h.roles());
        if (h.workspaceOwner()) {
          m.put("workspaceOwner", true);
        }
        return m;
      }).toList();
      List<Map<String, Object>> agentRows = agents.list(ctx).stream().map(ProjectManageMcpTools::agent).toList();
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("project", ctx.project().getKey());
      result.put("people", people);
      result.put("agents", agentRows);
      return result;
    });
  }

  @Tool(name = "set_project_member_roles", description = "워크스페이스 멤버 한 사람의 프로젝트 역할을 원하는 것 전부로 바꾼다(권한 "
      + "project.manage) — 빈 목록이면 모두 뺀다. 화면과 같은 규칙: 자기 권한 밖의 역할은 주거나 뺄 수 없다(ESCALATION_DENIED), "
      + "워크스페이스 소유자는 바꿀 수 없다(WORKSPACE_OWNER_FIXED), 지금 멤버가 아니면 MEMBER_NOT_FOUND. 받은 사람에게 알림이 간다. "
      + "워크스페이스 역할 · 멤버 초대는 여기서 하지 않는다(웹에서). 사용자가 바꾸라고 했을 때만 부른다. 결과: username · roles.")
  public Map<String, Object> setProjectMemberRoles(
      @ToolParam(description = PROJECT_PARAM) String project,
      @ToolParam(description = "그 사람의 아이디(username — list_project_members 의 username)") String username,
      @ToolParam(description = "원하는 프로젝트 역할 전부 — project-reader · project-editor · project-curator · project-admin "
          + "가운데(쉼표 글 또는 배열, 빈 목록이면 모두 뺀다)") List<String> roles,
      @ToolParam(required = false, description = McpScope.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      ProjectContext ctx = McpScope.require(scope.project(toolContext, workspace, project), Permission.PROJECT_MANAGE);
      Set<String> wanted = new LinkedHashSet<>();
      if (roles != null) {
        roles.stream().filter(r -> r != null && !r.isBlank()).map(r -> r.trim().toLowerCase(Locale.ROOT)).forEach(wanted::add);
      }
      if (wanted.size() > 4) {
        throw ApiException.badRequest("INVALID_ARGUMENT", "프로젝트 역할은 4개까지입니다.").with("field", "roles");
      }
      UUID target = this.roles.memberId(ctx, username);
      List<String> after = this.roles.setRoles(ctx, target, wanted, McpScope.actor(p), VIA);
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("project", ctx.project().getKey());
      result.put("username", username.trim());
      result.put("roles", after);
      return result;
    });
  }

  @Tool(name = "set_project_agent", description = "프로젝트의 에이전트 멤버(일감의 agentSession 이름표)를 더하거나 고친다(권한 "
      + "project.manage). name 이 없으면 새로 더하고(대소문자 없이 같은 이름이면 그것을 고친다), 있으면 준 것만 바꾼다 — owner(그 에이전트를 "
      + "돌리는 MCP 키 주인의 아이디 — 이 프로젝트의 독자여야 한다, 새로 더할 때 비우면 키 주인) · description(200자까지, 빈 글이면 지움) · "
      + "active(false 면 쓰지 않음). 이름은 바꿀 수 없고 지우기는 없다. 에이전트는 권한이 없다 — 주인의 키로 주인의 권한만큼 일한다. 사용자가 "
      + "바꾸라고 했을 때만 부른다. 결과: agent · created.")
  public Map<String, Object> setProjectAgent(
      @ToolParam(description = PROJECT_PARAM) String project,
      @ToolParam(description = "에이전트 세션 이름(1~100자) — 일감의 agentSession 과 같은 이름") String name,
      @ToolParam(required = false, description = "주인의 아이디(username)") String owner,
      @ToolParam(required = false, description = "설명(200자까지). 빈 글이면 지운다") String description,
      @ToolParam(required = false, description = "false 면 쓰지 않음, true 면 다시 씀") Boolean active,
      @ToolParam(required = false, description = McpScope.WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return McpScope.run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      ProjectContext ctx = McpScope.require(scope.project(toolContext, workspace, project), Permission.PROJECT_MANAGE);
      String n = name == null ? "" : name.trim();
      ProjectViews.Agent existing = agents.list(ctx).stream().filter(a -> a.name().equalsIgnoreCase(n)).findFirst().orElse(null);
      ProjectViews.Agent result;
      boolean created = existing == null;
      if (created) {
        result = agents.create(ctx, name, owner, description, McpScope.actor(p), VIA);
        if (Boolean.FALSE.equals(active)) {
          result = agents.update(ctx, result.id(), Map.of("active", false), McpScope.actor(p), VIA);
        }
      } else {
        Map<String, Object> body = new LinkedHashMap<>();
        if (owner != null) {
          body.put("owner", owner);
        }
        if (description != null) {
          body.put("description", description);
        }
        if (active != null) {
          body.put("active", active);
        }
        result = agents.update(ctx, existing.id(), body, McpScope.actor(p), VIA);
      }
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("project", ctx.project().getKey());
      out.put("agent", agent(result));
      out.put("created", created);
      return out;
    });
  }

  // ── 값 ─────────────────────────────────────────────────────────────

  private static Map<String, Object> view(WorkspaceContext ws, ProjectViews.Detail d, String message) {
    Map<String, Object> project = new LinkedHashMap<>();
    project.put("key", d.key());
    project.put("name", d.name());
    project.put("description", d.description());
    project.put("visibility", d.visibility().name());
    project.put("status", d.status().name());
    project.put("issueCount", d.issueCount());
    project.put("myRoles", d.myRoles());
    project.put("myPermissions", d.myPermissions());
    project.put("updatedAt", McpTime.format(d.updatedAt()));
    if (d.archivedAt() != null) {
      project.put("archivedAt", McpTime.format(d.archivedAt()));
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("workspace", ws.workspace().getSlug());
    result.put("project", project);
    result.put("message", message);
    return result;
  }

  private static Map<String, Object> agent(ProjectViews.Agent a) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("name", a.name());
    m.put("owner", a.owner() == null ? null : a.owner().username());
    m.put("description", a.description());
    m.put("active", a.active());
    m.put("source", a.source().name());
    m.put("openIssues", a.openIssues());
    m.put("totalIssues", a.totalIssues());
    m.put("rowVersion", a.rowVersion());
    return m;
  }

  /** REST 의 {@code @NotBlank @Size(max = 100)} 과 같다 */
  private static String requireName(String name) {
    String clean = name == null ? "" : name.trim();
    if (clean.isEmpty() || clean.length() > 100) {
      throw ApiException.badRequest("INVALID_REQUEST", "이름은 1~100자입니다.");
    }
    return clean;
  }

  private static String requireReason(String reason) {
    String why = reason == null ? "" : reason.trim();
    if (why.isEmpty()) {
      throw ApiException.badRequest("REASON_REQUIRED", "이유를 적으십시오.");
    }
    if (why.length() > 500) {
      throw ApiException.badRequest("INVALID_REQUEST", "이유는 500자까지입니다.");
    }
    return why;
  }

  private static String text(String value, int max, String label) {
    if (value != null && value.trim().length() > max) {
      throw ApiException.badRequest("INVALID_REQUEST", label + "은(는) " + max + "자까지입니다.");
    }
    return value;
  }

  private static Project.Visibility visibility(String value, Project.Visibility fallback) {
    if (value == null || value.isBlank()) {
      return fallback;
    }
    try {
      return Project.Visibility.valueOf(value.trim().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException e) {
      throw ApiException.badRequest("INVALID_ARGUMENT", "visibility 는 WORKSPACE · RESTRICTED 가운데 하나입니다: " + value)
          .with("field", "visibility");
    }
  }
}
