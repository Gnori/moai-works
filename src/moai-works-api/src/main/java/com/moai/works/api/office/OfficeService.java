package com.moai.works.api.office;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.moai.works.api.account.UserProfile;
import com.moai.works.api.account.UserProfileRepository;
import com.moai.works.api.common.ApiException;
import com.moai.works.api.issue.Issue;
import com.moai.works.api.office.OfficeViews.Mood;
import com.moai.works.api.project.Project;
import com.moai.works.api.project.ProjectAccessService;
import com.moai.works.api.project.ProjectAgentService;
import com.moai.works.api.project.ProjectRepository;
import com.moai.works.api.project.ProjectRoleBinding;
import com.moai.works.api.project.ProjectRoleBindingRepository;
import com.moai.works.api.project.ProjectViews;
import com.moai.works.api.security.access.ProjectContext;
import com.moai.works.api.security.access.WorkspaceContext;
import com.moai.works.api.workspace.Permission;

/**
 * 회사 빌리지 · 팀 사무실 집계 (2026-12-13, 일감 #1058 — 사용자: 「프로젝트별로 AI Agent 들이 있잔항? 담당 하는모듈들도 있고 일하는 일들이 얼마나
 * 하나의 에이전트에 몰려있는지」 · 「우리는 AI Agnet 일하지만 관리자도 있지?」 · 「워크 스페이스는 회사인거야」).
 *
 * <p>읽기만 한다. 팀 사무실은 {@code issue.read}(REST {@code @ProjectApi} · MCP {@code get_project_office} 모두 이 서비스), 빌리지는 그
 * 워크스페이스에서 내가 읽을 수 있는 열린 프로젝트마다 같은 셈을 줄여 보인다. 에이전트는 일감의 세션 이름(에이전트 멤버)이고, 담당 모듈은 그
 * 에이전트의 열린 일감에 붙은 모듈에서 센다(따로 정하지 않는다).
 */
@Service
public class OfficeService {

  static final ZoneId ZONE = ZoneId.of("Asia/Seoul");
  /** 쏠림 — 평균의 이 배수 이상이거나 */
  static final double OVERLOAD_RATIO = 2.0;
  /** 몫이 이 % 이상이면(열린 일감이 있는 에이전트가 둘 이상일 때만) */
  static final int OVERLOAD_SHARE = 50;
  static final int NEXT_LIMIT = 6;
  static final int DAYS = 7;
  static final int WAIT_LIMIT = 5;
  /** 까닭 글은 앞부분만 — 온 글은 일감에 */
  static final int NOTE_LIMIT = 160;
  private static final List<String> WAIT_ORDER = List.of("HOLD", "REVIEW", "PREDECESSOR", "NOT_STARTED");

  private static final Set<Issue.Status> DOING = EnumSet.of(Issue.Status.IN_PROGRESS, Issue.Status.TESTING,
      Issue.Status.REQUIREMENT_CONFIRMED, Issue.Status.CONFIRMED);
  private static final Set<Issue.Status> STUCK = EnumSet.of(Issue.Status.ON_HOLD, Issue.Status.REQUIREMENT_REVIEW, Issue.Status.REVIEW);
  private static final Set<Issue.Status> REVIEWS = EnumSet.of(Issue.Status.REQUIREMENT_REVIEW, Issue.Status.REVIEW);

  private final NamedParameterJdbcTemplate jdbc;
  private final ProjectAgentService agents;
  private final ProjectRepository projects;
  private final ProjectAccessService access;
  private final ProjectRoleBindingRepository bindings;
  private final UserProfileRepository users;
  private final Clock clock;

  public OfficeService(NamedParameterJdbcTemplate jdbc, ProjectAgentService agents, ProjectRepository projects,
      ProjectAccessService access, ProjectRoleBindingRepository bindings, UserProfileRepository users, Clock clock) {
    this.jdbc = jdbc;
    this.agents = agents;
    this.projects = projects;
    this.access = access;
    this.bindings = bindings;
    this.users = users;
    this.clock = clock;
  }

  // ── 팀 사무실 ──────────────────────────────────────────────────────

