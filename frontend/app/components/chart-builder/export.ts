'use client'
import type { ChartResult } from '@/lib/api';

type Figure = ChartResult['figure'];

// Exports use the figure as the backend built it (plotly's white theme),
// not the on-screen restyle, so they look right on paper and in documents
const WIDTH = 1000;

const size = (figure: Figure) => ({ width: WIDTH, height: figure.layout.height ?? 500 });

const asFigure = (figure: Figure) => ({ data: figure.data, layout: { ...figure.layout, ...size(figure) } });

/** A file name from the chart title, e.g. "Weekly units" → "weekly-units". */
export const fileName = (title: string) =>
  title.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'chart';

/** Renders the chart as an SVG data URL, for the printable PDF page. */
export async function chartSvg(figure: Figure): Promise<string> {
  const { default: Plotly } = await import('plotly.js-dist-min');
  return Plotly.toImage(asFigure(figure), { format: 'svg', ...size(figure) });
}

export async function downloadChart(figure: Figure, format: 'png' | 'svg', name: string) {
  const { default: Plotly } = await import('plotly.js-dist-min');
  // scale 2 keeps PNGs sharp on high-DPI screens and in slides
  await Plotly.downloadImage(asFigure(figure), { format, filename: name, scale: format === 'png' ? 2 : 1, ...size(figure) });
}
