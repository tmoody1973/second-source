"use client";
// Wraps an evidence entry so it draws in the large variant (broadcast). Same props, same schema; only the frame differs.
import { defineComponent, type DefinedComponent } from "@openuidev/react-lang";
import { LargeFrame } from "./size";

export function large(entry: DefinedComponent): DefinedComponent {
  const Inner = entry.component;
  return defineComponent({
    name: entry.name,
    description: entry.description,
    props: entry.props,
    component: (p) => (
      <LargeFrame>
        <Inner {...p} />
      </LargeFrame>
    ),
  });
}
