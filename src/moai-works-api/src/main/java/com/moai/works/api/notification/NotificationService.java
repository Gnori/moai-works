package com.moai.works.api.notification;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import com.moai.works.api.common.Actor;
import com.moai.works.api.common.ApiException;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 알림 — 사람에게 알려야 할 일을 그 사람의 알림함에 쌓고, 알림함을 읽는다 (design/07, Flyway V6 {@code notification}).
 * moai-wiki 의 NotificationService 와 같은 모양이고, 사람마다 종류별로 끄는 설정({@code notification_preference})을 더했다.
 *
 * <ul>
 *   <li>{@link #notify} 는 그 일을 하는 트랜잭션 안에서 부른다 — 일이 되돌려지면 알림도 생기지 않는다</li>
 *   <li><b>자기가 한 일은 자기에게 알리지 않는다</b></li>
 *   <li>글에는 제목 · 이름 · 주소 같은 값만 넣는다. 본문은 넣지 않는다 — 눌러서 들어간 화면이 지금 권한으로 다시 판정한다</li>
 *   <li>같은 사람 · 같은 종류 · 같은 대상의 읽지 않은 알림이 있으면 그 알림에 묶는다(여러 번 고쳐도 알림은 한 줄)</li>
 *   <li><b>일감 알림은 지금 그 일감을 볼 수 있는 사람에게만 쌓는다</b> — 활성 멤버 ∧ 그 일감의 지금 프로젝트의 독자 ∧ {@code issue.read}
 *       (메일을 보낼 때와 같은 {@link NotificationAudience}, 일감 #758). 떠난 관리자 · 담당자, 권한을 잃은 댓글 단 사람에게 그 뒤의 제목이
 *       새지 않게 한다</li>
 *   <li>받는 사람이 그 종류를 껐으면 쌓지 않는다. 꼭 받아야 하는 종류({@link NotificationKind#mandatory()})는 끌 수 없다</li>
 *   <li>메일을 켠 종류의 알림이 새로 생기면 보낼 통({@code notification_mail})에 한 줄을 같은 트랜잭션으로 넣는다 —
 *       보내기 · 다시 판정 · 다시 보내기는 {@link NotificationMailSender} 가 한다 (FR-NOTI-006, Flyway V18)</li>
 * </ul>
 */
@Service
public class NotificationService {

  static final int PAGE_SIZE = 30;
  /** 일감에 관한 알림의 대상 종류({@link NotificationKind#subjectType()}) */
  private static final String ISSUE_SUBJECT = "issue";
  private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
  };

  private final NamedParameterJdbcTemplate jdbc;
  private final JsonMapper json;
  private final Clock clock;
  private final NotificationAudience audience;

  public NotificationService(NamedParameterJdbcTemplate jdbc, JsonMapper json, Clock clock, NotificationAudience audience) {
    this.jdbc = jdbc;
    this.json = json;
    this.clock = clock;
    this.audience = audience;
  }

  // ── 쌓기 ───────────────────────────────────────────────────────────

  /**
   * 한 사람에게 알린다. 받는 사람이 없거나 그 일을 한 사람 자신이면 아무것도 하지 않는다 — 다만 MCP 로 온 일(params 의 via=MCP)은
   * 키 주인 자신에게도 알린다(Agent 가 그 키로 한 일이다).
   *
   * @param workspaceId 워크스페이스에 속한 일이면 그 id
   * @param subjectId   무엇에 관한 것인가(페이지 · 실행 · 신청의 id). 같은 대상의 읽지 않은 알림에 묶는 열쇠다
   * @param params      화면이 문장과 링크를 만드는 값(주소 · 제목 · 이름 · 수). 본문은 넣지 않는다
   * @param actor       그 일을 한 주체
   */
  public void notify(UUID recipientId, UUID workspaceId, NotificationKind kind, UUID subjectId,
      Map<String, Object> params, Actor actor) {
    notify(recipientId, workspaceId, kind, subjectId, params, actor, false);
  }

  /**
   * 한 사람에게 알린다 — {@code evenToActor} 면 그 일을 한 사람 자신에게도. Agent 가 사람의 MCP 키로 한 일(키 주인 = 받을 사람)은
   * 사람이 직접 한 일이 아니므로 알려야 할 때가 있다(예: Agent 가 관리자의 키로 올린 확인 요청 — 2026-11-25 일감 #272).
   */
  public void notify(UUID recipientId, UUID workspaceId, NotificationKind kind, UUID subjectId,
      Map<String, Object> params, Actor actor, boolean evenToActor) {
    // Agent 가 사람의 MCP 키로 한 일(알림 값 via=MCP)은 받는 사람이 키 주인 자신이어도 알린다 — 사람이 직접 한 일이 아니다
    // (2026-11-25 사용자: "Agent 가 사람의 키로 한 일도 알림 가야한다", 일감 #286 · moai-wiki #278 과 같은 규칙). 화면에서 한 일은 그대로 건너뛴다
    boolean byAgent = params != null && "MCP".equals(params.get("via"));
    if (recipientId == null || (!evenToActor && !byAgent && actor != null && recipientId.equals(actor.id()))) {
      return;
    }
    // 일감 알림은 지금 그 일감을 볼 수 있는 사람에게만 — 관리자 · 담당자 값은 떠나도 남는다(일감 #758)
    if (ISSUE_SUBJECT.equals(kind.subjectType()) && !audience.canSeeIssue(recipientId, workspaceId, subjectId, kind)) {
      return;
    }
    Choice choice = choice(recipientId, kind);
    if (!choice.inbox()) {
      return;
    }
    Instant now = Instant.now(clock);
    UUID actorId = actor == null || actor.type() != Actor.Type.USER ? null : actor.id();
    String actorName = actor == null ? null : actor.name();
    String body = json.writeValueAsString(params == null ? Map.of() : params);
    MapSqlParameterSource p = new MapSqlParameterSource("recipient", recipientId).addValue("workspace", workspaceId)
        .addValue("kind", kind.code()).addValue("subjectType", kind.subjectType()).addValue("subject", subjectId)
        .addValue("params", body).addValue("actorId", actorId).addValue("actorName", actorName)
        .addValue("now", Timestamp.from(now)).addValue("id", UUID.randomUUID());
    // 읽지 않은 같은 알림이 있으면 거기에 묶는다 — 마지막 것의 값과 시각으로 바꾸고 수를 올린다
    int merged = subjectId == null ? 0 : jdbc.update("""
        UPDATE notification SET count = count + 1, params = CAST(:params AS jsonb), actor_id = :actorId,
               actor_name = :actorName, updated_at = :now
        WHERE id = (SELECT id FROM notification
                    WHERE recipient_id = :recipient AND kind = :kind AND subject_id = :subject AND read_at IS NULL
                    ORDER BY updated_at DESC LIMIT 1)
        """, p);
    if (merged == 0) {
      jdbc.update("""
          INSERT INTO notification (id, recipient_id, workspace_id, kind, subject_type, subject_id, params, actor_id,
                                    actor_name, count, created_at, updated_at)
          VALUES (:id, :recipient, :workspace, :kind, :subjectType, :subject, CAST(:params AS jsonb), :actorId,
                  :actorName, 1, :now, :now)
          """, p);
      // 메일은 알림이 새로 생길 때 한 번 — 읽지 않은 알림에 묶인 다음 일은 메일을 더 만들지 않는다(같은 일감을 열 번 고쳐도 메일 한 통)
      if (choice.mail()) {
        jdbc.update("""
            INSERT INTO notification_mail (id, notification_id, recipient_id, kind, status, attempts, next_attempt_at,
                                           created_at, updated_at)
            VALUES (:mailId, :id, :recipient, :kind, 'PENDING', 0, :now, :now, :now)
            """, p.addValue("mailId", UUID.randomUUID()));
      }
    }
  }

  /** 여러 사람에게 알린다(겹치는 사람은 한 번만). */
  public void notifyAll(Collection<UUID> recipientIds, UUID workspaceId, NotificationKind kind, UUID subjectId,
      Map<String, Object> params, Actor actor) {
    notifyAll(recipientIds, workspaceId, kind, subjectId, params, actor, false);
  }

  /** 여러 사람에게 알린다 — {@code evenToActor} 면 그 일을 한 사람 자신에게도({@link #notify(UUID, UUID, NotificationKind, UUID, Map, Actor, boolean)}) */
  public void notifyAll(Collection<UUID> recipientIds, UUID workspaceId, NotificationKind kind, UUID subjectId,
      Map<String, Object> params, Actor actor, boolean evenToActor) {
    for (UUID recipient : new LinkedHashSet<>(recipientIds)) {
      notify(recipient, workspaceId, kind, subjectId, params, actor, evenToActor);
    }
  }

  /**
   * 일감에 관한 알림의 값 — 화면이 문장("…#12 「제목」…")과 링크(프로젝트 · 일감 번호)를 만든다.
   *
   * @param via WEB · MCP — MCP 로 한 일이면 화면이 "(MCP)"를 붙인다
   */
  public static Map<String, Object> aboutIssue(String projectKey, String projectName, int number, String title,
      String via) {
    return aboutIssue(projectKey, projectName, number, title, via, null);
  }

  /**
   * {@link #aboutIssue(String, String, int, String, String)} 에 MCP 로 한 일의 에이전트 세션 이름을 더한다(2026-11-26, 일감 #304) —
   * 화면 · 메일이 "moaiworks01 (MCP · moai-works)"로 보인다. 없으면 싣지 않는다(사람이 웹에서 한 일 · 세션을 모르는 MCP 일)
   */
  public static Map<String, Object> aboutIssue(String projectKey, String projectName, int number, String title,
      String via, String agentSession) {
    Map<String, Object> out = new java.util.LinkedHashMap<>();
    out.put("project", projectKey);
    out.put("projectName", projectName);
    out.put("number", number);
    out.put("title", title);
    out.put("via", via);
    if (agentSession != null && "MCP".equals(via)) {
      out.put("agentSession", agentSession);
    }
    return out;
  }

  /**
   * 한 사람이 한 종류를 어떻게 받기로 했는가.
   *
   * @param inbox 알림함에 쌓는가 (꼭 받아야 하는 종류는 늘 true)
   * @param email 메일로도 받기로 했는가 — 고른 적이 없으면 종류의 기본값({@link NotificationKind#emailDefault()})
   */
  record Choice(boolean inbox, boolean email) {

    /** 메일이 가는가 — 알림함에 쌓이는 종류만 메일도 간다 */
    boolean mail() {
      return inbox && email;
    }

    static Choice of(NotificationKind kind, Boolean enabled, Boolean email) {
      return new Choice(kind.mandatory() || enabled == null || enabled, email == null ? kind.emailDefault() : email);
    }
  }

  /** 그 사람의 그 종류 설정 (행이 없으면 기본 — 알림함은 받고 메일은 종류의 기본값) */
  Choice choice(UUID userId, NotificationKind kind) {
    List<Choice> rows = jdbc.query("SELECT enabled, email FROM notification_preference WHERE user_id = :user AND kind = :kind",
        new MapSqlParameterSource("user", userId).addValue("kind", kind.code()),
        (rs, i) -> Choice.of(kind, rs.getBoolean("enabled"), (Boolean) rs.getObject("email")));
    return rows.isEmpty() ? Choice.of(kind, null, null) : rows.get(0);
  }

  /** 이미 보낸 알림인가 — 아침 알림(기한 · 키 만료)을 같은 대상 · 같은 값으로 두 번 보내지 않으려고 */
  public boolean alreadySent(UUID recipientId, NotificationKind kind, UUID subjectId, String paramKey, String value) {
    Integer n = jdbc.queryForObject("""
        SELECT count(*) FROM notification
        WHERE recipient_id = :recipient AND kind = :kind AND subject_id = :subject AND params ->> :key = :value
        """, new MapSqlParameterSource("recipient", recipientId).addValue("kind", kind.code())
        .addValue("subject", subjectId).addValue("key", paramKey).addValue("value", value), Integer.class);
    return n != null && n > 0;
  }

  // ── 받는 사람 찾기 ─────────────────────────────────────────────────

  /** 그 워크스페이스에서 그 권한을 가진 활성 멤버들 — "이 일을 처리할 수 있는 사람들"에게 알릴 때 */
  public Set<UUID> membersWith(UUID workspaceId, String permissionCode) {
    return new LinkedHashSet<>(jdbc.queryForList("""
        SELECT DISTINCT m.user_id
        FROM workspace_member m
        JOIN member_role mr ON mr.workspace_id = m.workspace_id AND mr.user_id = m.user_id
        JOIN workspace_role r ON r.workspace_id = mr.workspace_id AND r.role_key = mr.role_key
        JOIN role_permission rp ON rp.role_id = r.id
        WHERE m.workspace_id = :workspace AND m.status = 'ACTIVE' AND rp.permission_code = :permission
        """, new MapSqlParameterSource("workspace", workspaceId).addValue("permission", permissionCode), UUID.class));
  }

  /** 그 일감에 댓글을 단 적이 있는 사람들 — 새 댓글을 알릴 때(대화에 낀 사람). 지운 댓글은 세지 않는다 */
  public Set<UUID> commenters(UUID issueId) {
    return new LinkedHashSet<>(jdbc.queryForList(
        "SELECT DISTINCT actor_id FROM issue_journal WHERE issue_id = :issue AND notes IS NOT NULL"
            + " AND notes_deleted_at IS NULL AND actor_id IS NOT NULL",
        new MapSqlParameterSource("issue", issueId), UUID.class));
  }

  // ── 알림 받기 설정 ─────────────────────────────────────────────────

  /** 내 알림 받기 설정 — 모든 종류와 알림함 켬 · 끔 · 끌 수 있는지 · 메일 켬 · 끔 */
  public List<NotificationViews.Preference> preferences(UUID userId) {
    Map<String, Choice> stored = new java.util.HashMap<>();
    jdbc.query("SELECT kind, enabled, email FROM notification_preference WHERE user_id = :user",
        new MapSqlParameterSource("user", userId), rs -> {
          boolean enabled = rs.getBoolean("enabled");
          Boolean email = (Boolean) rs.getObject("email");
          NotificationKind.of(rs.getString("kind")).ifPresent(k -> stored.put(k.code(), Choice.of(k, enabled, email)));
        });
    return java.util.Arrays.stream(NotificationKind.values()).map(k -> {
      Choice c = stored.getOrDefault(k.code(), Choice.of(k, null, null));
      return new NotificationViews.Preference(k.code(), k.group().name(), c.inbox(), k.mandatory(), c.email());
    }).toList();
  }

  /**
   * 종류 하나의 알림함 · 메일을 켜거나 끈다(주지 않은 쪽은 그대로). 둘 다 없으면 400 {@code INVALID_PREFERENCE},
   * 꼭 받아야 하는 종류의 알림함을 끄면 400 {@code NOTIFICATION_MANDATORY}, 모르는 종류면 400. 메일은 어느 종류나 끌 수 있다.
   */
  public List<NotificationViews.Preference> setPreference(UUID userId, String code, Boolean enabled, Boolean email) {
    NotificationKind kind = NotificationKind.of(code)
        .orElseThrow(() -> ApiException.badRequest("UNKNOWN_NOTIFICATION_KIND", "모르는 알림 종류입니다: " + code));
    if (enabled == null && email == null) {
      throw ApiException.badRequest("INVALID_PREFERENCE", "enabled(알림함) 나 email(메일) 가운데 하나는 있어야 합니다.");
    }
    if (kind.mandatory() && Boolean.FALSE.equals(enabled)) {
      throw ApiException.badRequest("NOTIFICATION_MANDATORY", "이 알림은 끌 수 없습니다: " + code);
    }
    jdbc.update("""
        INSERT INTO notification_preference (user_id, kind, enabled, email, updated_at)
        VALUES (:user, :kind, coalesce(:enabled, true), :email, :now)
        ON CONFLICT (user_id, kind) DO UPDATE SET enabled = coalesce(:enabled, notification_preference.enabled),
            email = coalesce(:email, notification_preference.email), updated_at = EXCLUDED.updated_at
        """, new MapSqlParameterSource("user", userId).addValue("kind", kind.code())
        .addValue("enabled", enabled, java.sql.Types.BOOLEAN).addValue("email", email, java.sql.Types.BOOLEAN)
        .addValue("now", Timestamp.from(Instant.now(clock))));
    return preferences(userId);
  }

  // ── 알림함 ─────────────────────────────────────────────────────────

  /**
   * 알림함에 보이는 알림 — 워크스페이스에 속하지 않거나 그 워크스페이스가 활성인 것. 시스템 관리자가 사용 중지한 워크스페이스의 알림은
   * 숨긴다(멤버는 그 워크스페이스를 어디서도 볼 수 없다 — 제목도). 지우지 않으므로 다시 사용하게 하면 그대로 돌아온다. 별칭 n · w 를 쓴다
   */
  private static final String VISIBLE = "(n.workspace_id IS NULL OR w.status = 'ACTIVE')";

  /**
   * 내 알림함 — 새 것부터.
   *
   * @param unreadOnly 읽지 않은 것만
   * @param before     앞 쪽의 next (그 뒤의 것부터)
   */
  public NotificationViews.Inbox inbox(UUID userId, boolean unreadOnly, String before, int limit) {
    int size = Math.min(Math.max(limit, 1), PAGE_SIZE);
    // 커서 = "마지막 시각|마지막 id" — 같은 밀리초에 묶인 알림을 건너뛰지 않으려고 시각과 id 를 함께 본다
    Instant cursor = null;
    UUID cursorId = null;
    if (before != null && !before.isBlank()) {
      try {
        String[] parts = before.strip().split("\\|", 2);
        cursor = Instant.parse(parts[0]);
        cursorId = parts.length > 1 ? UUID.fromString(parts[1]) : null;
      } catch (RuntimeException e) {
        throw ApiException.badRequest("INVALID_CURSOR", "before 값이 올바르지 않습니다.");
      }
    }
    List<NotificationViews.Item> rows = jdbc.query("""
        SELECT n.id, n.kind, n.subject_type, n.subject_id, n.params::text AS params, n.actor_id,
               coalesce(u.display_name, n.actor_name) AS actor_name, n.count, n.created_at, n.updated_at, n.read_at,
               w.slug AS workspace_slug, w.name AS workspace_name
        FROM notification n
        LEFT JOIN workspace w ON w.id = n.workspace_id
        LEFT JOIN user_profile u ON u.id = n.actor_id
        WHERE n.recipient_id = :user AND """ + VISIBLE
        + (unreadOnly ? " AND n.read_at IS NULL" : "")
        + (cursor == null ? "" : cursorId == null ? " AND n.updated_at < :before"
            : " AND (n.updated_at, n.id) < (:before, :beforeId)")
        + " ORDER BY n.updated_at DESC, n.id DESC LIMIT :limit",
        new MapSqlParameterSource("user", userId).addValue("limit", size + 1)
            .addValue("before", cursor == null ? null : Timestamp.from(cursor)).addValue("beforeId", cursorId),
        (rs, i) -> new NotificationViews.Item(rs.getObject("id", UUID.class), rs.getString("kind"),
            rs.getString("subject_type"), rs.getObject("subject_id", UUID.class), map(rs.getString("params")),
            rs.getString("actor_name"), rs.getInt("count"), rs.getString("workspace_slug"),
            rs.getString("workspace_name"), rs.getTimestamp("created_at").toInstant(),
            rs.getTimestamp("updated_at").toInstant(),
            rs.getTimestamp("read_at") == null ? null : rs.getTimestamp("read_at").toInstant()));
    boolean more = rows.size() > size;
    List<NotificationViews.Item> items = more ? rows.subList(0, size) : rows;
    return new NotificationViews.Inbox(items, unreadCount(userId),
        more ? items.get(items.size() - 1).updatedAt() + "|" + items.get(items.size() - 1).id() : null);
  }

  public long unreadCount(UUID userId) {
    Long count = jdbc.queryForObject("SELECT count(*) FROM notification n LEFT JOIN workspace w ON w.id = n.workspace_id"
        + " WHERE n.recipient_id = :user AND n.read_at IS NULL AND " + VISIBLE, new MapSqlParameterSource("user", userId),
        Long.class);
    return count == null ? 0 : count;
  }

  /** 알림 하나를 읽음으로 한다. 내 알림이 아니면 404 */
  public void read(UUID userId, UUID id) {
    Integer mine = jdbc.queryForObject("SELECT count(*) FROM notification WHERE id = :id AND recipient_id = :user",
        new MapSqlParameterSource("id", id).addValue("user", userId), Integer.class);
    if (mine == null || mine == 0) {
      throw ApiException.notFound("NOTIFICATION_NOT_FOUND", "알림을 찾을 수 없습니다.");
    }
    jdbc.update("UPDATE notification SET read_at = :now WHERE id = :id AND recipient_id = :user AND read_at IS NULL",
        new MapSqlParameterSource("id", id).addValue("user", userId)
            .addValue("now", Timestamp.from(Instant.now(clock))));
  }

  /** 내 알림을 모두 읽음으로 한다. @return 읽음으로 바꾼 수 */
  public int readAll(UUID userId) {
    return jdbc.update("UPDATE notification n SET read_at = :now WHERE n.recipient_id = :user AND n.read_at IS NULL"
        + " AND (n.workspace_id IS NULL OR EXISTS (SELECT 1 FROM workspace w WHERE w.id = n.workspace_id AND w.status = 'ACTIVE'))",
        new MapSqlParameterSource("user", userId).addValue("now", Timestamp.from(Instant.now(clock))));
  }

  private Map<String, Object> map(String value) {
    try {
      return value == null || value.isBlank() ? Map.of() : json.readValue(value, MAP);
    } catch (RuntimeException e) {
      return Map.of();
    }
  }
}