  @Transactional(readOnly = true)
  public OfficeViews.Office office(ProjectContext ctx) {
    if (!ctx.has(Permission.ISSUE_READ)) {
      throw ApiException.forbidden("FORBIDDEN", "이 프로젝트의 일감을 볼 권한이 없습니다.");
    }
    return compute(ctx);
  }

  /** 상태 하나를 정하는 규칙 — 화면 · MCP 가 같은 값을 본다 */
  static Mood moodOf(Map<Issue.Status, Long> byStatus, long open, boolean overloaded) {
    if (open == 0) {
      return Mood.IDLE;
    }
    if (overloaded) {
      return Mood.OVERLOADED;
    }
    if (byStatus.keySet().stream().anyMatch(DOING::contains)) {
      return Mood.WORKING;
    }
    if (byStatus.keySet().stream().allMatch(STUCK::contains)) {
      return Mood.BLOCKED;
    }
    return Mood.WAITING;
  }

  /** 에이전트 → 상태별 수를 상태 코드로(상태 차례대로) — 칸 툴팁용 */
  private static Map<String, Map<String, Long>> statusCodes(Map<String, EnumMap<Issue.Status, Long>> byAgent) {
    Map<String, Map<String, Long>> out = new LinkedHashMap<>();
    byAgent.forEach((agent, counts) -> {
      Map<String, Long> codes = new LinkedHashMap<>();
      counts.forEach((status, n) -> codes.put(status.name(), n));
      out.put(agent, codes);
    });
    return out;
  }

  /** 에이전트 → 유형 key 별 수(많은 유형부터, 같으면 key 순) — 칸 툴팁용 */
  private static Map<String, Map<String, Long>> typeCounts(Map<String, Map<String, Long>> byAgent) {
    Map<String, Map<String, Long>> out = new LinkedHashMap<>();
    byAgent.forEach((agent, counts) -> {
      Map<String, Long> sorted = new LinkedHashMap<>();
      counts.entrySet().stream()
          .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
          .forEach(e -> sorted.put(e.getKey(), e.getValue()));
      out.put(agent, sorted);
    });
    return out;
  }

  private record OpenIssue(UUID id, int number, String title, Issue.Status status, Issue.Priority priority, LocalDate dueDate,
      UUID managerId, UUID assigneeId, String agentKey, String agentName, String type) {

    /** 긴급 0 · 높음 1 · 보통 2 · 낮음 3 — 급한 것부터 */
    int priorityRank() {
      return Issue.Priority.values().length - 1 - priority.ordinal();
    }
  }

