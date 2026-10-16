import type { ColumnInfo, Lib } from '@/lib/api';

// Option names mirror the backend's ChartRequest (backend/app/schemas/charts.py)
export type ChartType =
  | 'bar' | 'line' | 'area' | 'scatter' | 'pie'
  | 'histogram' | 'box' | 'violin' | 'heatmap';
export type Agg = 'none' | 'sum' | 'mean' | 'median' | 'count' | 'nunique' | 'min' | 'max' | 'std';
export type FilterOp =
  | 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte'
  | 'in' | 'not_in' | 'contains' | 'is_null' | 'not_null';

export type Filter = {
  id: number;
  column: string;
  op: FilterOp;
  value: string | string[];
};

export type ChartOptions = {
  chart_type: ChartType;
  x: string | null;
  y: string | null;
  z: string | null;
  color: string | null;
  size: string | null;
  symbol: string | null;
  facet_col: string | null;
  facet_row: string | null;

  filters: Filter[];
  agg: Agg;
  time_bucket: 'none' | 'D' | 'W' | 'M' | 'Q' | 'Y';
  dropna: boolean;
  sort_by: 'none' | 'x' | 'y';
  sort_desc: boolean;
  top_n: number | null;
  cumulative: boolean;
  rolling_window: number | null;

  title: string;
  x_label: string;
  y_label: string;
  orientation: 'v' | 'h';
  barmode: 'group' | 'stack' | 'relative' | 'overlay';
  nbins: number | null;
  histnorm: 'none' | 'percent' | 'probability' | 'density' | 'probability density';
  marginal: 'none' | 'histogram' | 'box' | 'violin' | 'rug';
  points: 'outliers' | 'suspectedoutliers' | 'all' | 'none';
  notched: boolean;
  line_shape: 'linear' | 'spline' | 'hv' | 'vh';
  markers: boolean;
  hole: number;
  text_auto: boolean;
  log_x: boolean;
  log_y: boolean;
  opacity: number;
  // 'theme' sends the app's --chart-* colors; the rest are plotly palettes
  palette: 'theme' | 'Plotly' | 'D3' | 'G10' | 'T10' | 'Set2' | 'Pastel' | 'Bold' | 'Vivid' | 'Safe' | 'Prism';
  continuous_scale: 'Blues' | 'Greens' | 'Reds' | 'Viridis' | 'Cividis' | 'Plasma' | 'Turbo' | 'RdBu' | 'Spectral';
  show_legend: boolean;
  height: number;
};

export const DEFAULT_OPTIONS: ChartOptions = {
  chart_type: 'bar',
  x: null, y: null, z: null,
  color: null, size: null, symbol: null, facet_col: null, facet_row: null,
  filters: [],
  agg: 'count',
  time_bucket: 'none',
  dropna: true,
  sort_by: 'none',
  sort_desc: false,
  top_n: null,
  cumulative: false,
  rolling_window: null,
  title: '', x_label: '', y_label: '',
  orientation: 'v',
  barmode: 'group',
  nbins: null,
  histnorm: 'none',
  marginal: 'none',
  points: 'outliers',
  notched: false,
  line_shape: 'linear',
  markers: false,
  hole: 0,
  text_auto: false,
  log_x: false,
  log_y: false,
  opacity: 1,
  palette: 'theme',
  continuous_scale: 'Blues',
  show_legend: true,
  height: 500,
};

// Controls shown in the panel; each chart type lists the ones that apply to it
export type Feature =
  | 'z' | 'color' | 'size' | 'symbol' | 'facets'
  | 'time_bucket' | 'sort' | 'top_n' | 'running'
  | 'orientation' | 'barmode' | 'nbins' | 'histnorm' | 'marginal'
  | 'points' | 'notched' | 'line' | 'hole' | 'text_auto' | 'log' | 'opacity'
  | 'palette' | 'continuous_scale';

