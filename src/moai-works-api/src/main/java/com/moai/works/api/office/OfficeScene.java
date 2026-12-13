package com.moai.works.api.office;

import java.util.List;

import com.moai.works.api.common.ApiException;

/**
 * 고를 수 있는 그림 목록 (2026-12-14 일감 #1093) — 팀 사무실 배경(빌리지 건물과 짝) · 빌리지 바탕. 그림 파일은 화면에 있고 api 는 이름만 지킨다.
 * 빈 값(null)은 "화면이 정함" — 사무실은 프로젝트 key 차례로 겹치지 않게, 빌리지는 봄 잔디.
 */
public final class OfficeScene {

  /** 사무실 배경 — 화면의 office-art.ts themes 와 같은 차례 */
  public static final List<String> THEMES = List.of("neon", "library", "loft", "nordic", "greenhouse", "cafe", "hanok",
      "lab");

  /** 빌리지 바탕 — 화면의 office-art.ts grounds 와 같은 차례 */
  public static final List<String> GROUNDS = List.of("meadow", "autumn", "winter", "harbor");

  private OfficeScene() {
  }

  /** 빈 글은 null(자동), 목록에 없으면 400 */
  public static String theme(String value) {
    return pick(value, THEMES, "INVALID_OFFICE_THEME", "고를 수 없는 사무실 배경입니다: ");
  }

  public static String ground(String value) {
    return pick(value, GROUNDS, "INVALID_VILLAGE_GROUND", "고를 수 없는 빌리지 바탕입니다: ");
  }

  private static String pick(String value, List<String> allowed, String code, String message) {
    if (value == null || value.isBlank()) {
      return null;
    }
    String v = value.trim();
    if (!allowed.contains(v)) {
      throw ApiException.badRequest(code, message + v);
    }
    return v;
  }
}
