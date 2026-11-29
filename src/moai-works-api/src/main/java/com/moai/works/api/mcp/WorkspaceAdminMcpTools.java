package com.moai.works.api.mcp;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.regex.Pattern;

import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import com.moai.works.api.account.UserProfile;
import com.moai.works.api.account.UserProfileRepository;
import com.moai.works.api.common.ApiException;
import com.moai.works.api.mcpkey.McpKeyPrincipal;
import com.moai.works.api.security.access.CurrentUser;
import com.moai.works.api.security.access.WorkspaceContext;
import com.moai.works.api.workspace.BuiltinRole;
import com.moai.works.api.workspace.InvitationService;
import com.moai.works.api.workspace.JoinRequestService;
import com.moai.works.api.workspace.MembershipService;
import com.moai.works.api.workspace.Permission;
import com.moai.works.api.workspace.RoleService;
import com.moai.works.api.workspace.Workspace;
import com.moai.works.api.workspace.WorkspaceService;
import com.moai.works.api.workspace.WorkspaceViews;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 워크스페이스 관리 MCP 도구 — 설정 · 역할과 권한 · 멤버 · 초대 · 가입 신청 · 나가기. 워크스페이스 관리 입구({@code /mcp/admin})에만 있다
 * (2026-11-29 ADR-031, 일감 #417 — 사용자: "그외 가입신청관리, 역할과 권한관리, 설정, … 모두 멤버관리까지 모두 MCP로 만들어  물론 관리쪽 mcp
 * 엔드포인트는 다르게"). 키는 사람의 것이라(ADR-024) 키 주인이 화면의 워크스페이스 관리에서 할 수 있는 일을 Agent 도 한다.
 *
 * <p>REST({@code WorkspaceController})와 같은 서비스 · 같은 권한 코드 · 같은 규칙:
 * <ul>
 *   <li>{@code get_workspace} — {@code workspace.read}. {@code update_workspace} — {@code workspace.settings.manage}, 주지 않은 값은 그대로</li>
 *   <li>{@code list_roles} · {@code list_permissions} — {@code workspace.read}. {@code create_role} · {@code update_role} · {@code delete_role}
 *       — {@code role.manage} + 권한 상승 방지(넣거나 빼는 권한을 모두 가져야 · 소유자 전용 코드는 못 넣음 — {@code RoleService})</li>
 *   <li>{@code list_members} — {@code member.read}. {@code set_member_roles} — {@code member.role.assign} + 권한 상승 방지 · 소유자 보호 ·
 *       마지막 소유자({@code MembershipService}). 소유권 이전은 소유자 역할 주기({@code workspace.ownership.transfer} — 소유자만)다.
 *       {@code remove_member} — {@code member.remove}, 이유 필수</li>
 *   <li>{@code leave_workspace} — {@code workspace.read}, {@code confirm} 에 워크스페이스 주소 · 이유 필수(되돌릴 수 없다 — 키도 그 워크스페이스에
 *       닿지 않는다)</li>
 *   <li>{@code list_invitations} · {@code create_invitation} · {@code cancel_invitation} — {@code member.invite}(줄 역할은 권한 상승 방지).
 *       초대 링크(토큰 원문)는 돌려주지 않는다 — 메일로 가고, 받는 사람은 로그인해 받은 초대에서 수락한다</li>
 *   <li>{@code list_join_requests} · {@code approve_join_request} · {@code reject_join_request} — {@code member.request.review}</li>
 * </ul>
 * 워크스페이스는 {@link McpScope} 가 키 주인의 지금 멤버십으로 정하고, 한 사람은 키 주인, 감사는 REST 와 같은 이름에 {@code via: MCP}
 * (지우기 · 내보내기 · 나가기는 {@code reason} 도), 알림 값에 {@code via: MCP}. 사람은 아이디(username), 역할은 key, 초대는 이메일로 가리킨다.
 * 워크스페이스 삭제는 시스템 관리자의 일이다(시스템 관리 입구 — 일감 #418).
 */
@Component
public class WorkspaceAdminMcpTools {

  static final String VIA = "MCP";
  static final String WORKSPACE_PARAM = "워크스페이스 slug(list_workspaces 의 slug) — 키로 일할 수 있는 워크스페이스가 하나면 비워도 된다";
  private static final String ROLE_KEYS = "역할 key(list_roles 의 key — owner · admin · curator · member 또는 custom-…)";
  private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
  };
  private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

  private final McpScope scope;
  private final WorkspaceService workspaces;
  private final RoleService roles;
  private final MembershipService membership;
  private final InvitationService invitations;
  private final JoinRequestService joinRequests;
  private final UserProfileRepository users;
  private final JsonMapper json;

  public WorkspaceAdminMcpTools(McpScope scope, WorkspaceService workspaces, RoleService roles,
      MembershipService membership, InvitationService invitations, JoinRequestService joinRequests,
      UserProfileRepository users, JsonMapper json) {
    this.scope = scope;
    this.workspaces = workspaces;
    this.roles = roles;
    this.membership = membership;
    this.invitations = invitations;
    this.joinRequests = joinRequests;
    this.users = users;
    this.json = McpTime.mapper(json); // 결과의 시각은 한국 시간 ISO(일감 #204)
  }

  // ── 설정 ───────────────────────────────────────────────────────────

  @Tool(name = "get_workspace", description = "워크스페이스의 설정과 내 자리 — slug · name · description · kind(PERSONAL 개인 · TEAM 팀) · "
      + "visibility(PUBLIC 찾기에 보이고 신청을 받음 · PRIVATE 초대로만) · joinPolicy(APPROVAL 승인하면 가입 · AUTO 신청하면 바로) · "
      + "allowedJoinDomains(신청할 수 있는 이메일 도메인 — 비면 누구나) · defaultRoleKey(새 멤버의 역할) · status · memberCount · myRoles · "
      + "myPermissions(키 주인의 권한 코드). 권한 workspace.read.")
  public Map<String, Object> getWorkspace(
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.WORKSPACE_READ);
      return Map.of("workspace", detail(workspaces.detail(ws)));
    });
  }

  @Tool(name = "update_workspace", description = "워크스페이스 설정을 고친다(권한 workspace.settings.manage) — 주지 않은 값은 그대로 둔다"
      + "(설명은 빈 글이면 지운다, allowedJoinDomains 는 준 목록 전부로 — 빈 목록이면 누구나). 개인 워크스페이스는 PUBLIC 으로 바꿀 수 없고, "
      + "PRIVATE 이면 가입 방식은 늘 APPROVAL 이다. defaultRoleKey 는 있는 역할이고 owner 가 아니어야 한다(INVALID_DEFAULT_ROLE). 사용자가 "
      + "고치라고 했을 때만 부른다. 결과: 고친 뒤의 workspace.")
  public Map<String, Object> updateWorkspace(
      @ToolParam(required = false, description = "새 이름(100자까지) — 비우면 그대로") String name,
      @ToolParam(required = false, description = "새 설명(1000자까지) — 비우면 그대로, 빈 글이면 지운다") String description,
      @ToolParam(required = false, description = "PUBLIC · PRIVATE — 비우면 그대로") String visibility,
      @ToolParam(required = false, description = "APPROVAL · AUTO — 비우면 그대로") String joinPolicy,
      @ToolParam(required = false, description = "신청할 수 있는 이메일 도메인 전부(예: example.com) — 주면 이 목록으로 바꾼다, 빈 목록이면 "
          + "누구나") List<String> allowedJoinDomains,
      @ToolParam(required = false, description = "새 멤버의 역할 key — 비우면 그대로") String defaultRoleKey,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.WORKSPACE_SETTINGS_MANAGE);
      Workspace now = ws.workspace();
      Workspace.Visibility vis = visibility == null || visibility.isBlank() ? now.getVisibility()
          : enumValue(Workspace.Visibility.class, visibility, "visibility");
      Workspace.JoinPolicy policy = joinPolicy == null || joinPolicy.isBlank() ? now.getJoinPolicy()
          : enumValue(Workspace.JoinPolicy.class, joinPolicy, "joinPolicy");
      if (now.getKind() == Workspace.Kind.PERSONAL && vis == Workspace.Visibility.PUBLIC) {
        throw ApiException.badRequest("INVALID_REQUEST", "개인 워크스페이스는 공개하거나 가입 신청을 받을 수 없습니다");
      }
      List<String> domains = allowedJoinDomains == null ? now.getAllowedJoinDomains()
          : allowedJoinDomains.stream().filter(d -> d != null && !d.isBlank()).map(String::trim).toList();
      String role = defaultRoleKey == null || defaultRoleKey.isBlank() ? now.getDefaultRoleKey() : defaultRoleKey.trim();
      WorkspaceViews.Detail d = workspaces.updateSettings(ws, name == null ? now.getName() : requireName(name),
          description == null ? now.getDescription() : text(description, 1000, "설명"), vis, policy, domains, role,
          currentUser(users, p), VIA);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", detail(d));
      out.put("message", "워크스페이스 설정을 고쳤습니다.");
      return out;
    });
  }

  // ── 역할과 권한 ────────────────────────────────────────────────────

  @Tool(name = "list_permissions", description = "권한 코드 카탈로그 — permissions(code · ownerOnly(소유자 전용 — 역할에 넣을 수 없다) · "
      + "mine(키 주인이 이 워크스페이스에서 가진 것 — 역할에 넣거나 뺄 수 있는 것은 이것뿐))와 기본 역할(builtinRoles: key · name · "
      + "description · permissions). 역할을 만들거나 고치기 전에 본다. 권한 workspace.read.")
  public Map<String, Object> listPermissions(
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.WORKSPACE_READ);
      List<Map<String, Object>> codes = Arrays.stream(Permission.values()).map(perm -> {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", perm.code());
        m.put("ownerOnly", perm.ownerOnly());
        m.put("mine", ws.has(perm));
        return m;
      }).toList();
      List<Map<String, Object>> builtin = Arrays.stream(BuiltinRole.values()).map(r -> {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", r.key());
        m.put("name", r.displayName());
        m.put("description", r.description());
        m.put("permissions", r.permissions().stream().map(Permission::code).sorted().toList());
        return m;
      }).toList();
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("permissions", codes);
      out.put("builtinRoles", builtin);
      return out;
    });
  }

  @Tool(name = "list_roles", description = "워크스페이스의 역할 — 기본 역할(builtin: owner 소유자 · admin 관리자 · curator 큐레이터 · member "
      + "멤버 — 바꾸거나 지울 수 없다)과 사용자 정의 역할(key custom-…). 줄마다 key · name · description · builtin · permissions · "
      + "memberCount(이 역할을 가진 멤버 수). 권한 workspace.read.")
  public Map<String, Object> listRoles(
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.WORKSPACE_READ);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("roles", workspaces.roles(ws).stream().map(r -> json.convertValue(r, MAP)).toList());
      return out;
    });
  }

  @Tool(name = "create_role", description = "사용자 정의 역할을 만든다(권한 role.manage) — 화면과 같은 규칙: 넣는 권한 코드는 키 주인이 모두 "
      + "가진 것이어야 하고(ESCALATION_DENIED), 소유자 전용 코드는 넣을 수 없다(OWNER_ONLY_PERMISSION), 하나 이상(PERMISSION_REQUIRED_IN_ROLE), "
      + "모르는 코드는 UNKNOWN_PERMISSION. 코드는 list_permissions 로 본다. key 는 서버가 정한다(custom-…). 사용자가 만들라고 했을 때만 "
      + "부른다. 결과: role.")
  public Map<String, Object> createRole(
      @ToolParam(description = "이름(100자까지)") String name,
      @ToolParam(required = false, description = "설명(500자까지)") String description,
      @ToolParam(description = "넣을 권한 코드 전부(쉼표 글 또는 배열, 예: workspace.read,issue.read)") List<String> permissions,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.ROLE_MANAGE);
      WorkspaceViews.Role role = roles.create(ws, requireName(name), text(description, 500, "설명"), codes(permissions),
          McpScope.actor(p), VIA);
      return roleResult(ws, role, "역할을 만들었습니다.");
    });
  }

  @Tool(name = "update_role", description = "사용자 정의 역할의 이름 · 설명 · 권한을 고친다(권한 role.manage) — 주지 않은 값은 그대로, "
      + "permissions 는 준 목록 전부로 바꾼다. 기본 역할은 바꿀 수 없다(BUILTIN_ROLE). 그 역할의 지금 권한과 새 권한을 키 주인이 모두 가져야 "
      + "한다(ESCALATION_DENIED — 더 큰 역할을 줄일 수 없다). 그 역할을 가진 멤버의 권한이 다음 요청부터 바뀐다. 사용자가 고치라고 했을 때만 "
      + "부른다. 결과: role.")
  public Map<String, Object> updateRole(
      @ToolParam(description = "고칠 역할 key(custom-…)") String role,
      @ToolParam(required = false, description = "새 이름(100자까지) — 비우면 그대로") String name,
      @ToolParam(required = false, description = "새 설명(500자까지) — 비우면 그대로, 빈 글이면 지운다") String description,
      @ToolParam(required = false, description = "권한 코드 전부(쉼표 글 또는 배열) — 비우면 그대로") List<String> permissions,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.ROLE_MANAGE);
      String key = role == null ? "" : role.trim();
      WorkspaceViews.Role now = workspaces.roles(ws).stream().filter(r -> r.key().equals(key)).findFirst()
          .orElseThrow(() -> ApiException.notFound("ROLE_NOT_FOUND", "역할이 없습니다: " + key));
      WorkspaceViews.Role updated = roles.update(ws, key, name == null ? now.name() : requireName(name),
          description == null ? now.description() : text(description, 500, "설명"),
          permissions == null ? Set.copyOf(now.permissions()) : codes(permissions), McpScope.actor(p), VIA);
      return roleResult(ws, updated, "역할을 고쳤습니다.");
    });
  }

  @Tool(name = "delete_role", description = "사용자 정의 역할을 지운다(권한 role.manage) — 되돌릴 수 없다. 그 역할을 가진 멤버가 있으면 "
      + "ROLE_IN_USE(먼저 set_member_roles 로 바꾼다), 새 멤버의 기본 역할이면 ROLE_IS_DEFAULT, 기본 역할은 BUILTIN_ROLE, 그 역할의 권한을 "
      + "모두 갖지 않았으면 ESCALATION_DENIED. 이유를 적는다(감사에 남는다). 사용자가 지우라고 분명히 했을 때만 부른다.")
  public Map<String, Object> deleteRole(
      @ToolParam(description = "지울 역할 key(custom-…)") String role,
      @ToolParam(description = "지우는 이유(1~500자, 감사에 남는다)") String reason,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.ROLE_MANAGE);
      String key = role == null ? "" : role.trim();
      roles.delete(ws, key, McpScope.actor(p), VIA, requireReason(reason));
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("role", key);
      out.put("deleted", true);
      out.put("message", "역할을 지웠습니다.");
      return out;
    });
  }

  // ── 멤버 ───────────────────────────────────────────────────────────

  @Tool(name = "list_members", description = "워크스페이스의 멤버 — 줄마다 username · displayName · email · status(ACTIVE · SUSPENDED) · "
      + "joinedVia(가입 경로) · joinedAt · roles(역할 key). 권한 member.read.")
  public Map<String, Object> listMembers(
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MEMBER_READ);
      List<Map<String, Object>> rows = workspaces.members(ws).stream().map(m -> {
        Map<String, Object> row = json.convertValue(m, MAP);
        row.remove("userId");
        return row;
      }).toList();
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("members", rows);
      return out;
    });
  }

  @Tool(name = "set_member_roles", description = "멤버 한 사람의 워크스페이스 역할을 원하는 것 전부로 바꾼다(권한 member.role.assign) — "
      + "하나 이상(ROLE_REQUIRED). 화면과 같은 규칙: 주거나 빼는 역할의 권한을 키 주인이 모두 가져야 하고(ESCALATION_DENIED), 소유자 역할을 "
      + "주고 빼는 것(소유권 이전)과 소유자의 역할을 바꾸는 것은 소유자만(OWNER_ONLY · OWNER_PROTECTED), 마지막 소유자의 소유자 역할은 뺄 수 "
      + "없다(LAST_OWNER). 받은 사람에게 알림이 간다. 사용자가 바꾸라고 했을 때만 부른다. 결과: username · roles.")
  public Map<String, Object> setMemberRoles(
      @ToolParam(description = "그 사람의 아이디(username — list_members 의 username)") String username,
      @ToolParam(description = "원하는 " + ROLE_KEYS + " 전부(쉼표 글 또는 배열)") List<String> roles,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MEMBER_ROLE_ASSIGN);
      Set<String> wanted = new LinkedHashSet<>();
      if (roles != null) {
        roles.stream().filter(r -> r != null && !r.isBlank()).map(r -> r.trim().toLowerCase(Locale.ROOT)).forEach(wanted::add);
      }
      UUID target = workspaces.memberId(ws, username);
      Set<String> after = membership.setRoles(ws, target, wanted, McpScope.actor(p), VIA);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("username", username.trim());
      out.put("roles", List.copyOf(after));
      return out;
    });
  }

  @Tool(name = "remove_member", description = "멤버를 워크스페이스에서 내보낸다(권한 member.remove) — 그 사람의 프로젝트 역할도 빠지고 "
      + "되돌릴 수 없다(다시 들어오려면 초대 · 가입 신청). 자기 자신은 USE_LEAVE(leave_workspace), 소유자는 소유자만(OWNER_PROTECTED), "
      + "마지막 소유자는 LAST_OWNER. 내보낸 사람에게 알림이 간다. 이유를 적는다(감사에 남는다). 사용자가 내보내라고 분명히 했을 때만 부른다.")
  public Map<String, Object> removeMember(
      @ToolParam(description = "내보낼 사람의 아이디(username)") String username,
      @ToolParam(description = "내보내는 이유(1~500자, 감사에 남는다)") String reason,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MEMBER_REMOVE);
      String why = requireReason(reason);
      UUID target = workspaces.memberId(ws, username);
      membership.removeMember(ws, target, McpScope.actor(p), VIA, why);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("username", username.trim());
      out.put("removed", true);
      out.put("message", "멤버를 내보냈습니다.");
      return out;
    });
  }

  @Tool(name = "leave_workspace", description = "키 주인이 워크스페이스에서 나간다 — 되돌릴 수 없고, 나가면 이 키로도 그 워크스페이스에 "
      + "닿지 않는다. 개인 워크스페이스는 나갈 수 없고(PERSONAL_WORKSPACE), 마지막 소유자도 못 나간다(LAST_OWNER — 먼저 다른 사람에게 소유자 "
      + "역할을 준다). confirm 에 워크스페이스 slug 를 다시 넣는다(다르면 CONFIRM_MISMATCH). 이유를 적는다. 권한 workspace.read. 사용자가 "
      + "나가라고 분명히 했을 때만 부른다.")
  public Map<String, Object> leaveWorkspace(
      @ToolParam(description = "나갈 워크스페이스 slug") String workspace,
      @ToolParam(description = "확인 — 그 slug 를 똑같이 넣는다") String confirm,
      @ToolParam(description = "나가는 이유(1~500자, 감사에 남는다)") String reason,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      if (workspace == null || workspace.isBlank()) {
        throw ApiException.badRequest("INVALID_ARGUMENT", "나갈 워크스페이스 slug 를 넣으십시오.").with("field", "workspace");
      }
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.WORKSPACE_READ);
      if (!ws.workspace().getSlug().equals(confirm == null ? "" : confirm.trim())) {
        throw ApiException.badRequest("CONFIRM_MISMATCH", "확인용 워크스페이스 주소가 맞지 않습니다.");
      }
      membership.leave(ws, McpScope.actor(p), VIA, requireReason(reason));
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("left", true);
      out.put("message", "워크스페이스에서 나갔습니다 — 이 키로도 더는 닿지 않습니다.");
      return out;
    });
  }

  // ── 초대 ───────────────────────────────────────────────────────────

  @Tool(name = "list_invitations", description = "기다리는 초대(아직 받지 않았고 기한 전) — 줄마다 email · roleKey · roleName · "
      + "invitedByName · message · status · createdAt · expiresAt(보낸 뒤 7일). 권한 member.invite.")
  public Map<String, Object> listInvitations(
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MEMBER_INVITE);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("invitations", invitations.pending(ws).stream().map(this::invitation).toList());
      return out;
    });
  }

  @Tool(name = "create_invitation", description = "이메일로 초대를 보낸다(권한 member.invite) — 그 이메일의 계정만 받을 수 있고 7일 뒤 "
      + "만료된다. 줄 역할의 권한을 키 주인이 모두 가져야 하고(ESCALATION_DENIED), 소유자 역할은 소유자만(OWNER_ONLY). 이미 멤버면 "
      + "ALREADY_MEMBER, 기다리는 초대가 있으면 INVITATION_PENDING. 초대 링크는 돌려주지 않는다 — 메일로 가고, 받는 사람은 로그인해 받은 "
      + "초대에서 수락한다. 사용자가 초대하라고 했을 때만 부른다. 결과: invitation.")
  public Map<String, Object> createInvitation(
      @ToolParam(description = "받는 사람 이메일(320자까지)") String email,
      @ToolParam(required = false, description = "줄 " + ROLE_KEYS + " — 비우면 새 멤버의 기본 역할(get_workspace 의 defaultRoleKey)")
      String role,
      @ToolParam(required = false, description = "초대 글(500자까지)") String message,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MEMBER_INVITE);
      String to = email == null ? "" : email.trim();
      if (to.length() > 320 || !EMAIL.matcher(to).matches()) {
        throw ApiException.badRequest("INVALID_ARGUMENT", "이메일이 올바르지 않습니다.").with("field", "email");
      }
      String roleKey = role == null || role.isBlank() ? ws.workspace().getDefaultRoleKey() : role.trim();
      WorkspaceViews.InvitationCreated created = invitations.create(ws, to, roleKey, text(message, 500, "초대 글"),
          currentUser(users, p), VIA);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("invitation", invitation(created.invitation()));
      out.put("message", "초대 메일을 보냈습니다 — 받는 사람이 로그인하면 받은 초대에 보입니다.");
      return out;
    });
  }

  @Tool(name = "cancel_invitation", description = "기다리는 초대를 취소한다(권한 member.invite) — 그 링크로는 더 들어올 수 없다. 초대는 "
      + "이메일로 가리킨다(list_invitations 의 email). 없으면 INVITATION_NOT_FOUND. 사용자가 취소하라고 했을 때만 부른다.")
  public Map<String, Object> cancelInvitation(
      @ToolParam(description = "초대한 이메일") String email,
      @ToolParam(required = false, description = "취소하는 이유(500자까지, 감사에 남는다)") String reason,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MEMBER_INVITE);
      String to = email == null ? "" : email.trim();
      WorkspaceViews.InvitationView pending = invitations.pending(ws).stream().filter(i -> i.email().equalsIgnoreCase(to))
          .findFirst().orElseThrow(() -> ApiException.notFound("INVITATION_NOT_FOUND", "기다리는 초대가 없습니다: " + to));
      WorkspaceViews.InvitationView done = invitations.revoke(ws, pending.id(), currentUser(users, p), VIA,
          text(reason, 500, "이유"));
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("invitation", invitation(done));
      out.put("message", "초대를 취소했습니다.");
      return out;
    });
  }

  // ── 가입 신청 ──────────────────────────────────────────────────────

  @Tool(name = "list_join_requests", description = "기다리는 가입 신청 — 줄마다 username · displayName · email · message · status · "
      + "requestedAt. 신청은 아이디(username)로 가리킨다. 권한 member.request.review.")
  public Map<String, Object> listJoinRequests(
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MEMBER_REQUEST_REVIEW);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("workspace", ws.workspace().getSlug());
      out.put("requests", workspaces.joinRequestViews(joinRequests.pending(ws)).stream().map(this::joinRequest).toList());
      return out;
    });
  }

  @Tool(name = "approve_join_request", description = "가입 신청을 승인한다(권한 member.request.review) — 그 사람이 멤버가 되고 알림이 "
      + "간다. 줄 역할의 권한을 키 주인이 모두 가져야 하고(ESCALATION_DENIED), 소유자 역할은 소유자만(OWNER_ONLY). 기다리는 신청이 없으면 "
      + "REQUEST_NOT_FOUND. 사용자가 승인하라고 했을 때만 부른다. 결과: request(status APPROVED · grantedRoleKey).")
  public Map<String, Object> approveJoinRequest(
      @ToolParam(description = "신청한 사람의 아이디(username — list_join_requests 의 username)") String username,
      @ToolParam(required = false, description = "줄 " + ROLE_KEYS + " — 비우면 새 멤버의 기본 역할") String role,
      @ToolParam(required = false, description = "메모(500자까지)") String note,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MEMBER_REQUEST_REVIEW);
      UUID id = pendingRequest(ws, username);
      var done = joinRequests.approve(ws, id, role == null || role.isBlank() ? null : role.trim(), text(note, 500, "메모"),
          McpScope.actor(p), VIA);
      return requestResult(ws, done, "가입 신청을 승인했습니다.");
    });
  }

  @Tool(name = "reject_join_request", description = "가입 신청을 거절한다(권한 member.request.review) — 신청한 사람에게 알림이 가고, "
      + "워크스페이스가 정한 날 수 동안 다시 신청할 수 없다. 기다리는 신청이 없으면 REQUEST_NOT_FOUND. 사용자가 거절하라고 했을 때만 부른다. "
      + "결과: request(status REJECTED).")
  public Map<String, Object> rejectJoinRequest(
      @ToolParam(description = "신청한 사람의 아이디(username)") String username,
      @ToolParam(required = false, description = "메모(500자까지)") String note,
      @ToolParam(required = false, description = WORKSPACE_PARAM) String workspace,
      ToolContext toolContext) {
    return run(() -> {
      McpKeyPrincipal p = scope.principal(toolContext);
      WorkspaceContext ws = McpScope.require(scope.workspace(toolContext, workspace), Permission.MEMBER_REQUEST_REVIEW);
      UUID id = pendingRequest(ws, username);
      var done = joinRequests.reject(ws, id, text(note, 500, "메모"), McpScope.actor(p), VIA);
      return requestResult(ws, done, "가입 신청을 거절했습니다.");
    });
  }

  // ── 값 ─────────────────────────────────────────────────────────────

  /** 서비스 · 엔티티가 던지는 잘못된 값 · 상태를 REST 와 같은 code 로(ApiExceptionHandler — INVALID_REQUEST · INVALID_STATE) */
  static Map<String, Object> run(Supplier<Map<String, Object>> body) {
    return McpScope.run(() -> {
      try {
        return body.get();
      } catch (IllegalArgumentException e) {
        throw ApiException.badRequest("INVALID_REQUEST", e.getMessage());
      } catch (IllegalStateException e) {
        throw ApiException.conflict("INVALID_STATE", e.getMessage());
      }
    });
  }

  /** 키 주인을 REST 의 로그인한 사람 모양으로 — 초대 · 설정 · 키 만료처럼 서비스가 {@link CurrentUser} 를 받는 일. IP 는 없다(MCP 의 다른 일과 같다) */
  static CurrentUser currentUser(UserProfileRepository users, McpKeyPrincipal p) {
    UserProfile u = users.findById(p.ownerUserId())
        .orElseThrow(() -> ApiException.forbidden("MCP_PRINCIPAL_INACTIVE", "키 주인 계정을 쓸 수 없는 상태입니다."));
    return new CurrentUser(u.getId(), u.getUsername(), u.getEmail(), u.getDisplayName(), u.getPlatformRoles(), null);
  }

  private UUID pendingRequest(WorkspaceContext ws, String username) {
    String v = username == null ? "" : username.trim();
    return workspaces.joinRequestViews(joinRequests.pending(ws)).stream()
        .filter(r -> !v.isEmpty() && v.equalsIgnoreCase(r.username())).findFirst().map(WorkspaceViews.JoinRequestView::id)
        .orElseThrow(() -> ApiException.notFound("REQUEST_NOT_FOUND", "기다리는 가입 신청이 없습니다: " + v));
  }

  private Map<String, Object> requestResult(WorkspaceContext ws, com.moai.works.api.workspace.JoinRequest done,
      String message) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("workspace", ws.workspace().getSlug());
    out.put("request", joinRequest(workspaces.joinRequestViews(List.of(done)).get(0)));
    out.put("message", message);
    return out;
  }

  private Map<String, Object> detail(WorkspaceViews.Detail d) {
    Map<String, Object> m = json.convertValue(d, MAP);
    m.remove("id");
    return m;
  }

  private Map<String, Object> invitation(WorkspaceViews.InvitationView v) {
    Map<String, Object> m = json.convertValue(v, MAP);
    m.remove("id");
    m.remove("workspaceSlug");
    m.remove("workspaceName");
    return m;
  }

  private Map<String, Object> joinRequest(WorkspaceViews.JoinRequestView v) {
    Map<String, Object> m = json.convertValue(v, MAP);
    m.remove("id");
    m.remove("userId");
    m.remove("workspaceSlug");
    m.remove("workspaceName");
    return m;
  }

  private Map<String, Object> roleResult(WorkspaceContext ws, WorkspaceViews.Role role, String message) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("workspace", ws.workspace().getSlug());
    out.put("role", json.convertValue(role, MAP));
    out.put("message", message);
    return out;
  }

  private static Set<String> codes(List<String> permissions) {
    Set<String> out = new LinkedHashSet<>();
    if (permissions != null) {
      permissions.stream().filter(c -> c != null && !c.isBlank()).map(String::trim).forEach(out::add);
    }
    return out;
  }

  private static <E extends Enum<E>> E enumValue(Class<E> type, String value, String field) {
    try {
      return Enum.valueOf(type, value.trim().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException e) {
      throw ApiException.badRequest("INVALID_ARGUMENT", field + " 는 " + Arrays.toString(type.getEnumConstants())
          + " 가운데 하나입니다: " + value).with("field", field);
    }
  }

  /** REST 의 {@code @NotBlank @Size(max = 100)} 과 같다 */
  static String requireName(String name) {
    String clean = name == null ? "" : name.trim();
    if (clean.isEmpty() || clean.length() > 100) {
      throw ApiException.badRequest("INVALID_REQUEST", "이름은 1~100자입니다.");
    }
    return clean;
  }

  static String requireReason(String reason) {
    String why = reason == null ? "" : reason.trim();
    if (why.isEmpty()) {
      throw ApiException.badRequest("REASON_REQUIRED", "이유를 적으십시오.");
    }
    if (why.length() > 500) {
      throw ApiException.badRequest("INVALID_REQUEST", "이유는 500자까지입니다.");
    }
    return why;
  }

  static String text(String value, int max, String label) {
    if (value != null && value.trim().length() > max) {
      throw ApiException.badRequest("INVALID_REQUEST", label + "은(는) " + max + "자까지입니다.");
    }
    return value;
  }
}
