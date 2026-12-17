"use client";
import type { MemberProfileProps } from "@/lib/openui/member-schema";
import { useHasTool } from "@/components/testing/tool-context";

export function MemberSaid({ m }: { m: MemberProfileProps }) {
  const can = useHasTool("member_said");
  if (!can) return null;
  return <p>{m.name}</p>;
}
