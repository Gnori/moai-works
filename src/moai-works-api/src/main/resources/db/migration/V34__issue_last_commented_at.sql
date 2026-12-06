-- 일감의 마지막 댓글 시각 (2026-12-06, moai-works 일감 #675 — moai-echoworld PM 제안)
--   "search_issues 결과에 마지막 댓글 시각 칸 · 그 정렬(지금은 댓글로 updatedAt 이 안 바뀜)"
-- 댓글을 달아도 일감의 판(row_version) · 고친 때(updated_at)는 그대로다 — 댓글 때문에 Agent 가 쥔 rowVersion 이 낡지 않게(댓글 달기의 규칙).
-- 그래서 새 댓글이 달린 일감을 찾는 칸을 따로 둔다. 댓글 줄(이력 줄 가운데 notes 가 있는 줄 — 고치며 단 까닭 포함)이 생길 때 그 줄의 시각으로
-- 바꾼다. 댓글을 고치거나 지워도 그대로다(마지막으로 댓글이 달린 때). 지금 있는 댓글로 채운다.
ALTER TABLE issue ADD COLUMN last_commented_at timestamptz;

UPDATE issue i
SET last_commented_at = c.at
FROM (SELECT issue_id, max(created_at) AS at FROM issue_journal WHERE notes IS NOT NULL GROUP BY issue_id) c
WHERE c.issue_id = i.id;
