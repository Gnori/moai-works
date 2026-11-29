package com.moai.works.api.account;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import jakarta.persistence.LockModeType;

public interface UserProfileRepository extends JpaRepository<UserProfile, UUID> {

  @Query("select u from UserProfile u where lower(u.email) = lower(?1)")
  Optional<UserProfile> findByEmail(String email);

  /** 아이디(username, 대소문자 없이)로 — MCP 도구가 사람 조건(감사 · 접근 기록 · 공수)을 아이디로 받을 때 */
  @Query("select u from UserProfile u where lower(u.username) = lower(?1)")
  Optional<UserProfile> findByUsernameIgnoreCase(String username);

  /** 개인 워크스페이스를 만들 때 같은 계정의 동시 요청을 줄 세운다. */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select u from UserProfile u where u.id = ?1")
  Optional<UserProfile> lockById(UUID id);

  List<UserProfile> findByStatusOrderBySignedUpAtAsc(AccountStatus status, Pageable page);

  /** 아이디로 — 시스템 관리 MCP 도구가 계정을 아이디로 받는다(일감 #418). 아이디는 대소문자 없이 하나다(Keycloak) */
  @Query("select u from UserProfile u where lower(u.username) = lower(?1)")
  Optional<UserProfile> findByUsername(String username);
}
