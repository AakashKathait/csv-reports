'use client'
import React from 'react'
import { useState } from 'react'
import { getDataframe } from '@/lib/api';
import { useRouter } from 'next/navigation';
export const InputForm = () => {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();          // top level of the component

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    // currentTarget is gone after the await, so grab the form now
    const form = e.currentTarget;
    if (file) {
      try {
        const data = await getDataframe(file);
        // The page stays mounted after navigating (cacheComponents),
        // so clear it or going back shows the old file still selected
        form.reset();
        setFile(null);
        router.push(`/datasets/${data.id}`);
      }
      catch (err) {
        setError((err as Error).message);
      }
    }
  }
   return (
    <form onSubmit={handleSubmit} className='w-full max-w-md p-6 bg-surface border border-border rounded-lg shadow-card'>
      <h2 className='text-lg font-semibold'>Upload CSV</h2>
      <p className='mt-1 text-sm text-muted-foreground'>Choose a .csv file from your computer.</p>
      <input
        type="file"
        accept=".csv"
        className='mt-4 w-full p-2 text-sm bg-surface border border-input rounded-md file:mr-3 file:px-3 file:py-1.5 file:border-0 file:rounded-sm file:bg-primary file:text-primary-foreground file:font-medium hover:file:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            setFile(e.target.files[0]);
          }
        }}
      />
      <button
        type="submit"
        disabled={!file}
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
