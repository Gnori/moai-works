package com.moai.works.api.mcpkey;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import com.moai.works.api.account.PlatformRole;
import com.moai.works.api.account.UserProfile;
import com.moai.works.api.account.UserProfileRepository;
import com.moai.works.api.audit.AuditService;
import com.moai.works.api.common.ApiException;
import com.moai.works.api.config.McpEndpoint;
import com.moai.works.api.config.MoaiWorksProperties;
import com.moai.works.api.mcp.McpScope;
import com.moai.works.api.mcplog.McpAccessLogService;
import com.moai.works.api.security.access.CurrentUser;
import com.moai.works.api.security.access.WorkspaceContext;
import com.moai.works.api.workspace.WorkspaceMember;
import com.moai.works.api.workspace.WorkspaceRepositories;

/**
 * MCP 키 발급 · 관리 · 검사 (2026-11-22 사용자 결정 — ADR-022 · ADR-024, 2026-11-23 키는 사용자의 것 — ADR-029).
 *
 * <ul>
 *   <li>키 하나 = 주인 계정 하나. 워크스페이스에 묶이지 않는다 — 주인이 멤버이고 지금 역할에 {@code mcp.key.issue.personal} 이 있는
 *       워크스페이스 모두에 닿고, 어느 곳인지는 도구를 부를 때마다 {@link McpScope} 가 정한다</li>
 *   <li>발급은 개인 설정에서(워크스페이스를 고르지 않는다). 사람 계정만(서비스 계정은 안 됨)이고,
 *       {@code mcp.key.issue.personal} 이 있는 워크스페이스가 적어도 하나 있어야 한다(없으면 403 {@code MCP_KEY_ISSUE_NOT_ALLOWED})</li>
 *   <li><b>시스템 관리자도 자기 키를 받는다</b>(2026-11-29 ADR-031, 일감 #418 — 사용자: "시스템 어드민도 mcp 자기 키를 만들수 있게 하고").
 *       워크스페이스가 없으니 워크스페이스 조건은 보지 않는다. 그 키는 시스템 관리 입구({@code /mcp/system})에서만 받고(다른 입구는 403
 *       {@code SYSTEM_ADMIN_KEY_SYSTEM_ONLY}), 시스템 관리 입구는 주인의 지금 플랫폼 역할이 {@code system-admin} 인 키만 받는다(아니면 403
 *       {@code SYSTEM_ADMIN_REQUIRED})</li>
 *   <li>키 주인만 자기 키를 만료시킨다. 워크스페이스 관리자({@code mcp.key.manage})는 그 워크스페이스 멤버들의 키를 보기만 한다 —
 *       사용자 키는 주인의 다른 워크스페이스에도 닿으므로 만료시키지 못하고, 막을 때는 역할에서 MCP 권한을 뺀다</li>
 *   <li>키는 지우지 않는다 — 만료시킬 뿐이다. 발급 · 만료시키기는 사용자 단위 감사(워크스페이스 없음)로 IP · User-Agent 와 함께 남는다</li>
 *   <li>요청마다 캐시 없이 검사한다: 모양 → SHA-256 → 기간 → 주인 계정 활성 → 입구와 주인의 플랫폼 역할</li>
 * </ul>
 */
@Service
public class McpKeyService {

  private static final Duration LAST_USED_GAP = Duration.ofMinutes(1);

  private final McpApiKeyRepository keys;
  private final WorkspaceRepositories.Members members;
  private final UserProfileRepository users;
  private final AuditService audit;
  private final McpScope scope;
  private final McpAccessLogService accessLog;
  private final MoaiWorksProperties.Mcp mcp;
  private final TransactionTemplate tx;
  private final Clock clock;

  public McpKeyService(McpApiKeyRepository keys, WorkspaceRepositories.Members members, UserProfileRepository users,
      AuditService audit, McpScope scope, McpAccessLogService accessLog, MoaiWorksProperties properties,
      PlatformTransactionManager txManager, Clock clock) {
    this.keys = keys;
    this.members = members;
    this.users = users;
    this.audit = audit;
    this.scope = scope;
    this.accessLog = accessLog;
    this.mcp = properties.mcp();
    this.tx = new TransactionTemplate(txManager);
    this.clock = clock;
  }