type ChartSpec = {
  label: string;
  description: string;
  xLabel: string;
  yLabel: string;
  xRequired: boolean;
  // 'pandas': grouped and aggregated before plotting.
  // 'histfunc': plotly aggregates Y (or Z) per bin.
  // false: plots raw rows.
  agg: 'pandas' | 'histfunc' | false;
  features: Feature[];
};

export const CHART_TYPES: Record<ChartType, ChartSpec> = {
  bar: {
    label: 'Bar', description: 'Compare totals across categories',
    xLabel: 'X axis', yLabel: 'Y axis', xRequired: true, agg: 'pandas',
    features: ['color', 'facets', 'time_bucket', 'sort', 'top_n', 'running', 'orientation',
      'barmode', 'text_auto', 'log', 'opacity', 'palette'],
  },
  line: {
    label: 'Line', description: 'Show a trend over time or order',
    xLabel: 'X axis', yLabel: 'Y axis', xRequired: true, agg: 'pandas',
    features: ['color', 'symbol', 'facets', 'time_bucket', 'sort', 'top_n', 'running', 'line',
      'log', 'opacity', 'palette'],
  },
  area: {
    label: 'Area', description: 'A trend with the volume filled in',
    xLabel: 'X axis', yLabel: 'Y axis', xRequired: true, agg: 'pandas',
    features: ['color', 'facets', 'time_bucket', 'sort', 'top_n', 'running', 'line', 'log',
      'opacity', 'palette'],
  },
  scatter: {
    label: 'Scatter', description: 'See how two numbers relate',
    xLabel: 'X axis', yLabel: 'Y axis', xRequired: true, agg: 'pandas',
    features: ['color', 'size', 'symbol', 'facets', 'time_bucket', 'top_n', 'marginal', 'log',
      'opacity', 'palette', 'continuous_scale'],
  },
  pie: {
    label: 'Pie', description: 'Show parts of a whole',
    xLabel: 'Slices', yLabel: 'Slice size', xRequired: true, agg: 'pandas',
    features: ['facets', 'sort', 'top_n', 'hole', 'text_auto', 'opacity', 'palette'],
  },
  histogram: {
    label: 'Histogram', description: 'See how values are distributed',
    xLabel: 'Column', yLabel: 'Value to aggregate', xRequired: true, agg: 'histfunc',
    features: ['color', 'facets', 'orientation', 'barmode', 'nbins', 'histnorm', 'marginal',
      'running', 'text_auto', 'log', 'opacity', 'palette'],
  },
  box: {
    label: 'Box', description: 'Compare spread and outliers',
    xLabel: 'Group by', yLabel: 'Values', xRequired: false, agg: false,
    features: ['color', 'facets', 'top_n', 'orientation', 'points', 'notched', 'log', 'palette'],
  },
  violin: {
    label: 'Violin', description: 'Compare the shape of distributions',
    xLabel: 'Group by', yLabel: 'Values', xRequired: false, agg: false,
    features: ['color', 'facets', 'top_n', 'orientation', 'points', 'log', 'palette'],
  },
  heatmap: {
    label: 'Heatmap', description: 'Spot patterns across two columns',
    xLabel: 'X axis', yLabel: 'Y axis', xRequired: true, agg: 'histfunc',
    features: ['z', 'facets', 'nbins', 'text_auto', 'continuous_scale'],
  },
};

export const has = (type: ChartType, feature: Feature) => CHART_TYPES[type].features.includes(feature);

export const AGG_LABELS: Record<Agg, string> = {
  none: 'None (each row)',
  count: 'Count rows',
  nunique: 'Count distinct',
  sum: 'Sum',
  mean: 'Average',
  median: 'Median',
  min: 'Minimum',
  max: 'Maximum',
  std: 'Standard deviation',
};
// Plotly's histfunc only supports these
export const HISTFUNC_AGGS: Agg[] = ['none', 'count', 'sum', 'mean', 'min', 'max'];

