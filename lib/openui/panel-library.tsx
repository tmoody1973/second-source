"use client";
// The layout group (Stack, Panel, TextBlock), CallSheet and the PersonSwitch spec. Panel's children are the components
// a person's library allows, so each person's Panel is built from that list.
import { defineComponent, reactive, useStateField, type ComponentRenderProps } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { PersonSwitch } from "@/components/controls/PersonSwitch";
import { CallSheet } from "@/components/outputs/CallSheet";
import { LargeFrame } from "@/components/evidence/size";
import { Panel, Stack, TextBlock } from "@/components/workspace/Panel";
import { callSheetProps } from "./call-sheet-schema";
import { evidence } from "./library";
import { PERSONS } from "./persons-core";

/** Anything defineComponent made: only its ref is used here. */
export type Part = { readonly ref: object };
const oneOf = (items: readonly Part[]) => z.union(items.map((c) => c.ref) as unknown as [z.ZodType, z.ZodType]);

export const TextBlockSpec = defineComponent({
  name: "TextBlock",
  description: "A short plain sentence of records-and-dates text.",
  props: z.object({ text: z.string() }),
  component: ({ props }: ComponentRenderProps<{ text: string }>) => <TextBlock text={props.text} />,
});

export function panelSpec(children: readonly Part[], size: "normal" | "large" = "normal") {
  return defineComponent({
    name: "Panel",
    description: "The side panel for the selected node: a title, then the components that show its records. tag is the node kind in words.",
    props: z.object({ title: z.string(), children: z.array(oneOf(children)), tag: z.string().optional() }),
    component: ({ props, renderNode }: ComponentRenderProps<{ title: string; children: unknown[]; tag?: string }>) => {
      const panel = <Panel title={props.title} tag={props.tag ?? undefined}>{(props.children ?? []).map((c, i) => <div key={i}>{renderNode(c)}</div>)}</Panel>;
      return size === "large" ? <LargeFrame>{panel}</LargeFrame> : panel;
    },
  });
}

export function stackSpec(parts: readonly Part[]) {
  return defineComponent({
    name: "Stack",
    description: "Root: the map, then the side panel.",
    props: z.object({ children: z.array(oneOf(parts)) }),
    component: ({ props, renderNode }: ComponentRenderProps<{ children: unknown[] }>) => (
      <Stack>{(props.children ?? []).map((c, i) => <div key={i} className="min-w-0 first:flex-[2] last:flex-1">{renderNode(c)}</div>)}</Stack>
    ),
  });
}

export const CallSheetSpec = evidence("CallSheet", "For reporters: who to ask for comment, and what the records show about each. A contact with no record is left out. A phone number needs its record.", callSheetProps, CallSheet);

function PersonSwitchRenderer({ props: raw }: ComponentRenderProps<Record<string, unknown>>) {
  const field = useStateField<string | undefined>("person", raw.person as string | undefined);
  const value = PERSONS.find((p) => p === field.value);
  return <PersonSwitch selected={value} onSelect={field.setValue} />;
}

export const PersonSwitchSpec = defineComponent({
  name: "PersonSwitch",
  description: "Chooses reporter, student, advocacy, company or broadcast. Sets $person.",
  props: z.object({ person: reactive(z.enum(PERSONS).optional()) }) as unknown as z.ZodObject,
  component: PersonSwitchRenderer,
});
