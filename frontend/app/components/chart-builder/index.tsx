'use client'
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { createChart, getColumns, type ChartResult, type ColumnInfo } from '@/lib/api';
import { formatExpiry } from '@/lib/format';
import {
  AGG_LABELS,
  CHART_TYPES,
  columnLibs,
  DEFAULT_OPTIONS,
  HISTFUNC_AGGS,
  has,
  initialOptions,
  isFacetable,
  isGroupable,
  isNumeric,
  missingChoice,
  toRequest,
  yAccepts,
  type Agg,
  type ColumnField,
  type ChartOptions,
  type ChartType,
} from './config';
import { CodeSteps } from './code-steps';
import { chartSvg, downloadChart, fileName } from './export';
import { ColumnSelect, LibBadge, NumberInput, Section, Select, Slider, TextInput, Toggle } from './fields';
import { Filters } from './filters';
import { Plot } from './plot';
import { themeChartColors, useColorScheme } from './theme';

export function ChartBuilder() {
  const { id } = useParams<{ id: string }>();
  const [columns, setColumns] = useState<ColumnInfo[] | null>(null);
  const [rowCount, setRowCount] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [options, setOptions] = useState<ChartOptions>(DEFAULT_OPTIONS);
  const [result, setResult] = useState<ChartResult | null>(null);
  const [chartError, setChartError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  // An SVG of the chart, shown only when printing; set while a PDF export is in progress
  const [printImage, setPrintImage] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const scheme = useColorScheme();

  useEffect(() => {
    let cancelled = false;
    getColumns(id).then(
      (data) => {
        if (cancelled) return;
        setColumns(data.columns);
        setRowCount(data.rows);
        setExpiresAt(data.expires_at);
        setOptions({ ...DEFAULT_OPTIONS, ...initialOptions(data.columns) });
      },
      (err: Error) => {
        if (!cancelled) setLoadError(err.message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const missing = missingChoice(options);

  useEffect(() => {
    if (!columns || missing) return;
    const controller = new AbortController();
    // Wait until the user pauses, and drop requests that a newer change replaced
    const timer = setTimeout(async () => {
      setRendering(true);
      try {
        // Theme colors depend on light/dark mode, hence `scheme` in the deps
        const chart = await createChart(id, toRequest(options, columns, themeChartColors()), controller.signal);
        setResult(chart);
        setChartError(null);
      } catch (err) {
        if (!controller.signal.aborted) setChartError((err as Error).message);
      } finally {
        if (!controller.signal.aborted) setRendering(false);
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, columns, options, missing, scheme]);

  const set = <K extends keyof ChartOptions>(key: K, value: ChartOptions[K]) =>
    setOptions((o) => ({ ...o, [key]: value }));

  const setChartType = (chart_type: ChartType) =>
    setOptions((o) => {
      const next = { ...o, chart_type };
      const spec = CHART_TYPES[chart_type];
      // Histograms and heatmaps count rows by default; other aggregations need a Y/Z column
      if (spec.agg === 'histfunc' && (o.agg === 'count' || !HISTFUNC_AGGS.includes(o.agg))) next.agg = 'none';
      if (spec.agg === 'pandas' && CHART_TYPES[o.chart_type].agg !== 'pandas') next.agg = 'count';
      // Lines read left to right, so they almost always want X order
      if (chart_type === 'line' || chart_type === 'area') next.sort_by = 'x';
      // Box and violin plot a numeric Y; move a numeric X over if Y is empty
      const xColumn = columns?.find((c) => c.name === o.x);
      if ((chart_type === 'box' || chart_type === 'violin') && !o.y && xColumn && isNumeric(xColumn)) {
        next.y = o.x;
        next.x = null;
      }
      return next;
    });

  const exportPdf = async () => {
    if (!result) return;
    setExporting(true);
    try {
      const svg = await chartSvg(result.figure);
      // Browsers name the saved PDF after the page title
      const previousTitle = document.title;
      document.title = options.title.trim() || 'Chart';
      window.addEventListener(
        'afterprint',
        () => {
          document.title = previousTitle;
          setPrintImage(null);
        },
        { once: true },
      );
      // The print-only <img> opens the print dialog once it has loaded
      setPrintImage(svg);
    } catch (err) {
      setChartError(`Couldn't export the chart: ${(err as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  const download = async (format: 'png' | 'svg') => {
    if (!result) return;
    try {
      await downloadChart(result.figure, format, fileName(options.title));
    } catch (err) {
      setChartError(`Couldn't export the chart: ${(err as Error).message}`);
    }
  };

  if (loadError) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <div className="p-4 text-sm text-danger bg-danger/10 border border-danger/30 rounded-lg">
          {loadError}{' '}
          <Link href="/" className="font-medium underline">
            Upload a file
          </Link>
        </div>
      </div>
    );
  }

  const spec = CHART_TYPES[options.chart_type];
  const type = options.chart_type;
  const xColumn = columns?.find((c) => c.name === options.x);
  // For histograms and heatmaps, 'none' means plotly's default: count rows
  const aggOptions =
    spec.agg === 'histfunc'
      ? HISTFUNC_AGGS.filter((a) => a !== 'count').map((a) => ({
          value: a,
          label: a === 'none' ? 'Count rows' : AGG_LABELS[a],
        }))
      : (Object.keys(AGG_LABELS) as Agg[]).map((a) => ({ value: a, label: AGG_LABELS[a] }));
  // Badges for column controls: plotly always, pandas too when it groups, ranks or sorts by them
  const libsOf = (field: ColumnField) => {
    const { libs, why } = columnLibs(field, options, columns ?? []);
    return { lib: libs, why };
  };
  const plotted = result
    ? result.info.sampled
      ? `Showing a random sample of ${result.info.rows.toLocaleString()} of ${result.info.total_rows.toLocaleString()} rows`
      : `Plotted ${result.info.rows.toLocaleString()} ${options.agg !== 'none' && spec.agg === 'pandas' ? 'groups' : 'rows'} from ${result.info.total_rows.toLocaleString()} rows`
    : '';
  const yOptional = type === 'histogram' || (spec.agg === 'pandas' && options.agg === 'count');

  return (
    <div className="mx-auto w-full max-w-7xl">
      <Link href={`/datasets/${id}`} className="text-sm font-medium text-primary-strong hover:underline print:hidden">
        ← Back to preview
      </Link>
      <h1 className="mt-3 text-3xl font-semibold print:hidden">Build a visual chart</h1>
      <p className="mt-1 text-muted-foreground print:hidden">
        {columns
          ? `${rowCount.toLocaleString()} rows · ${columns.length} columns. The chart updates as you change options.` +
            (expiresAt ? ` This upload is deleted automatically on ${formatExpiry(expiresAt)}.` : '')
          : 'Loading columns…'}
      </p>

      {columns && (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <aside
            aria-label="Chart options"
            className="print:hidden bg-surface border border-border rounded-lg shadow-card divide-y divide-border lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto"
          >
            <div className="px-4 py-3 text-xs text-muted-foreground">
              Each option is tagged with the library that does the work: <LibBadge lib="pandas" /> prepares
              the data, <LibBadge lib="plotly" /> draws the chart. The code for each one is under the chart.
            </div>
            <Section title="Chart type" lib="plotly">
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Chart type">
                {(Object.keys(CHART_TYPES) as ChartType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={t === type}
                    title={CHART_TYPES[t].description}
                    className={`px-2 py-1.5 text-sm font-medium border rounded-md transition-colors ${
                      t === type
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-surface border-border hover:bg-surface-muted'
                    }`}
                    onClick={() => setChartType(t)}
                  >
                    {CHART_TYPES[t].label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{spec.description}.</p>
            </Section>

            <Section title="Data">
              <ColumnSelect
                label={spec.xLabel + (spec.xRequired ? '' : ' (optional)')}
                {...libsOf('x')}
                value={options.x}
                columns={columns}
                accepts={type === 'pie' || type === 'box' || type === 'violin' ? isGroupable : undefined}
                optional={!spec.xRequired}
                onChange={(v) => set('x', v)}
              />
              {has(type, 'time_bucket') && xColumn?.kind === 'datetime' && (
                <Select
                  label="Group dates by"
                  lib="pandas"
                  value={options.time_bucket}
                  options={[
                    { value: 'none', label: 'Exact time' },
                    { value: 'D', label: 'Day' },
                    { value: 'W', label: 'Week' },
                    { value: 'M', label: 'Month' },
                    { value: 'Q', label: 'Quarter' },
                    { value: 'Y', label: 'Year' },
                  ]}
                  onChange={(v) => set('time_bucket', v)}
                />
              )}
              {spec.agg && (
                <Select
                  label={spec.agg === 'histfunc' ? (type === 'heatmap' ? 'Combine cell values with' : 'Combine Y values with') : 'Aggregation'}
                  // Histograms and heatmaps aggregate inside plotly (histfunc), the rest in a pandas groupby
                  lib={spec.agg === 'histfunc' ? 'plotly' : 'pandas'}
                  hint={
                    spec.agg === 'histfunc'
                      ? `Used when a ${type === 'heatmap' ? 'cell value' : 'Y'} column is chosen; otherwise rows are counted.`
                      : options.agg === 'none'
                        ? 'Plots every row as-is.'
                        : `Groups rows by ${spec.xLabel.toLowerCase()}${options.color ? ' and color' : ''}, then combines Y.`
                  }
                  value={options.agg}
                  options={aggOptions}
                  onChange={(v) => set('agg', v)}
                />
              )}
              <ColumnSelect
                label={spec.yLabel + (yOptional ? ' (optional)' : '')}
                {...libsOf('y')}
                value={options.y}
                columns={columns}
                accepts={spec.agg === 'histfunc' && type === 'histogram' ? isNumeric : yAccepts(options)}
                optional={yOptional}
                onChange={(v) => set('y', v)}
              />
              {has(type, 'z') && (
                <ColumnSelect
                  label="Cell value (optional)"
                  {...libsOf('z')}
                  hint="Leave empty to count rows in each cell."
                  value={options.z}
                  columns={columns}
                  accepts={isNumeric}
                  optional
                  onChange={(v) => set('z', v)}
                />
              )}
              <Toggle label="Skip rows with empty values" lib="pandas" checked={options.dropna} onChange={(v) => set('dropna', v)} />
            </Section>

            {(has(type, 'color') || has(type, 'size') || has(type, 'symbol') || has(type, 'facets')) && (
              <Section title="Group & split">
                {has(type, 'color') && (
                  <ColumnSelect
                    label="Color by"
                    {...libsOf('color')}
                    value={options.color}
                    columns={columns}
                    accepts={type === 'scatter' ? (c) => isGroupable(c) || isNumeric(c) : isGroupable}
                    optional
                    onChange={(v) => set('color', v)}
                  />
                )}
                {has(type, 'size') && options.agg === 'none' && (
                  <ColumnSelect
                    label="Size by"
                    {...libsOf('size')}
                    value={options.size}
                    columns={columns}
                    accepts={isNumeric}
                    optional
                    onChange={(v) => set('size', v)}
                  />
                )}
                {has(type, 'symbol') && (
                  <ColumnSelect
                    label="Marker shape by"
                    {...libsOf('symbol')}
                    value={options.symbol}
                    columns={columns}
                    accepts={isGroupable}
                    optional
                    onChange={(v) => set('symbol', v)}
                  />
                )}
                {has(type, 'facets') && (
                  <>
                    <ColumnSelect
                      label="Small multiples: columns"
                      {...libsOf('facet_col')}
                      hint="One chart per value, side by side."
                      value={options.facet_col}
                      columns={columns}
                      accepts={isFacetable}
                      optional
                      onChange={(v) => set('facet_col', v)}
                    />
                    <ColumnSelect
                      label="Small multiples: rows"
                      {...libsOf('facet_row')}
                      value={options.facet_row}
                      columns={columns}
                      accepts={isFacetable}
                      optional
                      onChange={(v) => set('facet_row', v)}
                    />
                  </>
                )}
              </Section>
            )}

            <Section title={`Filter${options.filters.length ? ` (${options.filters.length})` : ''}`} lib="pandas">
              <Filters filters={options.filters} columns={columns} onChange={(v) => set('filters', v)} />
            </Section>

            {(has(type, 'sort') || has(type, 'top_n') || has(type, 'running')) && (
              <Section title="Sort & limit" lib={type === 'histogram' ? 'plotly' : 'pandas'}>
                {has(type, 'sort') && (
                  <>
                    <Select
                      label="Sort by"
                      value={options.sort_by}
                      options={[
                        { value: 'none', label: 'Data order' },
                        { value: 'x', label: `${spec.xLabel}` },
                        { value: 'y', label: `${spec.yLabel} value` },
                      ]}
                      onChange={(v) => set('sort_by', v)}
                    />
                    {options.sort_by !== 'none' && (
                      <Toggle label="Largest first" checked={options.sort_desc} onChange={(v) => set('sort_desc', v)} />
                    )}
                  </>
                )}
                {has(type, 'top_n') && (
                  <NumberInput
                    label={`Only the top N ${type === 'pie' ? 'slices' : 'categories'}`}
                    hint="Ranked by total Y, or by row count."
                    placeholder="All"
                    value={options.top_n}
                    min={1}
                    max={500}
                    onChange={(v) => set('top_n', v)}
                  />
                )}
                {has(type, 'running') && (
                  <Toggle label="Running total (cumulative)" checked={options.cumulative} onChange={(v) => set('cumulative', v)} />
                )}
                {has(type, 'running') && spec.agg === 'pandas' && (
                  <NumberInput
                    label="Rolling average window"
                    hint="Smooths Y by averaging the last N points."
                    placeholder="Off"
                    value={options.rolling_window}
                    min={2}
                    max={365}
                    onChange={(v) => set('rolling_window', v)}
                  />
                )}
              </Section>
            )}

            <Section title="Style" lib="plotly" defaultOpen={false}>
              <TextInput label="Title" value={options.title} placeholder="No title" onChange={(v) => set('title', v)} />
              {type !== 'pie' && (
                <div className="grid grid-cols-2 gap-2">
                  <TextInput label="X axis label" value={options.x_label} placeholder={options.x ?? ''} onChange={(v) => set('x_label', v)} />
                  <TextInput label="Y axis label" value={options.y_label} placeholder={options.y ?? ''} onChange={(v) => set('y_label', v)} />
                </div>
              )}
              {has(type, 'orientation') && (
                <Select
                  label="Orientation"
                  value={options.orientation}
                  options={[
                    { value: 'v', label: 'Vertical' },
                    { value: 'h', label: 'Horizontal' },
                  ]}
                  onChange={(v) => set('orientation', v)}
                />
              )}
              {has(type, 'barmode') && (options.color || type === 'histogram') && (
                <Select
                  label="Grouped bars"
                  value={options.barmode}
                  options={
                    type === 'histogram'
                      ? [
                          { value: 'overlay', label: 'Overlap' },
                          { value: 'stack', label: 'Stack' },
                          { value: 'group', label: 'Side by side' },
                        ]
                      : [
                          { value: 'group', label: 'Side by side' },
                          { value: 'stack', label: 'Stack' },
                          { value: 'relative', label: 'Stack (negatives below)' },
                        ]
                  }
                  onChange={(v) => set('barmode', v)}
                />
              )}
              {has(type, 'nbins') && (
                <NumberInput label="Number of bins" placeholder="Auto" value={options.nbins} min={1} max={500} onChange={(v) => set('nbins', v)} />
              )}
              {has(type, 'histnorm') && (
                <Select
                  label="Show bars as"
                  value={options.histnorm}
                  options={[
                    { value: 'none', label: 'Counts' },
                    { value: 'percent', label: 'Percent' },
                    { value: 'probability', label: 'Probability' },
                    { value: 'density', label: 'Density' },
                    { value: 'probability density', label: 'Probability density' },
                  ]}
                  onChange={(v) => set('histnorm', v)}
                />
              )}
              {has(type, 'marginal') && (
                <Select
                  label="Side plot"
                  hint={type === 'scatter' ? 'Shows the distribution of X and Y along the edges.' : undefined}
                  value={options.marginal}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'histogram', label: 'Histogram' },
                    { value: 'box', label: 'Box' },
                    { value: 'violin', label: 'Violin' },
                    { value: 'rug', label: 'Rug' },
                  ]}
                  onChange={(v) => set('marginal', v)}
                />
              )}
              {has(type, 'points') && (
                <Select
                  label="Show points"
                  value={options.points}
                  options={[
                    { value: 'outliers', label: 'Outliers' },
                    { value: 'suspectedoutliers', label: 'Suspected outliers' },
                    { value: 'all', label: 'All points' },
                    { value: 'none', label: 'None' },
                  ]}
                  onChange={(v) => set('points', v)}
                />
              )}
              {has(type, 'notched') && (
                <Toggle label="Notched (shows median confidence)" checked={options.notched} onChange={(v) => set('notched', v)} />
              )}
              {has(type, 'line') && (
                <>
                  <Select
                    label="Line shape"
                    value={options.line_shape}
                    options={[
                      { value: 'linear', label: 'Straight' },
                      { value: 'spline', label: 'Smooth' },
                      { value: 'hv', label: 'Steps (after)' },
                      { value: 'vh', label: 'Steps (before)' },
                    ]}
                    onChange={(v) => set('line_shape', v)}
                  />
                  <Toggle label="Show point markers" checked={options.markers} onChange={(v) => set('markers', v)} />
                </>
              )}
              {has(type, 'hole') && (
                <Slider
                  label="Donut hole"
                  value={options.hole}
                  min={0}
                  max={0.9}
                  step={0.05}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => set('hole', v)}
                />
              )}
              {has(type, 'text_auto') && (
                <Toggle
                  label={type === 'pie' ? 'Show labels on slices' : 'Show values on chart'}
                  checked={options.text_auto}
                  onChange={(v) => set('text_auto', v)}
                />
              )}
              {has(type, 'log') && (
                <div className="flex gap-4">
                  <Toggle label="Log X" checked={options.log_x} onChange={(v) => set('log_x', v)} />
                  <Toggle label="Log Y" checked={options.log_y} onChange={(v) => set('log_y', v)} />
                </div>
              )}
              {has(type, 'opacity') && (
                <Slider
                  label="Opacity"
                  value={options.opacity}
                  min={0.1}
                  max={1}
                  step={0.05}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => set('opacity', v)}
                />
              )}
              {has(type, 'palette') && (
                <Select
                  label="Colors"
                  value={options.palette}
                  options={[
                    { value: 'theme', label: 'App theme' },
                    ...(['Plotly', 'D3', 'G10', 'T10', 'Set2', 'Pastel', 'Bold', 'Vivid', 'Safe', 'Prism'] as const).map((p) => ({
                      value: p,
                      label: p === 'Safe' ? 'Safe (colorblind-friendly)' : p,
                    })),
                  ]}
                  onChange={(v) => set('palette', v)}
                />
              )}
              {has(type, 'continuous_scale') && (
                <Select
                  label={type === 'heatmap' ? 'Color scale' : 'Color scale (numeric color)'}
                  value={options.continuous_scale}
                  options={(['Blues', 'Greens', 'Reds', 'Viridis', 'Cividis', 'Plasma', 'Turbo', 'RdBu', 'Spectral'] as const).map(
                    (s) => ({ value: s, label: s }),
                  )}
                  onChange={(v) => set('continuous_scale', v)}
                />
              )}
              <Toggle label="Show legend" checked={options.show_legend} onChange={(v) => set('show_legend', v)} />
              <Slider
                label="Height"
                value={options.height}
                min={300}
                max={1200}
                step={50}
                format={(v) => `${v}px`}
                onChange={(v) => set('height', v)}
              />
            </Section>
          </aside>

          <div className="min-w-0 space-y-6">
            <section aria-label="Chart" className="p-4 bg-surface border border-border rounded-lg shadow-card print:p-0 print:border-0 print:shadow-none">
              {/* Replaces the page header in the printed PDF */}
              <div className="hidden print:block mb-4">
                <h1 className="text-2xl font-semibold">{options.title.trim() || 'Chart'}</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {plotted} · Exported {new Date().toLocaleDateString()}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 print:hidden">
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  {rendering && !missing ? 'Updating…' : plotted}
                </p>
                <div className="flex items-center gap-2">
                  {result && !missing && (
                    <a
                      href="#code-steps"
                      className="px-3 py-1 text-sm font-medium text-primary-strong border border-border rounded-md hover:bg-surface-muted"
                    >
                      See the code ↓
                    </a>
                  )}
                  {result && !missing && (
                    <details className="relative">
                      <summary className="px-3 py-1 text-sm font-medium list-none border border-border rounded-md cursor-pointer select-none hover:bg-surface-muted [&::-webkit-details-marker]:hidden">
                        {exporting ? 'Preparing…' : 'Export ▾'}
                      </summary>
                      <div className="absolute right-0 z-10 w-56 p-1 mt-1 bg-surface border border-border rounded-md shadow-popover">
                        {[
                          { label: 'PDF', hint: 'Chart and code, via Save as PDF', run: exportPdf },
                          { label: 'PNG image', hint: 'For slides and documents', run: () => download('png') },
                          { label: 'SVG image', hint: 'Sharp at any size', run: () => download('svg') },
                        ].map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            className="block w-full px-2.5 py-1.5 text-left rounded hover:bg-surface-muted"
                            onClick={(e) => {
                              e.currentTarget.closest('details')?.removeAttribute('open');
                              item.run();
                            }}
                          >
                            <span className="block text-sm font-medium">{item.label}</span>
                            <span className="block text-xs text-muted-foreground">{item.hint}</span>
                          </button>
                        ))}
                      </div>
                    </details>
                  )}
                  <button
                    type="button"
                    className="px-3 py-1 text-sm font-medium border border-border rounded-md hover:bg-surface-muted"
                    onClick={() => setOptions({ ...DEFAULT_OPTIONS, ...initialOptions(columns) })}
                  >
                    Reset
                  </button>
                </div>
              </div>

              {chartError && !missing && (
                <div className="print:hidden mb-3 p-3 text-sm text-danger bg-danger/10 border border-danger/30 rounded-md">{chartError}</div>
              )}
              {missing ? (
                <div className="flex items-center justify-center h-80 text-sm text-muted-foreground border border-dashed border-border rounded-md">
                  {missing}
                </div>
              ) : result ? (
                <>
                  <div
                    className={`transition-opacity ${rendering || chartError ? 'opacity-50' : ''} ${printImage ? 'print:hidden' : ''}`}
                  >
                    <Plot figure={result.figure} />
                  </div>
                  {printImage && (
                    // eslint-disable-next-line @next/next/no-img-element -- a generated data URL, not a static asset
                    <img
                      src={printImage}
                      alt={options.title.trim() || 'Chart'}
                      className="hidden w-full print:block"
                      onLoad={() => window.print()}
                    />
                  )}
                </>
              ) : (
                <div className="flex items-center justify-center h-80 text-sm text-muted-foreground">Drawing your chart…</div>
              )}
            </section>
            {result && !missing && (
              <div className={`transition-opacity ${rendering || chartError ? 'opacity-50' : ''}`}>
                <CodeSteps steps={result.steps} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
