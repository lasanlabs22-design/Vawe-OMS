import { ErrorView } from "@/components/error-view";

export default function NotFound() {
  return (
    <div className="px-4">
      <ErrorView kind="missing" href="/" linkLabel="Go to the start page" />
    </div>
  );
}
