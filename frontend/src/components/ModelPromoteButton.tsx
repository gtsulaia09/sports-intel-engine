"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Award } from "lucide-react";
import { Badge, Button } from "./ui";

export function ModelPromoteButton({
  modelId,
  isChampion,
}: {
  modelId: string;
  isChampion: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  if (isChampion) {
    return (
      <Badge variant="success">
        <Award className="h-3 w-3" /> Champion
      </Badge>
    );
  }

  async function promote() {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/models/promote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ modelId }),
      });
      if (res.ok) router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button size="sm" variant="outline" onClick={promote} disabled={loading}>
      {loading ? "Promoting..." : "Promote"}
    </Button>
  );
}
