import { notFound } from "next/navigation";
import DataCollection from "@/components/DataCollection";

export const dynamic = "force-dynamic";

export default function ModelDataPage() {
  if (process.env.AI_GYM_DATA_COLLECTION !== "1") notFound();
  return <DataCollection />;
}
