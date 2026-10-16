'use client'
import { useEffect, useState } from "react";
import { getPreview } from "@/lib/api";
import { formatExpiry } from "@/lib/format";
import Link from "next/link";
import { useParams } from "next/navigation";

type PreviewData = {
  columns: string[];
  rows: Record<string, unknown>[];
  expires_at: string;
};

const Preview = () => {
  const { id } = useParams<{ id: string }>();
  const [meta, setMeta] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    async function load() {
      try {
        const [metaData] = await Promise.all([
          getPreview(id),
        ]);
        console.log("Preview data fetched for dataset ID:", id, "Data:", metaData);
        setMeta(metaData);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  // Right-align a column only when every non-empty cell is a number,
  // so the header, values and empty cells line up together
  const numericCols = new Set(
    meta?.columns.filter(
      (col) =>
        meta.rows.some((row) => row[col] !== null) &&
        meta.rows.every((row) => row[col] === null || typeof row[col] === "number")
    )
  );

  return (
    <div className="mx-auto w-full max-w-6xl">
      <Link href="/" className="text-sm font-medium text-primary-strong hover:underline">
        ← Upload a different file
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">Your dataset</h1>
      <p className="mt-1 text-muted-foreground">
        Check the data looks right, then turn it into a chart.
        {meta && ` This upload is temporary and gets deleted automatically on ${formatExpiry(meta.expires_at)}.`}
      </p>

      {!error && (
        <Link
          href={`/datasets/${id}/manual`}
          className="group mt-6 block p-5 bg-primary border border-primary rounded-lg shadow-card transition-colors hover:bg-primary-hover"
        >
          <h2 className="text-lg font-semibold text-primary-foreground">Build a visual chart</h2>
          <p className="mt-1 text-sm text-primary-foreground/80">
            Choose a chart type, pick your columns and filters, and style it the way you want.
          </p>
          <span className="mt-3 inline-block text-sm font-medium text-primary-foreground group-hover:underline">
            Open chart builder →
          </span>
        </Link>
      )}

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Preview</h2>
        {meta && (
          <p className="mt-1 text-sm text-muted-foreground">
            First {meta.rows.length} rows · {meta.columns.length} columns
          </p>
        )}

        {loading && (
          <div className="mt-4 p-6 text-sm text-muted-foreground bg-surface border border-border rounded-lg shadow-card">
            Loading preview…
          </div>
        )}
        {error && (
          <div className="mt-4 p-4 text-sm text-danger bg-danger/10 border border-danger/30 rounded-lg">
            {error}{" "}
            <Link href="/" className="font-medium underline">
              Upload a file
            </Link>
          </div>
        )}
        {meta && (
          <div className="mt-4 max-h-[36rem] overflow-auto bg-surface border border-border rounded-lg shadow-card">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-surface-muted">
                <tr>
                  <th className="w-px px-3 py-2 text-right text-xs font-medium text-muted-foreground">#</th>
                  {meta.columns.map((col) => (
                    <th
                      key={col}
                      className={`px-3 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap ${
                        numericCols.has(col) ? "text-right" : "text-left"
                      }`}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {meta.rows.map((row, index) => (
                  <tr key={index} className="border-t border-border hover:bg-surface-muted/60">
                    <td className="px-3 py-2 text-right font-mono text-xs text-muted-foreground">
                      {index + 1}
                    </td>
                    {meta.columns.map((col) => {
                      const value = row[col];
                      return (
                        <td
                          key={col}
                          className={`px-3 py-2 whitespace-nowrap ${
                            numericCols.has(col) ? "text-right tabular-nums" : ""
                          }`}
                        >
                          {value === null ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            String(value)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default Preview