  private OfficeViews.Office compute(ProjectContext ctx) {
    UUID projectId = ctx.projectId();
    LocalDate today = LocalDate.now(clock.withZone(ZONE));
    List<String> openCodes = Issue.Status.open().stream().map(Enum::name).toList();

    List<OpenIssue> open = jdbc.query("SELECT id, number, title, status, priority, due_date, manager_id, assignee_id,"
        + " agent_session, issue_type FROM issue WHERE project_id = :p AND deleted_at IS NULL AND status IN (:open)",
        new MapSqlParameterSource("p", projectId).addValue("open", openCodes),
        (rs, i) -> {
          String session = rs.getString("agent_session");
          return new OpenIssue(rs.getObject("id", UUID.class), rs.getInt("number"), rs.getString("title"),
              Issue.Status.valueOf(rs.getString("status")), Issue.Priority.valueOf(rs.getString("priority")),
              rs.getObject("due_date", LocalDate.class), rs.getObject("manager_id", UUID.class), rs.getObject("assignee_id", UUID.class),
              session == null ? null : session.toLowerCase(Locale.ROOT), session, rs.getString("issue_type"));
        });

    // 열린 일감의 모듈 — [일감 id → (모듈 key, 이름)]
    Map<UUID, List<String[]>> modulesOf = new HashMap<>();
    Map<String, String> moduleNames = new LinkedHashMap<>();
    jdbc.query("SELECT im.issue_id, m.module_key, m.name FROM issue_module im JOIN project_module m ON m.id = im.module_id"
        + " JOIN issue i ON i.id = im.issue_id WHERE i.project_id = :p AND i.deleted_at IS NULL AND i.status IN (:open)"
        + " ORDER BY m.position", new MapSqlParameterSource("p", projectId).addValue("open", openCodes), (RowCallbackHandler) rs -> {
          String key = rs.getString("module_key");
          moduleNames.putIfAbsent(key, rs.getString("name"));
          modulesOf.computeIfAbsent(rs.getObject("issue_id", UUID.class), k -> new ArrayList<>()).add(new String[] {key, rs.getString("name")});
        });
    Integer activeModules = jdbc.queryForObject("SELECT count(*) FROM project_module WHERE project_id = :p AND active",
        new MapSqlParameterSource("p", projectId), Integer.class);

    // 지난 7일 — 날마다 완료한 일감(세션 소문자 → 날짜 → 수) · 작업 시간(세션 소문자 → 시간)
    LocalDate since = today.minusDays(DAYS - 1L);
    Map<String, Map<LocalDate, Long>> done = new HashMap<>();
    jdbc.query("SELECT lower(agent_session) AS a, completed_on, count(*) AS n FROM issue WHERE project_id = :p AND deleted_at IS NULL"
        + " AND agent_session IS NOT NULL AND completed_on >= :since AND completed_on <= :today GROUP BY 1, 2",
        new MapSqlParameterSource("p", projectId).addValue("since", since).addValue("today", today), (RowCallbackHandler) rs ->
            done.computeIfAbsent(rs.getString("a"), k -> new HashMap<>()).put(rs.getObject("completed_on", LocalDate.class), rs.getLong("n")));
    Map<String, BigDecimal> hours = new HashMap<>();
    jdbc.query("SELECT lower(coalesce(w.agent_session, i.agent_session)) AS a, sum(w.hours) AS h FROM issue_work_log w"
        + " JOIN issue i ON i.id = w.issue_id WHERE i.project_id = :p AND i.deleted_at IS NULL AND w.deleted_at IS NULL"
        + " AND w.work_date >= :since AND coalesce(w.agent_session, i.agent_session) IS NOT NULL GROUP BY 1",
        new MapSqlParameterSource("p", projectId).addValue("since", since), (RowCallbackHandler) rs -> hours.put(rs.getString("a"), rs.getBigDecimal("h")));

    // 손대지 못하는 일감의 까닭 — 지금 상태가 된 때 · 그때 적은 까닭, 열린 선행 · 차단 일감
    List<UUID> stuckIds = open.stream().filter(i -> i.agentKey() != null && !DOING.contains(i.status())).map(OpenIssue::id).toList();
    Map<UUID, Instant> statusSince = new HashMap<>();
    Map<UUID, String> statusNote = new HashMap<>();
    Map<UUID, List<Integer>> blockers = new HashMap<>();
    if (!stuckIds.isEmpty()) {
      jdbc.query("SELECT DISTINCT ON (j.issue_id) j.issue_id, j.created_at, j.notes FROM issue_journal j JOIN issue i ON i.id = j.issue_id"
          + " WHERE j.issue_id IN (:ids) AND j.changes @> jsonb_build_array(jsonb_build_object('field', 'status', 'after', i.status))"
          + " ORDER BY j.issue_id, j.created_at DESC", new MapSqlParameterSource("ids", stuckIds), (RowCallbackHandler) rs -> {
            UUID id = rs.getObject("issue_id", UUID.class);
            statusSince.put(id, rs.getObject("created_at", OffsetDateTime.class).toInstant());
            String note = rs.getString("notes");
            if (note != null && !note.isBlank()) {
              statusNote.put(id, shorten(note));
            }
          });
      jdbc.query("SELECT l.target_issue_id, s.number FROM issue_link l JOIN issue s ON s.id = l.source_issue_id"
          + " WHERE l.target_issue_id IN (:ids) AND l.link_type IN ('PRECEDES', 'BLOCKS') AND s.deleted_at IS NULL AND s.status IN (:open)"
          + " ORDER BY s.number", new MapSqlParameterSource("ids", stuckIds).addValue("open", openCodes), (RowCallbackHandler) rs ->
              blockers.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>()).add(rs.getInt(2)));
    }
    Map<UUID, UserProfile> managers = new HashMap<>();
    Set<UUID> reviewManagers = open.stream().filter(i -> i.agentKey() != null && REVIEWS.contains(i.status())).map(OpenIssue::managerId)
        .filter(Objects::nonNull).collect(Collectors.toSet());
    if (!reviewManagers.isEmpty()) {
      users.findAllById(reviewManagers).forEach(u -> managers.put(u.getId(), u));
    }

