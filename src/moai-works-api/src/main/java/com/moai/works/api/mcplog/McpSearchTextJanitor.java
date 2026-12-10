package com.moai.works.api.mcplog;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 찾은 글 지우기 — MCP 찾기 도구의 찾은 글({@code mcp_search_text}, 접근 기록과 떼어 둔 것 — V35)을 보존 기간이 지나면 지운다(일감 #982,
 * moai-wiki 보안 결정과 같다). 한 시간마다(api 가 뜬 뒤 1분쯤에 처음). 지운 뒤에도 접근 기록의 인자 요약에 길이 · sha256 · 묶음 해시는 남고
 * 글만 보이지 않는다.
 */
@Component
public class McpSearchTextJanitor {

  private static final Logger log = LoggerFactory.getLogger(McpSearchTextJanitor.class);

  /** @param days 찾은 글을 두는 날 수(1 ~ 3650, 기본 30) */
  @ConfigurationProperties(prefix = "moai-works.mcp.search-text")
  public record Properties(Integer days) {

    public Properties {
      days = days == null || days < 1 ? 30 : Math.min(days, 3650);
    }
  }

  private final NamedParameterJdbcTemplate jdbc;
  private final Properties props;
  private final Clock clock;

  public McpSearchTextJanitor(NamedParameterJdbcTemplate jdbc, Properties props, Clock clock) {
    this.jdbc = jdbc;
    this.props = props;
    this.clock = clock;
  }

  /** 찾은 글을 두는 날 수 */
  public int days() {
    return props.days();
  }

  /** 보존 기간이 지난 찾은 글을 지운다. @return 지운 수 */
  public int clearOld() {
    Instant before = Instant.now(clock).minus(Duration.ofDays(props.days()));
    return jdbc.update("DELETE FROM mcp_search_text WHERE occurred_at < :before",
        new MapSqlParameterSource("before", Timestamp.from(before)));
  }

  @Scheduled(fixedDelayString = "PT1H", initialDelayString = "PT1M")
  public void tick() {
    try {
      int n = clearOld();
      if (n > 0) {
        log.info("MCP 찾은 글 {}개를 지웠다 — 보존 기간 {}일", n, props.days());
      }
    } catch (RuntimeException e) {
      log.error("MCP 찾은 글 지우기 오류", e);
    }
  }
}
