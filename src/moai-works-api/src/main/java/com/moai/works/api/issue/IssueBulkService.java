package com.moai.works.api.issue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.moai.works.api.common.Actor;
import com.moai.works.api.common.ApiException;
import com.moai.works.api.security.access.ProjectContext;
import com.moai.works.api.security.access.WorkspaceContext;
import com.moai.works.api.workspace.Permission;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;

/**
 * 일감 여러 개의 상태 · 유형을 한 번에 바꾼다(2026-11-29 사용자: "이슈 상태변경 여러개를 한번에 할수 있게 해줘" · "유형 변경도", 일감 #420).
 * REST(웹 목록에서 골라 바꾸기)와 MCP {@code update_issues} 가 이 한 곳을 부른다.
 *
 * <p>모두 되거나 하나도 안 된다(SECURITY §8.3 — 실수 한 번이 수백 건이 되지 않게). 한 트랜잭션 안에서 건마다 그 일감의 지금 프로젝트로
 * 판정(독자 · issue.edit)하고 한 건 고치기({@link IssueService#update})를 그대로 부른다 — 까닭이 필요한 상태 · 확인완료는 관리자가 웹에서만 ·
 * 프로젝트에서 쓰는 유형 · rowVersion 규칙이 모두 같고, 이력 · 판 · 감사 · 알림도 건마다 남는다. 한 건이라도 막히면 끝까지 모든 건을 본 뒤
 * 트랜잭션째 되돌리고 400 {@code BULK_UPDATE_REJECTED} + {@code problems[{number, code, message, rowVersion}]} 를 돌려준다.
 */
@Service
public class IssueBulkService {

  /** 한 번에 고칠 수 있는 일감 수 */
  public static final int MAX_ISSUES = 100;

  /** 고칠 일감 하나 — 번호와 읽을 때 받은 rowVersion */
  public record Item(Integer number, Integer rowVersion) {
  }

  /** 모두에 같게 할 고치기 — 상태 · 유형 가운데 하나 이상, 까닭(notes)은 이력 줄의 댓글로 건마다 남는다 */
  public record Change(String status, String type, String notes) {
  }

  /** 고친 일감 — changed 가 false 면 이미 그 값이었다(판이 오르지 않았다) */
  public record Updated(int number, String project, String type, Issue.Status status, int rowVersion, boolean changed) {
  }

  /** 막힌 일감 — code · message 는 한 건 고치기와 같다. rowVersion 은 지금 판(읽을 수 있을 때만) */
  public record Problem(Integer number, String code, String message, Integer rowVersion) {
  }

  private final IssueService issues;
  private final IssueLocator locator;
  private final IssueRepositories.Issues repository;
  private final TransactionTemplate tx;

  @PersistenceContext
  private EntityManager entityManager;

  public IssueBulkService(IssueService issues, IssueLocator locator, IssueRepositories.Issues repository,
      PlatformTransactionManager txManager) {
    this.issues = issues;
    this.locator = locator;
    this.repository = repository;
    this.tx = new TransactionTemplate(txManager);
  }