  // ── 보기 모양 ──────────────────────────────────────────────────────

  public record Person(UUID id, String username, String displayName) {
  }

  /**
   * 키 한 줄 — 원문은 없다.
   *
   * @param status          ACTIVE · EXPIRED (기간이 지났거나 일찍 만료시킴)
   * @param issuedIp        발급한 IP · {@code issuedUserAgent} 발급한 프로그램 — 주인에게만(사용자 단위 정보라 워크스페이스 관리자에게는 null)
   * @param callCount       이 키로 들어온 요청 수 = 접근 기록의 줄 수(FR-MCP-006 사용량) — 주인에게만(다른 워크스페이스의 일까지 세므로)
   */
  public record KeyView(UUID id, String name, String keyPrefix, String status, Person owner, Instant createdAt,
      Instant expiresAt, Instant lastUsedAt, String issuedIp, String issuedUserAgent, Person expiredBy,
      String expireReason, String expireNote, boolean mine, Long callCount) {
  }

  /** 발급 결과 — {@code key} 원문은 이 응답에만 있다(다시 볼 수 없다). */
  public record Issued(KeyView view, String key) {
  }

  // ── 발급 ──────────────────────────────────────────────────────────

  public Issued issue(CurrentUser user, String name, Integer days, String userAgent) {
    String keyName = name == null ? "" : name.trim();
    if (keyName.isEmpty() || keyName.length() > 100) {
      throw ApiException.badRequest("INVALID_KEY_NAME", "키 이름은 1~100자입니다.");
    }
    int validDays = days == null ? mcp.keyDefaultDays() : days;
    if (validDays < 1 || validDays > mcp.keyMaxDays()) {
      throw ApiException.badRequest("INVALID_KEY_DAYS", "기간은 1~" + mcp.keyMaxDays() + "일입니다.");
    }
    // 시스템 관리자는 워크스페이스가 없다 — 그 키는 시스템 관리 입구에서만 쓴다(ADR-031)
    if (!user.systemAdmin() && scope.usableWorkspaces(user.id()).isEmpty()) {
      throw ApiException.forbidden("MCP_KEY_ISSUE_NOT_ALLOWED",
          "MCP 키로 일할 수 있는 워크스페이스가 없습니다. 워크스페이스 역할에 'MCP 키로 이 워크스페이스에서 일하기'"
              + "(mcp.key.issue.personal) 권한이 있어야 키를 받을 수 있습니다.");
    }
    String token = McpKeyTokenCodec.generate();
    Instant now = Instant.now(clock);
    String ua = userAgent == null ? null : userAgent.substring(0, Math.min(userAgent.length(), 500));
    McpApiKey saved = tx.execute(s -> {
      McpApiKey key = keys.saveAndFlush(new McpApiKey(user.id(),
          user.displayName() == null ? user.username() : user.displayName(), keyName,
          McpKeyTokenCodec.displayPrefix(token), McpKeyTokenCodec.hash(token), now,
          now.plus(Duration.ofDays(validDays)), user.ip(), ua));
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("keyId", key.getId().toString());
      details.put("keyPrefix", key.getKeyPrefix());
      details.put("name", keyName);
      details.put("owner", user.id().toString());
      details.put("expiresAt", key.getExpiresAt().toString());
      details.put("userAgent", ua == null ? "" : ua);
      if (user.systemAdmin()) {
        details.put("entry", McpEndpoint.SYSTEM.name());
      }
      // 사용자 단위 기록 — 키는 어느 한 워크스페이스의 것이 아니다(audit_log.workspace_id 없음)
      audit.record(user.actor(), null, "mcp.key.issue", "mcp_key", key.getId().toString(), details);
      return key;
    });
    return new Issued(view(saved, people(List.of(saved)), user.id(), Map.of()), token);
  }

  // ── 목록 ──────────────────────────────────────────────────────────

