-- 팀 사무실 배경 · 빌리지 바탕을 고른다(2026-12-14 일감 #1093 — 사용자 「빌리지 배경도 여러개에서 선택하면 좋겠지」 · 「사무실도」).
-- 비어 있으면 화면이 정한다(사무실은 프로젝트 key 차례로 겹치지 않게 나누고, 빌리지는 봄 잔디). 값은 api 의 OfficeScene 목록 안에서만.
ALTER TABLE project ADD COLUMN office_theme varchar(20);
COMMENT ON COLUMN project.office_theme IS '팀 사무실 배경 · 빌리지 건물 테마 — 비면 자동(OfficeScene.THEMES)';

ALTER TABLE workspace ADD COLUMN village_ground varchar(20);
COMMENT ON COLUMN workspace.village_ground IS '오피스 빌리지 바탕 — 비면 봄 잔디(OfficeScene.GROUNDS)';
