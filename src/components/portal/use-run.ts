"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/types";

/** Runs a server action, shows its error (or a success message), and refreshes the page data. */
export function useRun() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function run<T>(fn: () => Promise<ActionResult<T>>, options: { success?: string; onOk?: (data: T) => void; refresh?: boolean } = {}): Promise<boolean> {
    setPending(true);
    try {
      const result = await fn();
      if (!result.ok) {
        toast(result.error, { kind: "error" });
        if (result.code === "conflict" || result.code === "not_found") router.refresh();
        return false;
      }
      if (options.success) toast(options.success);
      options.onOk?.(result.data);
      if (options.refresh !== false) router.refresh();
      return true;
    } catch {
      toast("Something went wrong. Please try again.", { kind: "error" });
      return false;
    } finally {
      setPending(false);
    }
  }
  return { run, pending };
}