  /**
   * 워크스페이스 관리 화면({@code mcp.key.manage}) — 주인이 지금 그 워크스페이스의 멤버인 키(만료된 것까지 발급 이력).
   * 발급한 IP · 프로그램은 주인에게만 보인다.
   *
   * @param status ACTIVE · EXPIRED · null(전부)
   * @param owner  주인으로 거르기 — 그 워크스페이스 멤버가 아니면 빈 목록
   */
  @Transactional(readOnly = true)
  public List<KeyView> forWorkspace(WorkspaceContext ws, String status, UUID owner) {
    Set<UUID> memberIds = members.findByWorkspace(ws.workspaceId()).stream().map(WorkspaceMember::getUserId)
        .collect(Collectors.toCollection(java.util.LinkedHashSet::new));
    if (owner != null) {
      memberIds.retainAll(Set.of(owner));
    }
    List<McpApiKey> rows = memberIds.isEmpty() ? List.of() : keys.findByOwnerUserIdInOrderByCreatedAtDesc(memberIds);
    Map<UUID, UserProfile> people = people(rows);
    Instant now = Instant.now(clock);
    return rows.stream().filter(k -> matches(k, status, now)).map(k -> view(k, people, ws.userId(), null)).toList();
  }

  /** 내 키 — 개인 설정 화면. 키 하나로 내가 MCP 로 일할 수 있는 모든 워크스페이스에 닿는다 */
  @Transactional(readOnly = true)
  public List<KeyView> mine(CurrentUser user, String status) {
    List<McpApiKey> rows = keys.findByOwnerUserIdOrderByCreatedAtDesc(user.id());
    Map<UUID, UserProfile> people = people(rows);
    Instant now = Instant.now(clock);
    List<McpApiKey> shown = rows.stream().filter(k -> matches(k, status, now)).toList();
    Map<UUID, Long> calls = accessLog.countByKeys(shown.stream().map(McpApiKey::getId).toList());
    return shown.stream().map(k -> view(k, people, user.id(), calls)).toList();
  }

  private static boolean matches(McpApiKey k, String status, Instant now) {
    if (status == null || status.isBlank() || "ALL".equals(status)) {
      return true;
    }
    return switch (status) {
      case "ACTIVE" -> k.isActive(now);
      case "EXPIRED" -> !k.isActive(now);
      default -> throw ApiException.badRequest("INVALID_FILTER", "상태는 ACTIVE · EXPIRED · ALL 가운데 하나입니다.");
    };
  }

  // ── 만료시키기 ────────────────────────────────────────────────────

  /** 내 키 하나 — 남의 키 · 없는 키는 404 {@code MCP_KEY_NOT_FOUND}(접근 기록 보기가 쓴다) */
  @Transactional(readOnly = true)
  public McpApiKey requireMine(CurrentUser user, UUID keyId) {
    return keys.findById(keyId).filter(k -> k.getOwnerUserId().equals(user.id()))
        .orElseThrow(() -> ApiException.notFound("MCP_KEY_NOT_FOUND", "MCP 키를 찾을 수 없습니다."));
  }

  /** 내 키를 지금 만료시킨다 — 남의 키는 없는 것과 같다(404). 키는 지우지 않는다 */
  public KeyView expire(CurrentUser user, UUID keyId, String note, String userAgent) {
    return expire(user, keyId, note, userAgent, null);
  }

  /** @param via 경로 — {@code MCP} 면 감사에 {@code via} 를 남긴다(웹은 null) */
  public KeyView expire(CurrentUser user, UUID keyId, String note, String userAgent, String via) {
    McpApiKey key = keys.findById(keyId).filter(k -> k.getOwnerUserId().equals(user.id()))
        .orElseThrow(() -> ApiException.notFound("MCP_KEY_NOT_FOUND", "MCP 키를 찾을 수 없습니다."));
    Instant now = Instant.now(clock);
    if (!key.isActive(now)) {
      throw ApiException.conflict("MCP_KEY_ALREADY_EXPIRED", "이미 만료된 MCP 키입니다.");
    }
    String text = note == null || note.isBlank() ? null : note.trim();
    if (text != null && text.length() > 500) {
      throw ApiException.badRequest("TEXT_TOO_LONG", "이유는 500자를 넘을 수 없습니다.");
    }
    McpApiKey done = tx.execute(s -> {
      McpApiKey locked = keys.findById(key.getId()).orElseThrow();
      locked.expireNow(user.id(), McpApiKey.ExpireReason.MANUAL, text, now);
      Map<String, Object> details = new LinkedHashMap<>();
      details.put("keyId", locked.getId().toString());
      details.put("keyPrefix", locked.getKeyPrefix());
      details.put("owner", locked.getOwnerUserId().toString());
      details.put("reason", "MANUAL");
      details.put("note", text == null ? "" : text);
      details.put("userAgent", userAgent == null ? "" : userAgent.substring(0, Math.min(userAgent.length(), 500)));
      if (via != null) {
        details.put("via", via);
      }
      audit.record(user.actor(), null, "mcp.key.expire", "mcp_key", locked.getId().toString(), details);
      return locked;
    });
    return view(done, people(List.of(done)), user.id(), accessLog.countByKeys(List.of(done.getId())));
  }