  public List<Updated> update(WorkspaceContext ws, List<Item> items, Change change, Actor actor, IssueJournal.Via via) {
    if (items == null || items.isEmpty()) {
      throw ApiException.badRequest("ISSUES_REQUIRED", "고칠 일감을 하나 이상 고르십시오.").with("field", "issues");
    }
    if (items.size() > MAX_ISSUES) {
      throw ApiException.badRequest("TOO_MANY_ISSUES", "한 번에 " + MAX_ISSUES + "건까지 고칠 수 있습니다(받은 것 " + items.size()
          + "건) — 나눠서 고치십시오.").with("field", "issues");
    }
    String status = blankToNull(change == null ? null : change.status());
    String type = blankToNull(change == null ? null : change.type());
    String notes = blankToNull(change == null ? null : change.notes());
    if (status == null && type == null) {
      throw ApiException.badRequest("NOTHING_TO_CHANGE", "바꿀 상태(status)나 유형(type)을 넣으십시오.");
    }
    List<Problem> problems = new ArrayList<>();
    Set<Integer> seen = new HashSet<>();
    for (Item item : items) {
      if (item == null || item.number() == null) {
        problems.add(new Problem(null, "INVALID_ARGUMENT", "일감 번호가 없습니다.", null));
      } else if (!seen.add(item.number())) {
        problems.add(new Problem(item.number(), "DUPLICATE_ISSUE", "같은 일감을 두 번 넣었습니다: #" + item.number(), null));
      }
    }
    if (!problems.isEmpty()) {
      throw rejected(problems, items.size());
    }
    List<Updated> done = new ArrayList<>();
    tx.executeWithoutResult(s -> {
      for (Item item : items) {
        int number = item.number();
        Optional<ProjectContext> found = locator.contextFor(ws, number);
        if (found.isEmpty()) {
          // 없는 일감과 읽을 수 없는 일감을 가르지 않는다(한 건 고치기의 404 와 같다)
          problems.add(new Problem(number, "ISSUE_NOT_FOUND", "일감을 찾을 수 없습니다: #" + number, null));
          continue;
        }
        ProjectContext ctx = found.get();
        if (!ctx.has(Permission.ISSUE_EDIT)) {
          problems.add(new Problem(number, "PERMISSION_REQUIRED", "권한 " + Permission.ISSUE_EDIT.code() + " 이(가) 필요합니다(프로젝트 "
              + ctx.project().getKey() + ").", null));
          continue;
        }
        if (item.rowVersion() == null) {
          problems.add(new Problem(number, "ROW_VERSION_REQUIRED", "rowVersion 을 넣으십시오(읽을 때 받은 값).", current(ctx, number)));
          continue;
        }
        Map<String, Object> body = new HashMap<>();
        body.put("rowVersion", item.rowVersion());
        if (status != null) {
          body.put("status", status.toUpperCase(Locale.ROOT));
        }
        if (type != null) {
          body.put("type", type);
        }
        if (notes != null) {
          body.put("notes", notes);
        }
        try {
          IssueViews.Detail d = issues.update(ctx, number, body, actor, via);
          // 판(@Version)은 내보낼 때 오른다 — 건마다 내보내 다음 건 · 결과가 지금 판을 보게
          entityManager.flush();
          int rowVersion = repository.findLiveInWorkspace(ws.workspaceId(), number).map(Issue::getRowVersion).orElse(d.rowVersion());
          done.add(new Updated(number, d.project() == null ? ctx.project().getKey() : d.project().key(), d.type(), d.status(),
              rowVersion, rowVersion != item.rowVersion()));
        } catch (ApiException e) {
          // 막힌 건이 반쯤 바꿔 둔 엔티티가 다음 건에 섞여 내보내지지 않게 비운다 — 앞 건은 이미 내보냈고, 어차피 모두 되돌린다
          entityManager.clear();
          problems.add(new Problem(number, e.code(), e.getMessage(), current(ctx, number)));
        }
      }
      if (!problems.isEmpty()) {
        s.setRollbackOnly();
      }
    });
    if (!problems.isEmpty()) {
      throw rejected(problems, items.size());
    }
    return List.copyOf(done);
  }

  /** 지금 판 — 다시 읽고 고칠 수 있게(읽을 수 있는 일감만 — 판정을 거친 뒤에만 부른다) */
  private Integer current(ProjectContext ctx, int number) {
    return repository.findLiveInWorkspace(ctx.workspaceId(), number).map(Issue::getRowVersion).orElse(null);
  }

  private static ApiException rejected(List<Problem> problems, int total) {
    return ApiException.badRequest("BULK_UPDATE_REJECTED", total + "건 가운데 " + problems.size()
        + "건을 고칠 수 없어 아무것도 바꾸지 않았습니다 — problems 의 일감을 고치거나 빼고 다시 하십시오.")
        .with("problems", List.copyOf(problems));
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
