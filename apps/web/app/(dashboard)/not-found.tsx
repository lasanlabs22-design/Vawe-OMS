import { ErrorView } from "@/components/error-view";

export default function NotFound() {
  return <ErrorView kind="missing" href="/dashboard" linkLabel="Go to Overview" />;
}
