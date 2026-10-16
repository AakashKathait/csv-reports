import { Suspense } from "react";
import { ChartBuilder } from "../../../components/chart-builder";

export default function ManualPage() {
  return (
    <main className="px-4 py-8 sm:px-8">
      <Suspense fallback="Loading...">
        <ChartBuilder />
      </Suspense>
    </main>
  );
}
