import { useColorScheme, useTheme, type Theme } from '@mui/material/styles';
import { BarChart } from '@mui/x-charts/BarChart';
import { useTranslation } from 'react-i18next';

import { statusGroupColors, statusGroups, type StatusGroup } from './effort-status';

/** CSS 변수 테마의 밝기별 값 (ChartCanvas 와 같은 까닭 — SVG fill 에는 CSS 변수를 쓸 수 없다) */
type SchemedTheme = Theme & { colorSchemes?: Partial<Record<'light' | 'dark', { palette: Theme['palette'] }>> };

/**
 * 줄마다 상태 묶음을 쌓은 막대(일감 #784) — 이 파일만 @mui/x-charts 를 불러온다(EffortCharts 가 lazy 로 받는다).
 * 기간이 아닌 기준은 가로 막대(이름이 길다), 기간은 세로 막대(시간이 옆으로 흐른다). 축의 수는 정수만.
 * 마우스를 올리면 그 줄의 묶음별 수(툴팁), 범례에는 묶음 이름과 합계 수를 글로 적는다(색만으로 전하지 않는다).
 * 쌓은 조각 사이에는 바탕색 테두리로 틈을 둔다.
 */
export default function EffortStatusChart({ labels, counts, horizontal }: {
  /** 줄 이름 (차례대로) */
  labels: string[];
  /** 묶음 → 줄마다 수 (labels 와 같은 차례) */
  counts: Record<StatusGroup, number[]>;
  horizontal: boolean;
}) {
  const { t, i18n } = useTranslation('effort');
  const theme = useTheme() as SchemedTheme;
  const { mode, systemMode } = useColorScheme();
  const scheme = (mode === 'system' ? systemMode : mode) === 'dark' ? 'dark' : 'light';
  const surface = theme.colorSchemes?.[scheme]?.palette.background.paper ?? theme.palette.background.paper;
  const numbers = new Intl.NumberFormat(i18n.language);
  const shown = statusGroups.filter((g) => counts[g].some((n) => n > 0));
  // 이름이 길면 축에서 줄인다 — 툴팁 머리에는 축 값 그대로(줄인 이름)라 아래 표에서 전체 이름을 본다
  const axisLabels = labels.map((label) => (label.length > 22 ? `${label.slice(0, 21)}…` : label));
  const series = shown.map((group) => ({
    id: group,
    label: `${t(`charts.groups.${group}`)} ${numbers.format(counts[group].reduce((a, b) => a + b, 0))}`,
    data: counts[group],
    color: statusGroupColors[scheme][group],
    stack: 'status',
    valueFormatter: (value: number | null) => (value ? t('charts.count', { count: value }) : null),
  }));
  const labelsAxis = { id: 'labels', scaleType: 'band' as const, data: axisLabels };
  const valuesAxis = { id: 'values', tickMinStep: 1, valueFormatter: (v: number) => numbers.format(v) };
  const height = horizontal ? Math.max(180, labels.length * 34 + 90) : 300;
  return (
    <BarChart
      height={height}
      layout={horizontal ? 'horizontal' : 'vertical'}
      series={series}
      xAxis={horizontal ? [valuesAxis] : [labelsAxis]}
      yAxis={horizontal ? [{ ...labelsAxis, width: 'auto' }] : [{ ...valuesAxis, width: 'auto' }]}
      grid={horizontal ? { vertical: true } : { horizontal: true }}
      borderRadius={4}
      skipAnimation
      slotProps={{ legend: { position: { vertical: 'top', horizontal: 'start' }, direction: 'horizontal' } }}
      sx={{ '& .MuiBarElement-root': { stroke: surface, strokeWidth: 1 } }}
    />
  );
}
