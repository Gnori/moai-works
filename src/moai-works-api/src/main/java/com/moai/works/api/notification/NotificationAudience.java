package com.moai.works.api.notification;

import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.moai.works.api.issue.Issue;
import com.moai.works.api.issue.IssueRepositories;
import com.moai.works.api.project.Project;
import com.moai.works.api.project.ProjectAccessService;
import com.moai.works.api.project.ProjectRepository;
import com.moai.works.api.security.access.WorkspaceContext;
import com.moai.works.api.workspace.Permission;
import com.moai.works.api.workspace.Workspace;
import com.moai.works.api.workspace.WorkspaceAccessService;
import com.moai.works.api.workspace.WorkspaceRepositories;

/**
 * 알림을 받을 수 있는 사람인가 — 알림함에 쌓을 때({@link NotificationService#notify})와 메일을 보낼 때({@link NotificationMailSender})가
 * 같은 판정을 쓴다(일감 #758). 판정은 화면 · REST 와 같은 {@link WorkspaceAccessService} · {@link ProjectAccessService} 다.
 *
 * <p>일감 알림에는 지금 일감 제목 · 프로젝트 이름이 실린다. 그런데 관리자 · 담당자 값은 그 사람이 떠나도 남고(화면에 {@code active: false}),
 * 앞서 댓글을 단 사람 · 지정 멤버 프로젝트에서 역할을 잃은 사람도 권한 없이 받는 사람 목록에 남는다. 그래서 일감 알림은 받는 사람이
 * <b>지금</b> 그 워크스페이스의 활성 멤버이고 그 일감의 지금 프로젝트의 독자로 {@code issue.read} 가 있을 때만 쌓는다. 이미 쌓인 알림은
 * 그대로 둔다(권한을 잃은 사람에게는 그 전 알림의 제목만 남는다 — design/07 §1).
 */
@Component
public class NotificationAudience {

  private final WorkspaceAccessService workspaceAccess;
  private final ProjectAccessService projectAccess;
  private final WorkspaceRepositories.Workspaces workspaces;
  private final ProjectRepository projects;
  private final IssueRepositories.Issues issues;

  public NotificationAudience(WorkspaceAccessService workspaceAccess, ProjectAccessService projectAccess,
      WorkspaceRepositories.Workspaces workspaces, ProjectRepository projects, IssueRepositories.Issues issues) {
    this.workspaceAccess = workspaceAccess;
    this.projectAccess = projectAccess;
    this.workspaces = workspaces;
    this.projects = projects;
    this.issues = issues;
  }

  /** 일감 알림의 판정 결과 — 받을 수 있으면 그 일감의 프로젝트, 아니면 까닭({@code NO_ACCESS} · {@code GONE}) */
  public record IssueSight(String denied, Project project) {

    static IssueSight deny(String reason) {
      return new IssueSight(reason, null);
    }
  }

  /** 활성 워크스페이스의 활성 멤버면 그 사람의 문맥 */
  public Optional<WorkspaceContext> member(UUID workspaceId, UUID userId) {
    if (workspaceId == null || userId == null) {
      return Optional.empty();
    }
    return workspaces.findById(workspaceId).filter(Workspace::isActive).flatMap(w -> workspaceAccess.contextFor(w, userId));
  }

  /**
   * 그 프로젝트의 일감 알림을 이 사람이 받을 수 있는가 — 그 프로젝트의 독자이고 {@code issue.read} 가 있어야 한다(일감 화면과 같은 판정).
   * 지운 일감은 "지워짐" 알림만.
   */
  public IssueSight issue(WorkspaceContext ws, UUID projectId, boolean deleted, NotificationKind kind) {
    Optional<Project> project = projectId == null ? Optional.empty() : projects.findById(projectId);
    boolean reader = project.flatMap(p -> projectAccess.contextFor(ws, p)).filter(p -> p.has(Permission.ISSUE_READ))
        .isPresent();
    if (!reader) {
      return IssueSight.deny("NO_ACCESS");
    }
    if (deleted && kind != NotificationKind.ISSUE_DELETED) {
      return IssueSight.deny("GONE");
    }
    return new IssueSight(null, project.get());
  }

  /**
   * 알림함에 쌓을 때 — 일감 알림을 받을 수 있는가. 일감은 같은 트랜잭션의 엔티티로 본다(방금 바꾼 제목 · 옮긴 프로젝트 · 지움이 보인다).
   *
   * <p>함정(moai-wiki 가 겪음, 2026-12-07): 같은 트랜잭션에서 일감 줄의 {@code project_id} · {@code deleted_at} 을 <b>SQL 로</b> 바꾼 뒤
   * 알리면 이 판정은 영속성 문맥의 옛 엔티티를 본다. 지금은 둘 다 엔티티로만 바뀐다({@code Issue.setProjectId} · 지우기 — SQL 로 바꾸는 것은
   * {@code last_commented_at} 뿐). 거꾸로 JDBC 로 읽으면 아직 flush 하지 않은 엔티티 변경(옮기기)을 놓친다. SQL 로 바꾸는 길을 만들면 그
   * 자리에서 엔티티를 다시 읽거나(refresh) 판정을 바꾼다.
   */
  public boolean canSeeIssue(UUID recipientId, UUID workspaceId, UUID issueId, NotificationKind kind) {
    Optional<Issue> issue = issueId == null ? Optional.empty() : issues.findById(issueId);
    if (issue.isEmpty()) {
      return false;
    }
    return member(workspaceId, recipientId)
        .map(ws -> issue(ws, issue.get().getProjectId(), issue.get().isDeleted(), kind).denied() == null)
        .orElse(false);
  }
}
