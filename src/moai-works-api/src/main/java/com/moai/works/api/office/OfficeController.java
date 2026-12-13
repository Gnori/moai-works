package com.moai.works.api.office;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.moai.works.api.config.EndPointPaths;
import com.moai.works.api.project.ProjectService;
import com.moai.works.api.project.ProjectViews;
import com.moai.works.api.security.access.CurrentUser;
import com.moai.works.api.security.access.ProjectApi;
import com.moai.works.api.security.access.ProjectContext;
import com.moai.works.api.security.access.WorkspaceApi;
import com.moai.works.api.security.access.WorkspaceContext;
import com.moai.works.api.workspace.Permission;
import com.moai.works.api.workspace.WorkspaceService;
import com.moai.works.api.workspace.WorkspaceViews;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;

/**
 * 회사 빌리지 · 팀 사무실 (2026-12-13, 일감 #1058) — 읽기만 한다. 판정은 접근 어노테이션과 {@link OfficeService}.
 * 팀 사무실은 프로젝트의 독자 누구나({@code issue.read}), 빌리지는 워크스페이스 멤버 누구나({@code workspace.read}) — 빌리지에는 그 사람이 읽을 수 있는
 * 열린 프로젝트만 나온다. 그림 고르기(2026-12-14 일감 #1093): 팀 사무실 배경은 {@code project.manage}, 빌리지 바탕은 {@code workspace.settings.manage}.
 * 설정 PATCH 에 끼우지 않고 따로 둔다 — 설정 PATCH 는 칸 전체를 바꾸는 요청이라(MCP 도 같은 서비스) 끼우면 다른 경로로 고칠 때 고른 그림이 지워진다.
 */
@RestController
public class OfficeController {

  private final OfficeService office;
  private final ProjectService projects;
  private final WorkspaceService workspaces;

  public OfficeController(OfficeService office, ProjectService projects, WorkspaceService workspaces) {
    this.office = office;
    this.projects = projects;
    this.workspaces = workspaces;
  }

  /** @param value 고른 그림 이름 — 비우면(null · 빈 글) 자동 */
  public record SceneRequest(@Size(max = 20) String value) {
  }

  /** 팀 사무실 배경 고르기 — 빌리지 건물도 같이 바뀐다 */
  @PutMapping(EndPointPaths.V1 + "/workspaces/{workspace}/projects/{project}/office-theme")
  @ProjectApi(Permission.PROJECT_MANAGE)
  public ProjectViews.Detail officeTheme(ProjectContext ctx, CurrentUser user, @Valid @RequestBody SceneRequest r) {
    return projects.changeOfficeTheme(ctx, r.value(), user.actor());
  }

  /** 빌리지 바탕 고르기 */
  @PutMapping(EndPointPaths.V1 + "/workspaces/{workspace}/village-ground")
  @WorkspaceApi(Permission.WORKSPACE_SETTINGS_MANAGE)
  public WorkspaceViews.Detail villageGround(WorkspaceContext ctx, CurrentUser user, @Valid @RequestBody SceneRequest r) {
    return workspaces.changeVillageGround(ctx, r.value(), user);
  }

  /** 팀 사무실 — 에이전트(상태 · 일감 · 담당 모듈 · 7일) · 사람(관리자 · 확인 대기) · 모듈 × 에이전트 */
  @GetMapping(EndPointPaths.V1 + "/workspaces/{workspace}/projects/{project}/office")
  @ProjectApi(Permission.ISSUE_READ)
  public OfficeViews.Office office(ProjectContext ctx) {
    return office.office(ctx);
  }

  /** 회사 빌리지 — 내가 읽을 수 있는 팀(프로젝트)마다 건물 하나의 요약 */
  @GetMapping(EndPointPaths.V1 + "/workspaces/{workspace}/village")
  @WorkspaceApi(Permission.WORKSPACE_READ)
  public OfficeViews.Village village(WorkspaceContext ctx) {
    return office.village(ctx);
  }
}
