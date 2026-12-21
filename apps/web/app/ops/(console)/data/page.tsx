import type { Metadata } from "next";
import type { DataSummary } from "@vawe/shared";
import { DataControls } from "@/components/ops/data-controls";
import { Alert, PageHeader } from "@/components/ui";
import { apiGet, requireOpsMe } from "@/lib/server-api";

export const metadata: Metadata = { title: "Data · Ops" };

export default async function DataPage() {
  await requireOpsMe();
  const summary = await apiGet<DataSummary>("/ops/data");
  return (
    <>
      <PageHeader title="Data" description="Sample data for trying the dashboard, and a fresh start when you need one." />
      {summary.ok ? <DataControls summary={summary.data} /> : <Alert>{summary.error.error}</Alert>}
    </>
  );
}
