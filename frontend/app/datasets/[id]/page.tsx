import Preview from "../../components/preview-csv";
import { Suspense } from "react";
export default function preview() {
  return (
  <main className="p-8">
    <Suspense fallback="Loading...">
      <Preview />
    </Suspense>
  </main>
  );
}
