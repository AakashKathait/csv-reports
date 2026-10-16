'use client'
import { useEffect, useRef } from 'react';
import type { Layout } from 'plotly.js-dist-min';
import type { ChartResult } from '@/lib/api';
import { token, useColorScheme } from './theme';

/** Restyles plotly's layout with the app's theme tokens. */
function themed(layout: Partial<Layout>): Partial<Layout> {
  const foreground = token('--foreground');
  const muted = token('--muted-foreground');
  const border = token('--border');
  const surface = token('--surface');

  const result: Record<string, unknown> = {
    ...layout,
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { ...layout.font, family: getComputedStyle(document.body).fontFamily, color: foreground },
    title: { ...(layout.title as object), font: { size: 16, color: foreground } },
    legend: { ...layout.legend, font: { color: muted } },
    hoverlabel: { bgcolor: surface, bordercolor: border, font: { color: foreground } },
  };
  // Facets and marginal plots add xaxis2, yaxis3, …; theme every one
  for (const key of Object.keys(layout)) {
    if (/^[xy]axis\d*$/.test(key)) {
      result[key] = {
        ...(layout[key as keyof Layout] as object),
        gridcolor: border,
        linecolor: border,
        zerolinecolor: border,
        tickfont: { color: muted },
      };
    }
  }
  return result as Partial<Layout>;
}

export function Plot({ figure }: { figure: ChartResult['figure'] }) {
  const ref = useRef<HTMLDivElement>(null);
  const scheme = useColorScheme();

  useEffect(() => {
    const el = ref.current;
    let cancelled = false;
    // plotly touches window on import, so load it only in the browser
    import('plotly.js-dist-min').then(({ default: Plotly }) => {
      if (cancelled || !el) return;
      Plotly.react(el, figure.data, themed(figure.layout), {
        responsive: true,
        displaylogo: false,
        toImageButtonOptions: { filename: 'chart', scale: 2 },
      });
    });
    return () => {
      cancelled = true;
    };
  }, [figure, scheme]);

  useEffect(() => {
    const el = ref.current;
    return () => {
      if (el) import('plotly.js-dist-min').then(({ default: Plotly }) => Plotly.purge(el));
    };
  }, []);

  return <div ref={ref} className="w-full" />;
}