  // ── 검사 ──────────────────────────────────────────────────────────

  /**
   * 접근 기록에 남길 키 — 표시 앞부분 · 이름 · 주인(원문 · 해시는 없다). 찾은 키면 거절된 요청(만료 · 주인 계정 정지)에도 붙는다.
   */
  public record KeyRef(UUID id, String prefix, String name, UUID ownerId, String ownerName) {
    static KeyRef of(McpApiKey k) {
      return new KeyRef(k.getId(), k.getKeyPrefix(), k.getName(), k.getOwnerUserId(), k.getOwnerName());
    }
  }

  /**
   * 검증 결과 — 성공이면 principal, 실패면 HTTP 상태와 코드.
   *
   * @param key 찾은 키(성공 · 만료 · 주인 계정 정지). 없는 키 · 모양이 틀린 키면 null
   */
  public record Verdict(McpKeyPrincipal principal, int status, String code, String message, KeyRef key) {
    static Verdict ok(McpKeyPrincipal principal, KeyRef key) {
      return new Verdict(principal, 200, null, null, key);
    }

    static Verdict reject(int status, String code, String message, KeyRef key) {
      return new Verdict(null, status, code, message, key);
    }
  }

  /**
   * 요청마다 검사한다(캐시 없음) — 만료가 다음 요청에 바로 반영된다.
   * 순서: 모양 → 원문 SHA-256 으로 행 → 기간 → 주인 계정 활성 → 입구와 주인의 지금 플랫폼 역할.
   * 키는 워크스페이스에 묶이지 않는다 — 어느 워크스페이스 · 프로젝트를 쓸 수 있는지는 도구마다 {@link McpScope} 가
   * 키 주인의 지금 멤버십 · 권한으로 판정한다.
   *
   * <p>입구는 주인의 지금 플랫폼 역할로 가른다(2026-11-29 ADR-031, 일감 #418) — 키를 받을 때가 아니라 요청마다 본다:
   * <ul>
   *   <li>주인이 시스템 관리자면 시스템 관리 입구에서만(다른 입구는 403 {@code SYSTEM_ADMIN_KEY_SYSTEM_ONLY} — 시스템 관리자는 워크스페이스가 없다)</li>
   *   <li>시스템 관리 입구는 주인이 지금 시스템 관리자인 키만(아니면 403 {@code SYSTEM_ADMIN_REQUIRED} — 역할을 거두면 다음 요청부터 막힌다)</li>
   * </ul>
   */
  @Transactional
  public Verdict authenticate(String token, McpEndpoint entry) {
    McpApiKey key = McpKeyTokenCodec.wellFormed(token) ? keys.findByKeyHash(McpKeyTokenCodec.hash(token)).orElse(null)
        : null;
    if (key == null) {
      return Verdict.reject(401, "MCP_KEY_INVALID", "MCP 키가 올바르지 않습니다.", null);
    }
    Instant now = Instant.now(clock);
    if (!key.isActive(now)) {
      return Verdict.reject(401, "MCP_KEY_EXPIRED", "만료된 MCP 키입니다.", KeyRef.of(key));
    }
    if (!ownerActive(key)) {
      return Verdict.reject(403, "MCP_PRINCIPAL_INACTIVE", "키 주인 계정을 쓸 수 없는 상태입니다.", KeyRef.of(key));
    }
    boolean systemAdmin = ownerSystemAdmin(key);
    if (systemAdmin && entry != McpEndpoint.SYSTEM) {
      return Verdict.reject(403, "SYSTEM_ADMIN_KEY_SYSTEM_ONLY",
          "시스템 관리자의 MCP 키는 시스템 관리 입구(/mcp/system)에서만 씁니다 — 시스템 관리자는 워크스페이스가 없습니다.", KeyRef.of(key));
    }
    if (!systemAdmin && entry == McpEndpoint.SYSTEM) {
      return Verdict.reject(403, "SYSTEM_ADMIN_REQUIRED",
          "시스템 관리 입구는 시스템 관리자의 키만 받습니다. 일감은 /mcp/issue, 프로젝트 관리는 /mcp/project, "
              + "워크스페이스 관리는 /mcp/admin 으로 붙으십시오.", KeyRef.of(key));
    }
    keys.touchLastUsed(key.getId(), now, now.minus(LAST_USED_GAP));
    return Verdict.ok(new McpKeyPrincipal(key.getId(), key.getName(), entry, key.getOwnerUserId(), key.getOwnerName()),
        KeyRef.of(key));
  }