export const FILTER_OP_LABELS: Record<FilterOp, string> = {
  eq: 'is', ne: 'is not',
  gt: '>', gte: '≥', lt: '<', lte: '≤',
  in: 'is any of', not_in: 'is none of',
  contains: 'contains',
  is_null: 'is empty', not_null: 'is not empty',
};

export function filterOpsFor(column: ColumnInfo | undefined): FilterOp[] {
  const empty: FilterOp[] = ['is_null', 'not_null'];
  switch (column?.kind) {
    case 'number':
      return ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', ...(column.values ? ['in', 'not_in'] as FilterOp[] : []), ...empty];
    case 'datetime':
      return ['gte', 'lte', 'gt', 'lt', ...empty];
    case 'category':
    case 'boolean':
      return ['eq', 'ne', 'in', 'not_in', 'contains', ...empty];
    default:
      return ['contains', 'eq', 'ne', ...empty];
  }
}

// Which columns make sense in each slot
const MAX_GROUPS = 50;
const MAX_FACETS = 30;
export const isNumeric = (c: ColumnInfo) => c.kind === 'number' || c.kind === 'boolean';
export const isGroupable = (c: ColumnInfo) => c.unique <= MAX_GROUPS && c.kind !== 'text';
export const isFacetable = (c: ColumnInfo) => c.unique <= MAX_FACETS && c.kind !== 'text';

export function yAccepts(options: ChartOptions): (c: ColumnInfo) => boolean {
  const spec = CHART_TYPES[options.chart_type];
  // Counting works on any column; every other aggregation and every raw
  // value axis (except a heatmap's) needs numbers
  if (options.agg === 'count' || options.agg === 'nunique') return () => true;
  if (options.chart_type === 'heatmap') return () => true;
  if (spec.agg === 'pandas' && options.agg === 'none' && options.chart_type !== 'pie') return () => true;
  return isNumeric;
}

export type ColumnField = 'x' | 'y' | 'z' | 'color' | 'size' | 'symbol' | 'facet_col' | 'facet_row';

/**
 * Which libraries use a column field with the current options. Plotly always
 * draws it; pandas also uses it when the data is grouped, ranked, sorted or
 * given running totals by it. `why` says what pandas does with it.
 * Mirrors build_chart in backend/app/services/charts.py.
 */
export function columnLibs(
  field: ColumnField,
  options: ChartOptions,
  columns: ColumnInfo[],
): { libs: Lib[]; why?: string } {
  const type = options.chart_type;
  const spec = CHART_TYPES[type];
  const column = (name: string | null) => columns.find((c) => c.name === name);
  const aggregated = spec.agg === 'pandas' && options.agg !== 'none';
  const running = has(type, 'running') && spec.agg === 'pandas' && (options.cumulative || options.rolling_window !== null);
  const sorted = has(type, 'sort') && options.sort_by !== 'none';
  const topN = has(type, 'top_n') && options.top_n !== null;
  const bucketed = has(type, 'time_bucket') && options.time_bucket !== 'none' && column(options.x)?.kind === 'datetime';

  const uses: string[] = [];
  // An empty control isn't used by either library
  if (!options[field]) return { libs: ['plotly'] };
  if (field === 'x') {
    if (bucketed) uses.push('rounded to the start of each period with dt.to_period');
    if (aggregated) uses.push('the column groupby groups rows by');
    if (topN) uses.push('ranked to keep the top N');
    if (sorted || running) uses.push('sorted with sort_values');
  } else if (field === 'y') {
    if (aggregated && options.y) uses.push(`combined per group with .${options.agg}()`);
    const yColumn = column(options.y);
    if (topN && spec.agg === 'pandas' && yColumn && isNumeric(yColumn)) uses.push('summed to rank the top N');
    if (sorted && options.sort_by === 'y') uses.push('sorted with sort_values');
    if (running) uses.push('replaced with running totals or rolling averages');
  } else if (field === 'color' || field === 'symbol' || field === 'facet_col' || field === 'facet_row') {
    if (aggregated) uses.push('an extra groupby key, so each group gets its own value');
    if (running) uses.push('running totals restart for each group');
  }
  return uses.length ? { libs: ['pandas', 'plotly'], why: uses.join('; ') } : { libs: ['plotly'] };
}

