package com.moai.works.api.office;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.moai.works.api.config.EndPointPaths;
import com.moai.works.api.security.access.ProjectApi;
import com.moai.works.api.security.access.ProjectContext;
import com.moai.works.api.security.access.WorkspaceApi;
import com.moai.works.api.security.access.WorkspaceContext;
import com.moai.works.api.workspace.Permission;

/**
 * 회사 빌리지 · 팀 사무실 (2026-12-13, 일감 #1058) — 읽기만 한다. 판정은 접근 어노테이션과 {@link OfficeService}.
 * 팀 사무실은 프로젝트의 독자 누구나({@code issue.read}), 빌리지는 워크스페이스 멤버 누구나({@code workspace.read}) — 빌리지에는 그 사람이 읽을 수 있는
 * 열린 프로젝트만 나온다.
 */
@RestController
public class OfficeController {

  private final OfficeService office;

  public OfficeController(OfficeService office) {
    this.office = office;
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
