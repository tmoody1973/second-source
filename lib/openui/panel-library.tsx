"use client";
// The layout group (Stack, Panel, TextBlock), CallSheet and the PersonSwitch spec. Panel's children are the components
// a person's library allows, so each person's Panel is built from that list.
import { defineComponent, reactive, useStateField, type ComponentRenderProps } from "@openuidev/react-lang";
import { useHeld } from "@/lib/workspace/held";
import { z } from "zod/v4";
import { PersonSwitch } from "@/components/controls/PersonSwitch";
import { CallSheet } from "@/components/outputs/CallSheet";
import { LargeFrame } from "@/components/evidence/size";
import { Panel, Section, Stack, TextBlock } from "@/components/workspace/Panel";
import type { PanelChild } from "@/lib/panel/tabs";
import * as d from "./definitions";
import { evidence } from "./library";
import { PERSONS } from "./persons-core";

/** The statement an element came from (lang-core tags each element with it); undefined for a literal. */
const sourceOf = (c: unknown): string | undefined => {
  const id = (c as { statementId?: unknown } | null)?.statementId;
  return typeof id === "string" ? id : undefined;
};

/** Anything defineComponent made: only its ref is used here. */
export type Part = { readonly ref: object };

export const TextBlockSpec = defineComponent({
  name: d.textBlock.name,
  description: d.textBlock.description,
  props: d.textBlock.props as unknown as z.ZodObject,
  component: ({ props }: ComponentRenderProps<Record<string, unknown>>) => <TextBlock text={String(props.text ?? "")} />,
});

export function panelSpec(children: readonly Part[], size: "normal" | "large" = "normal") {
  return defineComponent({
    name: "Panel",
    description: d.PANEL_DESCRIPTION,
    props: d.panelProps(children),
    component: function PanelView({ props, renderNode }: ComponentRenderProps<{ title: string; children: unknown[]; tag?: string }>) {
      // Each child keeps its element node, so the Panel can put it in its tab (Task 23).
      // Keyed and marked by statement name: "Show the code" lights a piece from its line, and a piece keeps its mount (and
      // plays its entrance once) when a statement before it arrives later.
      const held = useHeld(); // pieces written before one listed above them: shown once it arrives, so nothing jumps
      const items = (props.children ?? []).filter((c) => !held.has(sourceOf(c) ?? "")).map((c, i) => ({ node: c as PanelChild, view: <div key={sourceOf(c) ?? i} data-openui-source={sourceOf(c)} className="panel-piece">{renderNode(c)}</div> }));
      const panel = <Panel title={props.title} tag={props.tag ?? undefined} items={items} />;
      return size === "large" ? <LargeFrame>{panel}</LargeFrame> : panel;
    },
  });
}

/** A titled part of the panel holding the person's other components (never another Section). */
export function sectionSpec(children: readonly Part[]) {
  return defineComponent({
    name: "Section",
    description: d.SECTION_DESCRIPTION,
    props: d.sectionProps(children),
    component: function SectionView({ props, renderNode }: ComponentRenderProps<{ title: string; subtitle?: string; children: unknown[]; columns?: number }>) {
      const held = useHeld();
      return (
        <Section title={props.title} subtitle={props.subtitle ?? undefined} columns={props.columns === 2 ? 2 : 1}>
          {(props.children ?? []).filter((c) => !held.has(sourceOf(c) ?? "")).map((c, i) => <div key={sourceOf(c) ?? i} data-openui-source={sourceOf(c)} className="panel-piece min-w-0">{renderNode(c)}</div>)}
        </Section>
      );
    },
  });
}

export function stackSpec(parts: readonly Part[]) {
  return defineComponent({
    name: "Stack",
    description: d.STACK_DESCRIPTION,
    props: d.stackProps(parts),
    component: ({ props, renderNode }: ComponentRenderProps<{ children: unknown[] }>) => (
      <Stack>{(props.children ?? []).map((c, i) => <div key={i} className="min-w-0 first:flex-[2] last:flex-1">{renderNode(c)}</div>)}</Stack>
    ),
  });
}

export const CallSheetSpec = evidence(d.callSheet, CallSheet);

function PersonSwitchRenderer({ props: raw }: ComponentRenderProps<Record<string, unknown>>) {
  const field = useStateField<string | undefined>("person", raw.person as string | undefined);
  const value = PERSONS.find((p) => p === field.value);
  return <PersonSwitch selected={value} onSelect={field.setValue} />;
}

export const PersonSwitchSpec = defineComponent({
  name: "PersonSwitch",
  description: "Chooses who the screen is built for: everyone, reporter or broadcast. Sets $person.",
  props: z.object({ person: reactive(z.enum(PERSONS).optional()) }) as unknown as z.ZodObject,
  component: PersonSwitchRenderer,
});