/** What the user still has to choose before a chart can be drawn, if anything. */
export function missingChoice(options: ChartOptions): string | null {
  const spec = CHART_TYPES[options.chart_type];
  if (spec.xRequired && !options.x) return `Choose a column for ${spec.xLabel.toLowerCase()}.`;
  if ((options.chart_type === 'box' || options.chart_type === 'violin') && !options.y) {
    return 'Choose a column of values.';
  }
  if (options.chart_type === 'heatmap' && !options.y) return 'Choose a column for the Y axis.';
  if (spec.agg === 'pandas' && !options.y && options.agg !== 'count') {
    return options.agg === 'none'
      ? 'Choose a Y column, or set aggregation to Count rows.'
      : `Choose a Y column to take the ${AGG_LABELS[options.agg].toLowerCase()} of.`;
  }
  return null;
}

/** A sensible first chart, so the page doesn't open empty. */
export function initialOptions(columns: ColumnInfo[]): Partial<ChartOptions> {
  const category = columns.find((c) => c.kind === 'category' && c.unique > 1);
  if (category) return { chart_type: 'bar', x: category.name, agg: 'count', sort_by: 'y', sort_desc: true };
  const number = columns.find(isNumeric);
  if (number) return { chart_type: 'histogram', x: number.name, agg: 'none' };
  return {};
}

/**
 * Builds the request body. Options stay in state when their control is
 * hidden (switching chart type and back keeps them), so only the ones
 * that apply to the current chart are sent. Also drops unfinished
 * filters and resolves the palette.
 */
export function toRequest(options: ChartOptions, columns: ColumnInfo[], themeColors: string[]) {
  const { palette, filters, ...rest } = options;
  const type = options.chart_type;
  const on = (feature: Feature) => has(type, feature);
  const xKind = columns.find((c) => c.name === options.x)?.kind;
  const blank = (s: string) => s.trim() || null;
  return {
    ...rest,
    z: on('z') ? rest.z : null,
    color: on('color') ? rest.color : null,
    size: on('size') && rest.agg === 'none' ? rest.size : null,
    symbol: on('symbol') ? rest.symbol : null,
    facet_col: on('facets') ? rest.facet_col : null,
    facet_row: on('facets') ? rest.facet_row : null,
    agg: CHART_TYPES[type].agg ? rest.agg : 'none',
    time_bucket: on('time_bucket') && xKind === 'datetime' ? rest.time_bucket : 'none',
    sort_by: on('sort') ? rest.sort_by : 'none',
    top_n: on('top_n') ? rest.top_n : null,
    cumulative: on('running') && rest.cumulative,
    rolling_window: on('running') && CHART_TYPES[type].agg === 'pandas' ? rest.rolling_window : null,
    marginal: on('marginal') ? rest.marginal : 'none',
    title: blank(rest.title),
    x_label: blank(rest.x_label),
    y_label: blank(rest.y_label),
    palette: palette === 'theme' ? null : palette,
    color_sequence: palette === 'theme' && themeColors.length ? themeColors : null,
    filters: filters
      .filter((f) => {
        if (!f.column) return false;
        if (f.op === 'is_null' || f.op === 'not_null') return true;
        return Array.isArray(f.value) ? f.value.length > 0 : f.value.trim() !== '';
      })
      .map(({ column, op, value }) => ({
        column,
        op,
        value: op === 'is_null' || op === 'not_null' ? null : value,
      })),
  };
}