    // 보이는 에이전트 — 쓰는 멤버 + 열린 일감이 있는 이름(쓰지 않는 멤버 · 멤버가 아닌 옛 이름)
    Map<String, List<OpenIssue>> byAgent = new LinkedHashMap<>();
    for (OpenIssue i : open) {
      if (i.agentKey() != null) {
        byAgent.computeIfAbsent(i.agentKey(), k -> new ArrayList<>()).add(i);
      }
    }
    record Seat(ProjectViews.Agent member, String name, List<OpenIssue> issues) {
    }
    List<Seat> seats = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (ProjectViews.Agent a : agents.list(ctx)) {
      String key = a.name().toLowerCase(Locale.ROOT);
      List<OpenIssue> mine = byAgent.getOrDefault(key, List.of());
      if (a.active() || !mine.isEmpty()) {
        seats.add(new Seat(a, a.name(), mine));
      }
      seen.add(key);
    }
    byAgent.forEach((key, mine) -> {
      if (!seen.contains(key)) {
        seats.add(new Seat(null, mine.get(0).agentName(), mine));
      }
    });

    long agentOpen = seats.stream().mapToLong(s -> s.issues().size()).sum();
    double average = seats.isEmpty() ? 0 : (double) agentOpen / seats.size();
    long withWork = seats.stream().filter(s -> !s.issues().isEmpty()).count();

    List<OfficeViews.Agent> agentViews = new ArrayList<>();
    for (Seat s : seats) {
      long n = s.issues().size();
      int share = agentOpen == 0 ? 0 : (int) (n * 100 / agentOpen);
      boolean overloaded = withWork >= 2 && n > 0 && (n >= average * OVERLOAD_RATIO || share >= OVERLOAD_SHARE);
      Map<Issue.Status, Long> byStatus = new java.util.EnumMap<>(Issue.Status.class);
      s.issues().forEach(i -> byStatus.merge(i.status(), 1L, Long::sum));
      Map<String, Long> byStatusCode = new LinkedHashMap<>();
      byStatus.forEach((k, v) -> byStatusCode.put(k.name(), v));
      List<OpenIssue> ordered = s.issues().stream().sorted(Comparator
          .comparing((OpenIssue i) -> DOING.contains(i.status()) ? 0 : 1)
          .thenComparingInt(OpenIssue::priorityRank)
          .thenComparing(OpenIssue::dueDate, Comparator.nullsLast(Comparator.naturalOrder()))
          .thenComparingInt(OpenIssue::number)).toList();
      OfficeViews.IssueRef now = ordered.stream().filter(i -> DOING.contains(i.status())).findFirst().map(i -> ref(i, today)).orElse(null);
      Map<String, Long> mods = new LinkedHashMap<>();
      s.issues().forEach(i -> modulesOf.getOrDefault(i.id(), List.of()).forEach(m -> mods.merge(m[0], 1L, Long::sum)));
      List<OfficeViews.ModuleCount> moduleCounts = mods.entrySet().stream()
          .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
          .map(e -> new OfficeViews.ModuleCount(e.getKey(), moduleNames.get(e.getKey()), e.getValue())).toList();
      String key = s.name().toLowerCase(Locale.ROOT);
      Map<LocalDate, Long> doneDays = done.getOrDefault(key, Map.of());
      List<Long> byDay = new ArrayList<>();
      for (int d = 0; d < DAYS; d++) {
        byDay.add(doneDays.getOrDefault(since.plusDays(d), 0L));
      }
      List<OfficeViews.Wait> waitList = s.issues().stream().filter(i -> !DOING.contains(i.status()))
          .map(i -> waitOf(i, statusSince.get(i.id()), statusNote.get(i.id()), blockers.get(i.id()), managers.get(i.managerId())))
          .sorted(Comparator.comparingInt((OfficeViews.Wait w) -> WAIT_ORDER.indexOf(w.kind()))
              .thenComparing(OfficeViews.Wait::since, Comparator.nullsLast(Comparator.naturalOrder())))
          .toList();
      Map<String, Long> waitCounts = new LinkedHashMap<>();
      WAIT_ORDER.forEach(k -> {
        long c = waitList.stream().filter(w -> w.kind().equals(k)).count();
        if (c > 0) {
          waitCounts.put(k, c);
        }
      });
      ProjectViews.Agent m = s.member();
      ProjectViews.Person o = m == null ? null : m.owner();
      agentViews.add(new OfficeViews.Agent(m == null ? null : m.id(), s.name(), m == null || m.active(),
          o == null ? null : new OfficeViews.Person(o.id(), o.username(), o.displayName()),
          moodOf(byStatus, n, overloaded), n, byStatusCode, s.issues().stream().filter(i -> overdue(i, today)).count(), share,
          average == 0 ? 0 : Math.round(n / average * 10) / 10.0, now,
          ordered.stream().limit(NEXT_LIMIT).map(i -> ref(i, today)).toList(), moduleCounts,
          byDay.stream().mapToLong(Long::longValue).sum(), byDay,
          hours.getOrDefault(key, BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP), m == null ? null : m.lastActivityAt(),
          waitCounts, waitList.stream().limit(WAIT_LIMIT).toList()));
    }
    // 일이 많은 에이전트부터
    agentViews.sort(Comparator.comparingLong(OfficeViews.Agent::open).reversed().thenComparing(OfficeViews.Agent::name));
    OfficeViews.Agent top = agentViews.stream().filter(a -> a.mood() == Mood.OVERLOADED).findFirst().orElse(null);

