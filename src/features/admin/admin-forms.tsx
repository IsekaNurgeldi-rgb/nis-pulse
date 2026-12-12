"use client";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { grantRole, listSchoolClasses, revokeRole, type ActionResult } from "./actions";

type SchoolOption = { id: string; name: string };
type Role = "platform_admin" | "school_admin" | "class_editor";

export function GrantRoleForm({ schools }: { schools: SchoolOption[] }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("school_admin");
  const [schoolId, setSchoolId] = useState("");
  const [classId, setClassId] = useState("");
  const [classOptions, setClassOptions] = useState<{ id: string; grade: number; letter: string }[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (role !== "class_editor" || !schoolId) return;
    let cancelled = false;
    listSchoolClasses(schoolId).then((rows) => !cancelled && setClassOptions(rows));
    return () => {
      cancelled = true;
    };
  }, [role, schoolId]);

  const ready = email.includes("@") && (role === "platform_admin" || (role === "school_admin" ? schoolId : classId));

  function submit() {
    setMessage(null);
    start(async () => {
      const input =
        role === "platform_admin"
          ? { role, email }
          : role === "school_admin"
            ? { role, email, schoolId }
            : { role, email, classId };
      const res: ActionResult = await grantRole(input).catch(() => ({ ok: false as const, error: "network" }));
      if (res.ok) {
        setMessage({ ok: true, text: t("granted") });
        setEmail("");
        router.refresh();
      } else {
        setMessage({ ok: false, text: translateDynamic(t, `errors.${res.error}`, "errors.generic") });
      }
    });
  }

  return (
    <form
      className="grid gap-4 md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Field label={t("email")}>
        {(p) => <Input {...p} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />}
      </Field>
      <Field label={t("role")}>
        {(p) => (
          <Select
            {...p}
            value={role}
            onChange={(e) => {
              setRole(e.target.value as Role);
              setClassId("");
            }}
          >
            {(["school_admin", "class_editor", "platform_admin"] as const).map((r) => (
              <option key={r} value={r}>
                {t(`roles.${r}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {role !== "platform_admin" && (
        <Field label={t("school")}>
          {(p) => (
            <Select
              {...p}
              value={schoolId}
              onChange={(e) => {
                setSchoolId(e.target.value);
                setClassId("");
                setClassOptions([]);
              }}
            >
              <option value="" disabled>
                {t("schoolPlaceholder")}
              </option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {role === "class_editor" && schoolId && (
        <Field label={t("class")} hint={classOptions.length === 0 ? t("noClasses") : undefined}>
          {(p) => (
            <Select {...p} value={classId} onChange={(e) => setClassId(e.target.value)} disabled={classOptions.length === 0}>
              <option value="" disabled>
                {t("classPlaceholder")}
              </option>
              {classOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.grade}
                  {c.letter}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <div className="flex flex-col gap-3 md:col-span-2 sm:flex-row sm:items-center">
        <Button type="submit" loading={pending} disabled={!ready}>
          {t("grant")}
        </Button>
        {message &&
          (message.ok ? (
            <p role="status" className="text-sm font-semibold text-accent-ink">
              {message.text}
            </p>
          ) : (
            <Alert>{message.text}</Alert>
          ))}
      </div>
    </form>
  );
}

export function RevokeRoleButton({ id, label }: { id: string; label: string }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft py-0.5 pr-1 pl-2.5 text-xs font-semibold text-accent-ink">
      {label}
      <button
        type="button"
        disabled={pending}
        aria-label={t("revokeLabel", { role: label })}
        title={error ?? t("revoke")}
        onClick={() =>
          start(async () => {
            const res = await revokeRole(id).catch(() => ({ ok: false as const, error: "network" }));
            if (res.ok) router.refresh();
            else setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          })
        }
        className="rounded-full p-0.5 hover:bg-accent/20 disabled:opacity-50"
      >
        <X className="size-3.5" />
      </button>
      {error && <span className="sr-only" role="alert">{error}</span>}
    </span>
  );
}
