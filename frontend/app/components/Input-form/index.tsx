'use client'
import React from 'react'
import { useState } from 'react'
import { getDataframe } from '@/lib/api';
import { useRouter } from 'next/navigation';
export const InputForm = () => {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();          // top level of the component

  const [busy, setBusy] = useState(false);
  const openDataset = async (upload: File, form?: HTMLFormElement) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const data = await getDataframe(upload);
      form?.reset();
      if (form) setFile(null);
      router.push(`/datasets/${data.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  function trySample() {
    const rows = ['month,region,product,units,revenue'];
    for (let month = 1; month <= 12; month++) {
      for (const region of ['North', 'South']) {
        for (const product of ['Coffee', 'Tea']) {
          const units = month * 8 + (region === 'North' ? 14 : 21) + (product === 'Tea' ? 24 : 0);
          rows.push(`2026-${String(month).padStart(2, '0')}-01,${region},${product},${units},${units * (product === 'Tea' ? 4 : 6)}`);
        }
      }
    }
    void openDataset(new File([rows.join('\n')], 'sample-sales.csv', { type: 'text/csv' }));
  }

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (file) void openDataset(file, e.currentTarget);
  };
   return (
    <form onSubmit={handleSubmit} className='w-full max-w-md p-6 bg-surface border border-border rounded-lg shadow-card'>
      <button type="button" disabled={busy} onClick={trySample}
        className="w-full rounded-md bg-primary p-3 text-sm font-semibold text-primary-foreground disabled:opacity-60">
        Try sample sales data
      </button>
      <p className="mt-2 mb-6 text-sm text-muted-foreground" role="status">
        {busy ? 'Opening dataset… The server may take a minute to wake up.' : 'Explore 48 sample rows. Chart total revenue by month or compare regions.'}
      </p>
      <h2 className='text-lg font-semibold'>Upload CSV</h2>
      <p className='mt-1 text-sm text-muted-foreground'>Use non-sensitive data only. Anyone with a dataset link can see the uploaded data.</p>
      <input
        type="file"
        accept=".csv"
        className='mt-4 w-full p-2 text-sm bg-surface border border-input rounded-md file:mr-3 file:px-3 file:py-1.5 file:border-0 file:rounded-sm file:bg-primary file:text-primary-foreground file:font-medium hover:file:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
        onChange={(e) => {
          setError(null);
          if (e.target.files && e.target.files.length > 0) {
            setFile(e.target.files[0]);
          } else setFile(null);
        }}
      />
      <button
        type="submit"
        disabled={!file || busy}
        className='mt-4 w-full p-2 text-sm font-medium text-primary-foreground bg-primary rounded-md enabled:hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
      >
        Upload
      </button>
      {error && (
        <div className='mt-4 p-3 text-sm text-danger bg-danger/10 border border-danger/30 rounded-md'>
          {error}
        </div>
      )}
    </form>
  )
}
