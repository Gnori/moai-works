package com.moai.works.api.office;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 회사 빌리지 · 팀 사무실 응답 모양 (2026-12-13, 일감 #1058). 워크스페이스 = 회사 빌리지, 프로젝트 = 팀 건물 · 팀 사무실.
 * 숫자는 {@link OfficeService} 한 곳이 모은다 — 화면은 그리기만 한다(캐릭터 · 건물 · 배경 고르기는 화면이 이름으로 정한다).
 */
public final class OfficeViews {

  private OfficeViews() {
  }

  /**
   * 에이전트의 상태 — 그림(표정 · 소품)이 이것을 보인다. 정하는 규칙은 {@link OfficeService#moodOf} 한 곳.
   * OVERLOADED 쏠림 · WORKING 일하는 중 · BLOCKED 막힘(열린 일감이 모두 보류 · 확인 대기) · WAITING 대기(손대지 않은 일만) · IDLE 쉬는 중(열린 일감 없음)
   */
  public enum Mood {
    OVERLOADED, WORKING, BLOCKED, WAITING, IDLE
  }

  /** 사람 — 아이디 · 표시 이름 */
  public record Person(UUID id, String username, String displayName) {
  }

  /** 일감 한 줄(지금 · 다음) */
  public record IssueRef(int number, String title, String status, String priority, LocalDate dueDate, boolean overdue) {
  }

  /**
   * 왜 막혔나 · 왜 기다리나 — 손대지 못하는 열린 일감 하나의 까닭 (2026-12-13 사용자: 「막림, 대기 등은 어떤 이유로 막히고 대기중인지」).
   * HOLD 보류(note = 보류로 옮길 때 적은 까닭) · REVIEW 확인요청(waitingOn = 그 일감의 관리자, note = 확인할 것) ·
   * PREDECESSOR 앞 일감이 안 끝남(blockedBy = 열린 선행 · 차단 일감 번호) · NOT_STARTED 등록만 하고 손대지 않음.
   *
   * @param since 지금 상태가 된 때(이력에서 상태가 지금 값으로 바뀐 마지막 줄, 없으면 null)
   */
  public record Wait(String kind, int number, String title, String status, String note, Person waitingOn, Instant since,
      List<Integer> blockedBy) {
  }

  /** 에이전트가 맡은 모듈 — 그 에이전트의 열린 일감에 붙은 모듈과 그 수 */
  public record ModuleCount(String key, String name, long open) {
  }

  /**
   * 팀 사무실의 에이전트 한 명.
   *
   * @param id           에이전트 멤버 id — 멤버로 등록되지 않은 세션 이름(옛 데이터)이면 null
   * @param open         열린 일감 수
   * @param openByStatus 열린 일감의 상태별 수(상태 코드 → 수, 상태 차례대로)
   * @param sharePercent 팀의 에이전트 열린 일감 가운데 이 에이전트의 몫(%, 내림)
   * @param loadRatio    에이전트 평균 열린 일감에 견준 배수(소수 첫째 자리)
   * @param now          지금 하는 일감 — 진행 · 테스트 · 확인완료 가운데 가장 급한 것
   * @param next         지금 · 다음 일감(하는 중 먼저, 그다음 우선순위 · 기한) 6건까지
   * @param doneByDay    지난 7일(오늘 포함, 오래된 날부터) 날마다 완료한 일감 수
   * @param hours7d      지난 7일 작업 시간
   * @param lastActivityAt 이 이름의 일감을 마지막으로 고친 때
   * @param waitCounts   손대지 못하는 열린 일감의 까닭별 수(HOLD · REVIEW · PREDECESSOR · NOT_STARTED)
   * @param waits        그 까닭 — 보류 · 확인요청 · 앞 일감 · 등록만 차례, 오래 기다린 것부터 5건까지
   */
  public record Agent(UUID id, String name, boolean active, Person owner, Mood mood, long open, Map<String, Long> openByStatus,
      long overdue, int sharePercent, double loadRatio, IssueRef now, List<IssueRef> next, List<ModuleCount> modules, long done7d,
      List<Long> doneByDay, BigDecimal hours7d, Instant lastActivityAt, Map<String, Long> waitCounts, List<Wait> waits) {
  }

  /**
   * 팀 사무실의 사람 — 열린 일감의 관리자 · 에이전트 주인 · 프로젝트 관리자.
   *
   * @param roles             이 프로젝트에서 받은 프로젝트 역할 key(받은 것만 — 워크스페이스 소유자의 저절로 받는 관리자 역할은 빠진다)
   * @param managing          관리하는 열린 일감 수
   * @param assigned          담당하는 열린 일감 수
   * @param requirementReview 이 사람에게 온 요구사항 확인요청 수
   * @param resultReview      이 사람에게 온 결과 확인요청 수
   * @param waitingSince      그 확인요청 가운데 가장 오래 기다린 것이 확인요청이 된 때 — 없으면 null
   * @param agentsOwned       이 사람이 주인인 에이전트 수(이 사무실에 보이는 것)
   */
  public record Human(Person person, List<String> roles, long managing, long assigned, long requirementReview, long resultReview,
      Instant waitingSince, long agentsOwned) {
  }

  /**
   * 모듈 × 에이전트 표의 한 줄 — 열린 일감이 있는 모듈만.
   *
   * @param byAgent       에이전트 이름 → 그 모듈의 열린 일감 수
   * @param byAgentStatus 에이전트 이름 → 그 칸의 상태별 수(상태 코드 → 수, 상태 차례대로 — 에이전트의 openByStatus 와 같은 꼴, 2026-12-16 일감 #1132)
   * @param byAgentType   에이전트 이름 → 그 칸의 유형별 수(유형 key → 수, 많은 유형부터)
   */
  public record ModuleRow(String key, String name, long open, Map<String, Long> byAgent, Map<String, Map<String, Long>> byAgentStatus,
      Map<String, Map<String, Long>> byAgentType) {
  }

  /**
   * 팀 사무실 하나 (프로젝트).
   *
   * @param today            셈한 날(Asia/Seoul) — 기한 넘김 · 7일의 기준
   * @param reviewWaiting    확인요청(요구사항 · 결과) 수
   * @param unassignedOpen   에이전트 세션이 없는 열린 일감 수
   * @param averageOpen      에이전트 한 명의 평균 열린 일감(보이는 에이전트로 나눈 것)
   * @param overloaded       쏠린 에이전트 이름 — 없으면 null
   * @param idleModules      쓰는데 열린 일감이 없는 모듈 수(표에서 접는다)
   */
  public record Office(String project, String name, LocalDate today, long openIssues, long overdueIssues, long reviewWaiting,
      long unassignedOpen, double averageOpen, String overloaded, int overloadedShare, List<Agent> agents, List<Human> humans,
      List<ModuleRow> modules, int idleModules) {
  }

  /** 빌리지 건물 위 간판의 에이전트 한 명 */
  public record TeamAgent(String name, Mood mood, long open) {
  }

  /**
   * 회사 빌리지의 팀 건물 하나 (프로젝트).
   *
   * @param reviewWaitingForMe 이 팀에서 나에게(관리자) 온 확인요청 수
   * @param workingAgents      일하는 에이전트 수(쏠림 · 일하는 중) — 0 이면 건물이 조용하다
   */
  public record Team(String key, String name, long openIssues, long overdueIssues, long reviewWaitingForMe, int agentCount,
      int workingAgents, String overloaded, int overloadedShare, List<TeamAgent> agents, List<Person> humans, Instant lastActivityAt) {
  }

  /**
   * 회사 빌리지 (워크스페이스) — 내가 읽을 수 있는 열린 프로젝트만(보관한 것 빼고).
   *
   * @param canCreateProject 빈 터 「+ 새 팀」을 보일지(project.create — 표시만, 판정은 만들기 API)
   */
  public record Village(String workspace, String name, boolean canCreateProject, List<Team> teams) {
  }
}