  /**
   * 키를 지금 쓸 수 있는가 — 첨부 티켓을 쓸 때 다시 본다(티켓을 받은 뒤 키를 만료시켰거나 주인 계정이 정지됐으면 티켓도 못 쓴다).
   * 검사: 기간 → 주인 계정 활성 → 주인이 시스템 관리자가 아님(시스템 관리자의 키는 워크스페이스의 첨부에 닿지 않는다 — 시스템 관리 입구에서만
   * 쓴다). 워크스페이스는 티켓을 쓰는 쪽이 {@link McpScope} 로 다시 본다.
   */
  @Transactional(readOnly = true)
  public boolean usable(UUID keyId) {
    McpApiKey key = keys.findById(keyId).orElse(null);
    return key != null && key.isActive(Instant.now(clock)) && ownerActive(key) && !ownerSystemAdmin(key);
  }

  private boolean ownerActive(McpApiKey key) {
    UserProfile owner = users.findById(key.getOwnerUserId()).orElse(null);
    return owner != null && owner.isActive();
  }

  /** 주인의 지금 플랫폼 역할(DB 사본 — 로그인할 때 토큰으로 맞춘다)이 시스템 관리자인가 */
  private boolean ownerSystemAdmin(McpApiKey key) {
    return users.findById(key.getOwnerUserId()).map(u -> u.hasPlatformRole(PlatformRole.SYSTEM_ADMIN)).orElse(false);
  }

  // ── 도움 ──────────────────────────────────────────────────────────

  private Map<UUID, UserProfile> people(List<McpApiKey> rows) {
    Set<UUID> ids = new java.util.HashSet<>();
    rows.forEach(k -> {
      ids.add(k.getOwnerUserId());
      if (k.getExpiredBy() != null) {
        ids.add(k.getExpiredBy());
      }
    });
    Map<UUID, UserProfile> map = new HashMap<>();
    users.findAllById(ids).forEach(u -> map.put(u.getId(), u));
    return map;
  }

  private static Person person(Map<UUID, UserProfile> people, UUID id) {
    if (id == null) {
      return null;
    }
    UserProfile u = people.get(id);
    return u == null ? new Person(id, null, null) : new Person(u.getId(), u.getUsername(), u.getDisplayName());
  }

  /** 한 줄 — 발급한 IP · 프로그램 · 호출 수는 주인에게만. calls 가 null 이면 호출 수를 세지 않은 목록(워크스페이스 관리 화면) */
  private KeyView view(McpApiKey k, Map<UUID, UserProfile> people, UUID viewer, Map<UUID, Long> calls) {
    Instant now = Instant.now(clock);
    boolean mine = k.getOwnerUserId().equals(viewer);
    return new KeyView(k.getId(), k.getName(), k.getKeyPrefix(), k.isActive(now) ? "ACTIVE" : "EXPIRED",
        person(people, k.getOwnerUserId()), k.getCreatedAt(), k.getExpiresAt(), k.getLastUsedAt(),
        mine ? k.getIssuedIp() : null, mine ? k.getIssuedUserAgent() : null, person(people, k.getExpiredBy()),
        k.getExpireReason() == null ? null : k.getExpireReason().name(), k.getExpireNote(), mine,
        mine && calls != null ? calls.getOrDefault(k.getId(), 0L) : null);
  }
}
