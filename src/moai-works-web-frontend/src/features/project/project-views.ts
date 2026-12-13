/**
 * 프로젝트 홈의 보기 — 팀 사무실(일감 #1058) · 목록 · WBS(간트, 일감 #1019) · 칸반(일감 #1020). 주소의 view 에 남는다.
 * 첫 탭이자 기본은 팀 사무실이다(일감 #1076 — 사용자 「오피스 빌리지 틀어가면 프로젝트별 사무실이 있고 그 메뉴에 일감 탭이 있는건?」 · 「팀 사무실이 첫번째」 ·
 * 「프로젝트 들어가면 팀사무실, 일감, WBS, 칸반보드」). 공수(예전 메뉴 · 주소 effort)도 탭이다 — 멤버 · 모듈 · 일감 템플릿 · 설정 · 보관은 「관리」 단추.
 */
export type ProjectView = 'office' | 'list' | 'wbs' | 'board' | 'effort';
export const projectViews: readonly ProjectView[] = ['office', 'list', 'wbs', 'board', 'effort'];

/**
 * 주소의 보기 — view 가 없으면 팀 사무실. 다만 view 없이 목록 조건만 단 예전 링크(?status=… — 목록이 기본이던 때의 알림 · 즐겨찾기)는 목록으로 연다.
 */
export function projectViewOf(params: URLSearchParams): ProjectView {
  const asked = projectViews.find((v) => v === params.get('view'));
  if (asked) {
    return asked;
  }
  return [...params.keys()].length > 0 ? 'list' : 'office';
}