    // 모듈 × 에이전트
    Map<String, Map<String, Long>> grid = new LinkedHashMap<>();
    // 칸마다 상태별 수 — 표의 숫자에 올리면 상태별로(일감 #1132)
    Map<String, Map<String, EnumMap<Issue.Status, Long>>> gridStatus = new HashMap<>();
    // 칸마다 유형별 수 — 새기능 · 버그 · 기술조사 …(일감 #1132, 사용자 「일감 유형까지 보여야 겠다」)
    Map<String, Map<String, Map<String, Long>>> gridType = new HashMap<>();
    moduleNames.keySet().forEach(k -> grid.put(k, new LinkedHashMap<>()));
    for (OpenIssue i : open) {
      for (String[] m : modulesOf.getOrDefault(i.id(), List.of())) {
        if (i.agentName() != null) {
          String name = agentViews.stream().filter(a -> a.name().equalsIgnoreCase(i.agentName())).map(OfficeViews.Agent::name).findFirst()
              .orElse(i.agentName());
          grid.get(m[0]).merge(name, 1L, Long::sum);
          gridStatus.computeIfAbsent(m[0], k -> new HashMap<>()).computeIfAbsent(name, k -> new EnumMap<>(Issue.Status.class))
              .merge(i.status(), 1L, Long::sum);
          gridType.computeIfAbsent(m[0], k -> new HashMap<>()).computeIfAbsent(name, k -> new HashMap<>()).merge(i.type(), 1L, Long::sum);
        }
      }
    }
    Map<String, Long> moduleOpen = new HashMap<>();
    open.forEach(i -> modulesOf.getOrDefault(i.id(), List.of()).forEach(m -> moduleOpen.merge(m[0], 1L, Long::sum)));
    List<OfficeViews.ModuleRow> moduleRows = grid.entrySet().stream()
        .map(e -> new OfficeViews.ModuleRow(e.getKey(), moduleNames.get(e.getKey()), moduleOpen.getOrDefault(e.getKey(), 0L), e.getValue(),
            statusCodes(gridStatus.getOrDefault(e.getKey(), Map.of())), typeCounts(gridType.getOrDefault(e.getKey(), Map.of()))))
        .sorted(Comparator.comparingLong(OfficeViews.ModuleRow::open).reversed()).toList();

