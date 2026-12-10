package com.moai.works.api.mcp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.UnexpectedRollbackException;
import org.springframework.transaction.support.TransactionTemplate;

import com.moai.works.api.common.ApiException;
import com.moai.works.api.issue.IssueService;
import com.moai.works.api.issue.IssueTemplateService;
import com.moai.works.api.project.ProjectAccessService;
import com.moai.works.api.project.ProjectModuleService;
import com.moai.works.api.security.access.ProjectContext;
import com.moai.works.api.skill.SkillService;
import com.moai.works.api.support.ApiTest;
import com.moai.works.api.support.TestApi;
import com.moai.works.api.support.TestUser;

/**
 * 결과의 길잡이가 읽다 실패해도 도구의 쓰기가 남는다(일감 #996 — moai-wiki 조사 #432 가 같은 구조에서 찾은 버그). MCP 도구 호출은 접근 기록과
 * 한 트랜잭션이라, 그 안에서 {@code @Transactional} 메서드의 예외를 잡고 이어 가면 바깥에 되돌림 표시가 남아 커밋이 실패한다.
 * {@link IssueGuide} 가 부르는 읽기는 noRollbackFor 로 표시를 남기지 않는다.
 */
@ApiTest
class IssueGuideReadFailureTest {

  @Autowired
  TestApi api;
  @Autowired
  PlatformTransactionManager txManager;
  @Autowired
  JdbcTemplate jdbc;
  @Autowired
  SkillService skills;
  @Autowired
  IssueService issues;
  @Autowired
  IssueTemplateService templates;
  @Autowired
  ProjectModuleService modules;
  @Autowired
  McpScope scope;
  @Autowired
  ProjectAccessService projectAccess;

  /** 바깥 트랜잭션의 쓰기 하나 — 남았는지 본다 */
  private UUID write() {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO mcp_search_text (log_id, workspace_id, occurred_at, text) VALUES (?, ?, ?, ?)", id, UUID.randomUUID(),
        Timestamp.from(Instant.now()), "길잡이 시험");
    return id;
  }

  private boolean kept(UUID id) {
    Integer n = jdbc.queryForObject("SELECT count(*) FROM mcp_search_text WHERE log_id = ?", Integer.class, id);
    return n != null && n == 1;
  }

  private ProjectContext project() throws Exception {
    TestUser owner = api.user("owner");
    String ws = api.teamWorkspace(owner, "길잡이 읽기");
    api.post(owner, "/workspaces/{ws}/projects", Map.of("key", "gr", "name", "길잡이 읽기", "visibility", "WORKSPACE"), ws)
        .andExpect(status().isCreated());
    return scope.usableWorkspaces(owner.id()).stream().filter(w -> w.workspace().getSlug().equals(ws)).findFirst()
        .flatMap(w -> projectAccess.contextFor(w, "gr")).orElseThrow();
  }

  @Test
  void 트랜잭션_메서드의_예외를_그냥_잡고_이어_가면_커밋에서_되돌려져_앞의_쓰기가_사라진다() {
    // 버그의 모양 — 읽기만 하는 메서드여도 예외가 바깥에 되돌림 표시를 남긴다
    UUID[] id = {null};
    assertThatThrownBy(() -> new TransactionTemplate(txManager).executeWithoutResult(s -> {
      id[0] = write();
      try {
        skills.get("없는-스킬-996", true);
      } catch (ApiException e) {
        // 곁일이라 잡고 이어 간다
      }
    })).isInstanceOf(UnexpectedRollbackException.class);
    assertThat(kept(id[0])).isFalse();
  }

  @Test
  void 길잡이의_읽기는_실패해도_되돌림_표시를_남기지_않아_앞의_쓰기가_남는다() throws Exception {
    ProjectContext ctx = project();
    UUID[] id = {null};
    String[] code = {null};
    new TransactionTemplate(txManager).executeWithoutResult(s -> {
      id[0] = write();
      try {
        issues.childWorkLogs(ctx, 999_996);
      } catch (ApiException e) {
        code[0] = e.code();
      }
      // 나머지 둘도 길잡이가 부르는 읽기 — 표시가 붙어 있는지만 본다(실패하지 않는 입력)
      templates.effectiveOrNull(ctx, "feature");
      modules.activeKeys(ctx);
      assertThat(s.isRollbackOnly()).isFalse();
    });
    assertThat(code[0]).isEqualTo("ISSUE_NOT_FOUND");
    assertThat(kept(id[0])).isTrue();
  }

  @Test
  void 길잡이가_부르는_읽기는_모두_noRollbackFor_다() throws Exception {
    for (var m : java.util.List.of(IssueService.class.getMethod("childWorkLogs", ProjectContext.class, int.class),
        IssueTemplateService.class.getMethod("effectiveOrNull", ProjectContext.class, String.class),
        ProjectModuleService.class.getMethod("activeKeys", ProjectContext.class))) {
      var tx = m.getAnnotation(org.springframework.transaction.annotation.Transactional.class);
      assertThat(tx).as(m.getName()).isNotNull();
      assertThat(tx.readOnly()).as(m.getName()).isTrue();
      assertThat(tx.noRollbackFor()).as(m.getName()).contains(RuntimeException.class);
    }
  }
}
