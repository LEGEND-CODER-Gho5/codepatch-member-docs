"use client";

import { CircleExclamationPoint, LoaderCircle } from "lucide-react";
import { useActionState } from "react";
import type { LoginState } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/inputs";

export function PortalLoginForm({
  action,
  members,
}: {
  action: (state: LoginState, formData: FormData) => Promise<LoginState>;
  members: { id: string; name: string; department: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, { error: null });
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="portal" value="1" />
      <Field label="Your name" htmlFor="memberId">
        <Select id="memberId" name="memberId" required defaultValue="">
          <option value="" disabled>
            Select your name
          </option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name} — {member.department}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Personal password" htmlFor="password">
        <PasswordInput id="password" name="password" autoComplete="current-password" invalid={Boolean(state.error)} />
      </Field>
      {state.error && (
        <p role="alert" className="flex items-start gap-1.5 text-[13px] text-red-700">
          <CircleExclamationPoint className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </p>
      )}
      <Button type="submit" variant="primary" className="h-10 w-full" disabled={pending}>
        {pending && <LoaderCircle className="animate-spin" />}
        Open the member portal
      </Button>
    </form>
  );
}