    List<OfficeViews.Human> humans = humans(ctx, open, agentViews);
    long review = open.stream().filter(i -> i.status() == Issue.Status.REQUIREMENT_REVIEW || i.status() == Issue.Status.REVIEW).count();
    return new OfficeViews.Office(ctx.project().getKey(), ctx.project().getName(), today, open.size(),
        open.stream().filter(i -> overdue(i, today)).count(), review, open.stream().filter(i -> i.agentKey() == null).count(),
        Math.round(average * 10) / 10.0, top == null ? null : top.name(), top == null ? 0 : top.sharePercent(), agentViews, humans,
        moduleRows, Math.max(0, (activeModules == null ? 0 : activeModules) - moduleRows.size()));
  }

  /** 사람 — 열린 일감의 관리자 · 담당자 가운데 관리자, 보이는 에이전트의 주인, 프로젝트 관리자 */
  private List<OfficeViews.Human> humans(ProjectContext ctx, List<OpenIssue> open, List<OfficeViews.Agent> agentViews) {
    Map<UUID, List<String>> roles = new HashMap<>();
    for (ProjectRoleBinding b : bindings.findByProjectIdOrderByUserIdAscRoleAsc(ctx.projectId())) {
      roles.computeIfAbsent(b.getUserId(), k -> new ArrayList<>()).add(b.getRole());
    }
    Set<UUID> ids = new java.util.LinkedHashSet<>();
    open.forEach(i -> ids.add(i.managerId()));
    agentViews.stream().map(OfficeViews.Agent::owner).filter(Objects::nonNull).forEach(o -> ids.add(o.id()));
    roles.forEach((id, r) -> {
      if (r.contains("project-admin")) {
        ids.add(id);
      }
    });
    ids.remove(null);
    if (ids.isEmpty()) {
      return List.of();
    }
    Map<UUID, UserProfile> profiles = users.findAllById(ids).stream().collect(Collectors.toMap(UserProfile::getId, u -> u));
    // 확인요청이 된 때 — 이력에서 지금 상태로 바뀐 마지막 줄(일감 서비스와 같은 규칙)
    List<UUID> reviewIds = open.stream().filter(i -> i.status() == Issue.Status.REQUIREMENT_REVIEW || i.status() == Issue.Status.REVIEW)
        .map(OpenIssue::id).toList();
    Map<UUID, Instant> since = new HashMap<>();
    if (!reviewIds.isEmpty()) {
      jdbc.query("SELECT j.issue_id, max(j.created_at) AS changed_at FROM issue_journal j JOIN issue i ON i.id = j.issue_id"
          + " WHERE j.issue_id IN (:ids) AND j.changes @> jsonb_build_array(jsonb_build_object('field', 'status', 'after', i.status))"
          + " GROUP BY j.issue_id", new MapSqlParameterSource("ids", reviewIds), (RowCallbackHandler) rs ->
              since.put(rs.getObject(1, UUID.class), rs.getObject(2, OffsetDateTime.class).toInstant()));
    }
    List<OfficeViews.Human> out = new ArrayList<>();
    for (UUID id : ids) {
      UserProfile p = profiles.get(id);
      if (p == null) {
        continue;
      }
      List<OpenIssue> managed = open.stream().filter(i -> id.equals(i.managerId())).toList();
      long req = managed.stream().filter(i -> i.status() == Issue.Status.REQUIREMENT_REVIEW).count();
      long res = managed.stream().filter(i -> i.status() == Issue.Status.REVIEW).count();
      Instant oldest = managed.stream().map(OpenIssue::id).map(since::get).filter(Objects::nonNull).min(Comparator.naturalOrder()).orElse(null);
      out.add(new OfficeViews.Human(new OfficeViews.Person(p.getId(), p.getUsername(), p.getDisplayName()), roles.getOrDefault(id, List.of()),
          managed.size(), open.stream().filter(i -> id.equals(i.assigneeId())).count(), req, res, oldest,
          agentViews.stream().filter(a -> a.owner() != null && id.equals(a.owner().id())).count()));
    }
    out.sort(Comparator.comparingLong((OfficeViews.Human h) -> h.requirementReview() + h.resultReview()).reversed()
        .thenComparing(Comparator.comparingLong(OfficeViews.Human::managing).reversed()));
    return out;
  }

  /** 손대지 못하는 일감 하나의 까닭 — 보류 · 확인요청 · 열린 앞 일감 · 등록만 */
  private static OfficeViews.Wait waitOf(OpenIssue i, Instant since, String note, List<Integer> blockedBy, UserProfile manager) {
    String kind;
    if (i.status() == Issue.Status.ON_HOLD) {
      kind = "HOLD";
    } else if (REVIEWS.contains(i.status())) {
      kind = "REVIEW";
    } else if (blockedBy != null && !blockedBy.isEmpty()) {
      kind = "PREDECESSOR";
    } else {
      kind = "NOT_STARTED";
    }
    OfficeViews.Person on = "REVIEW".equals(kind) && manager != null
        ? new OfficeViews.Person(manager.getId(), manager.getUsername(), manager.getDisplayName())
        : null;
    // 까닭 글은 보류 · 확인요청으로 옮길 때 적은 것만(등록 · 앞 일감은 적는 글이 없다)
    String why = "HOLD".equals(kind) || "REVIEW".equals(kind) ? note : null;
    return new OfficeViews.Wait(kind, i.number(), i.title(), i.status().name(), why, on, since,
        blockedBy == null ? List.of() : List.copyOf(blockedBy));
  }

  /** 까닭 글의 앞부분 — 줄바꿈 · 겹친 공백은 한 칸으로 */
  static String shorten(String note) {
    String one = note.replaceAll("\\s+", " ").strip();
    return one.length() <= NOTE_LIMIT ? one : one.substring(0, NOTE_LIMIT - 1) + "…";
  }

  private static boolean overdue(OpenIssue i, LocalDate today) {
    return i.dueDate() != null && i.dueDate().isBefore(today);
  }

  private static OfficeViews.IssueRef ref(OpenIssue i, LocalDate today) {
    return new OfficeViews.IssueRef(i.number(), i.title(), i.status().name(), i.priority().name(), i.dueDate(), overdue(i, today));
  }

  // ── 회사 빌리지 ────────────────────────────────────────────────────

  /** 내가 읽을 수 있는 열린 프로젝트(보관 빼고)마다 팀 사무실을 줄여 — 일이 많은 팀부터 */
  @Transactional(readOnly = true)
  public OfficeViews.Village village(WorkspaceContext workspace) {
    List<OfficeViews.Team> teams = new ArrayList<>();
    for (Project p : projects.findLiveByWorkspace(workspace.workspaceId())) {
      if (!p.isOpenToReaders()) {
        continue;
      }
      access.contextFor(workspace, p).filter(c -> c.has(Permission.ISSUE_READ)).ifPresent(c -> teams.add(team(c, compute(c))));
    }
    teams.sort(Comparator.comparingLong(OfficeViews.Team::openIssues).reversed().thenComparing(OfficeViews.Team::name));
    return new OfficeViews.Village(workspace.workspace().getSlug(), workspace.workspace().getName(),
        workspace.permissions().contains(Permission.PROJECT_CREATE), teams);
  }

  private OfficeViews.Team team(ProjectContext ctx, OfficeViews.Office o) {
    UUID me = ctx.userId();
    long mine = o.humans().stream().filter(h -> me.equals(h.person().id())).mapToLong(h -> h.requirementReview() + h.resultReview()).sum();
    int working = (int) o.agents().stream().filter(a -> a.mood() == Mood.WORKING || a.mood() == Mood.OVERLOADED).count();
    Instant last = o.agents().stream().map(OfficeViews.Agent::lastActivityAt).filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(null);
    return new OfficeViews.Team(o.project(), o.name(), o.openIssues(), o.overdueIssues(), mine, o.agents().size(), working, o.overloaded(),
        o.overloadedShare(), o.agents().stream().map(a -> new OfficeViews.TeamAgent(a.name(), a.mood(), a.open())).toList(),
        o.humans().stream().map(OfficeViews.Human::person).limit(4).toList(), last);
  }
}
