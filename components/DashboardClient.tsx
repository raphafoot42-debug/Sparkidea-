"use client";

import { useState } from "react";
import { MindMap } from "@/components/MindMap";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import type { TierLevel } from "@/lib/plan-rights";

type Props = {
  ideaId: string;
  initialSchema: SchemaResult;
  hasRevenue?: boolean;
  tier?: TierLevel;
  canPdf?: boolean;
  language?: string | null;
  actionsByStep?: Record<string, { title: string; done: boolean }[]>;
  trial?: boolean;
};

// La Carte du projet, branchée à l'IA, isolée sur ce projet précis (ideaId).
export function DashboardClient({ ideaId, initialSchema, ...rest }: Props) {
  const [schema, setSchema] = useState(initialSchema);
  return <MindMap schema={schema} onSchemaChange={setSchema} ideaId={ideaId} {...rest} />;
}
