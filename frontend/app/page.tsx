import { InputForm } from "./components/Input-form/index";

export default function Home() {
  return (
    <div className="w-full flex-1">
      <div className="w-full h-64 flex flex-col items-center justify-center gap-2 px-4 text-center">
        <h1 className="text-4xl font-semibold">
          CSV Reports
        </h1>
        <p className="text-muted-foreground">
          Build interactive charts and see the Python behind them.
        </p>
      </div>
      <div className="w-full flex items-center justify-center p-4">
        <InputForm/>
      </div>
    </div>
  );
}
