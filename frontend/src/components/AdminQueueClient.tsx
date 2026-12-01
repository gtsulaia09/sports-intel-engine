"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { Badge, Button } from "./ui";

interface AliasRow {
  id: string;
  provider_name: string;
  sport_id: string;
  raw_name: string;
  suggested_canonical: string;
  similarity_score: number;
  status: string;
  reviewed_by: string | null;
}

export function AdminQueueClient({ aliases }: { aliases: AliasRow[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleDecision(id: string, decision: "approved" | "rejected") {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch("/api/v1/admin/aliases", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, decision }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to update alias");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error updating alias");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2 pr-3">Provider</th>
              <th className="py-2 pr-3">Sport</th>
              <th className="py-2 pr-3">Raw Name</th>
              <th className="py-2 pr-3">Suggested Canonical</th>
              <th className="py-2 pr-3">Similarity</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {aliases.map((a) => (
              <tr key={a.id}>
                <td className="py-2.5 pr-3 font-mono text-slate-300">{a.provider_name}</td>
                <td className="py-2.5 pr-3 uppercase text-slate-300">{a.sport_id}</td>
                <td className="py-2.5 pr-3 text-white font-medium">{a.raw_name}</td>
                <td className="py-2.5 pr-3 text-sky-300">{a.suggested_canonical}</td>
                <td className="py-2.5 pr-3">{(a.similarity_score * 100).toFixed(0)}%</td>
                <td className="py-2.5 pr-3">
                  <Badge
                    variant={
                      a.status === "approved"
                        ? "success"
                        : a.status === "rejected"
                          ? "danger"
                          : "warning"
                    }
                  >
                    {a.status}
                  </Badge>
                </td>
                <td className="py-2.5 text-right">
                  {a.status === "pending" ? (
                    <div className="inline-flex gap-1.5">
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busyId === a.id}
                        onClick={() => handleDecision(a.id, "approved")}
                      >
                        <Check className="h-3 w-3" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busyId === a.id}
                        onClick={() => handleDecision(a.id, "rejected")}
                      >
                        <X className="h-3 w-3" /> Reject
                      </Button>
                    </div>
                  ) : (
                    <span className="text-slate-500">Reviewed {a.reviewed_by ? `by ${a.reviewed_by}` : ""}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
