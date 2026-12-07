import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';

import { personName, useIssueTypeName } from '@/features/issue/issue-labels';
import type { EffortGroupBy, EffortReport as Report, EffortRow } from '@/shared/api/types';
import { importWithReload } from '@/shared/lib/chunk-reload';
import { useLabels } from '@/shared/lib/labels';

import { groupStatusCounts, stackedRows, statusBars, statusGroups, STACKED_ROW_LIMIT, type StatusGroup } from './effort-status';

const EffortStatusChart = lazy(() => importWithReload(() => import('./EffortStatusChart')));

/**
 * 상태별 일감 차트(2026-12-07 사용자: "차트로 더 만들어줘" · "전체, 상태별 집계 차트", 일감 #784) — 지금 조건(기간 · 프로젝트 · 유형 ·
 * 사람 · 에이전트 세션)으로 그 기간에 등록된 일감을 상태로 나눠 본다. 수는 서버가 준다(registeredCount · statusCounts).
 *
 * <ul>
 *   <li>전체 — 상태 하나에 막대 하나(상태 차례, 한 색), 줄 끝에 수 · 비율을 글로.</li>
 *   <li>상태별 집계 — 모은 기준의 줄마다 상태 묶음을 쌓은 막대(EffortStatusChart, lazy). 일감으로 모으면 없다.</li>
 * </ul>
 * 등록 일감이 하나도 없으면 그리지 않는다.
 */
export function EffortCharts({ report }: { report: Report }) {
  const { t } = useTranslation('effort');
  const labels = useLabels();
  const total = report.total;
  // 없으면(0 · 옛 api 가 아직 이 칸을 주지 않을 때) 그리지 않는다
  if (!total.registeredCount || !total.statusCounts) {
    return null;
  }
  const bars = statusBars(total.statusCounts);
  const stacked = stackedRows(report.rows, report.groupBy);
  return (
    <Box
      component="section"
      aria-label={t('charts.label')}
      sx={{
        p: 2,
        borderBottom: 1,
        borderColor: 'divider',
        display: 'grid',
        gap: 3,
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: stacked.rows.length > 0 ? 'minmax(260px, 2fr) minmax(0, 3fr)' : 'minmax(0, 560px)' },
        alignItems: 'start',
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="subtitle2" component="h3">
          {t('charts.overall')}
        </Typography>
        <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mb: 1.5 }}>
          {t('charts.overallTotal', { count: total.registeredCount })}
        </Typography>
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.75 }}>
          {bars.map((bar) => {
            const name = labels.issueStatus(bar.status);
            const figure = t('charts.share', { count: bar.count, share: bar.share });
            return (
              <Tooltip key={bar.status} title={`${name} · ${figure}`} placement="top" followCursor>
                <Box
                  component="li"
                  data-status={bar.status}
                  sx={{ display: 'grid', gridTemplateColumns: 'minmax(84px, 9rem) minmax(0, 1fr) auto', alignItems: 'center', columnGap: 1.25, py: 0.25 }}
                >
                  <Typography variant="body2" noWrap title={name}>
                    {name}
                  </Typography>
                  <Box aria-hidden sx={{ height: 10, borderRadius: 1, bgcolor: 'action.hover', overflow: 'hidden' }}>
                    <Box sx={{ height: '100%', width: `${Math.max(bar.share, 1.5)}%`, bgcolor: 'primary.main', borderRadius: '0 4px 4px 0' }} />
                  </Box>
                  <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: 'text.secondary' }}>
                    {figure}
                  </Typography>
                </Box>
              </Tooltip>
            );
          })}
        </Box>
      </Box>
      {stacked.rows.length > 0 && <StackedPanel rows={stacked.rows} omitted={stacked.omitted} groupBy={report.groupBy} />}
    </Box>
  );
}

function StackedPanel({ rows, omitted, groupBy }: { rows: EffortRow[]; omitted: number; groupBy: EffortGroupBy }) {
  const { t } = useTranslation('effort');
  const typeName = useIssueTypeName();
  const period = groupBy === 'day' || groupBy === 'week' || groupBy === 'month';
  const names = rows.map((row) => rowName(row, groupBy, typeName, t('table.unknownPerson')));
  const perRow = rows.map((row) => groupStatusCounts(row.statusCounts));
  const counts = Object.fromEntries(statusGroups.map((g) => [g, perRow.map((c) => c[g])])) as Record<StatusGroup, number[]>;
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="subtitle2" component="h3">
        {t('charts.byGroup', { group: t(`groupings.${groupBy}`) })}
      </Typography>
      <Typography variant="caption" component="p" sx={{ color: 'text.secondary' }}>
        {t('charts.groupsHelp')}
        {omitted > 0 && ` ${t('charts.omitted', { limit: STACKED_ROW_LIMIT, count: omitted })}`}
      </Typography>
      <Suspense fallback={<Skeleton variant="rounded" height={220} sx={{ mt: 1 }} />}>
        <EffortStatusChart labels={names} counts={counts} horizontal={!period} />
      </Suspense>
    </Box>
  );
}

/** 차트 축의 줄 이름 — 표의 이름과 같은 말(사람 · 유형 · 주 · 프로젝트) */
function rowName(row: EffortRow, groupBy: EffortGroupBy, typeName: (key: string, name?: string) => string, unknown: string): string {
  switch (groupBy) {
    case 'person':
      return (row.person && personName(row.person)) ?? unknown;
    case 'type':
      return row.type ? typeName(row.type, row.label) : row.label;
    case 'project':
      return row.project?.name ?? row.label;
    case 'week':
      return row.period ?? row.label;
    default:
      return row.label;
  }
}
