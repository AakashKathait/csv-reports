import type { Data, Layout } from 'plotly.js-dist-min';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

const sha256 = async (file: File): Promise<string | null> => {
    // crypto.subtle only exists on https or localhost; without it the
    // backend still dedupes, the file just gets sent first
    if (!globalThis.crypto?.subtle) return null;
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const getDataframe = async (file: File) => {
    const hash = await sha256(file);
    if (hash) {
        const cached = await fetch(`${API_URL}/datasets/lookup?sha256=${hash}`);
        if (cached.ok) {
            return cached.json();
        }
    }

    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch(`${API_URL}/datasets`, {
    method: 'POST',
    body: formData,
    });
    if (!response.ok) {
        throw new Error(await errorMessage(response));
    }
    return response.json();
}

export async function getPreview(id: string, limit = 20) {
  const res = await fetch(`${API_URL}/datasets/${id}/preview?limit=${limit}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    console.log("Error fetching preview for dataset ID:", id, "Response:", res, "Body:", body);
    throw new Error(body.detail ?? `Request failed: ${res.status}`);
  }
  return res.json();
}

export type ColumnKind = 'number' | 'datetime' | 'category' | 'boolean' | 'text';

export type ColumnInfo = {
  name: string;
  kind: ColumnKind;
  unique: number;
  nulls: number;
  min?: number | string;
  max?: number | string;
  // Present when the column has few distinct values
  values?: (string | number | boolean)[];
};

export type Lib = 'pandas' | 'plotly';

// One step of the code that produced a chart, in the order it ran
export type CodeStep = {
  lib: Lib;
  setting: string; // the builder control it comes from
  summary: string;
  code: string;
  docs: string;
};

export type ChartResult = {
  figure: { data: Data[]; layout: Partial<Layout> };
  info: { rows: number; total_rows: number; sampled: boolean };
  steps: CodeStep[];
};

// FastAPI sends `detail` as a string for our own errors and as a list
// of validation problems for 422s
const errorMessage = async (res: Response) => {
  const body = await res.json().catch(() => ({}));
  if (Array.isArray(body.detail)) {
    return body.detail.map((d: { msg: string }) => d.msg).join('; ');
  }
  return body.detail ?? `Request failed: ${res.status}`;
}

export async function getColumns(id: string): Promise<{ rows: number; columns: ColumnInfo[]; expires_at: string }> {
  const res = await fetch(`${API_URL}/datasets/${id}/columns`);
  if (!res.ok) {
    throw new Error(await errorMessage(res));
  }
  return res.json();
}

export async function createChart(id: string, options: object, signal?: AbortSignal): Promise<ChartResult> {
  const res = await fetch(`${API_URL}/datasets/${id}/charts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
    signal,
  });
  if (!res.ok) {
    throw new Error(await errorMessage(res));
  }
  return res.json();
}
