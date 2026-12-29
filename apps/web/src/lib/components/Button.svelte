<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";

  interface Props extends HTMLButtonAttributes {
    type?: "button" | "submit";
    /** A primary button is the one that the page asks for. */
    variant?: "primary" | "secondary";
    children: Snippet;
  }

  const { type = "button", variant = "primary", children, ...attributes }: Props = $props();
</script>

<button {type} class={variant} {...attributes}>{@render children()}</button>

<style>
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    min-block-size: var(--control-height);
    padding-inline: 1.125rem;
    border: 1px solid transparent;
    border-radius: var(--radius);
    font: inherit;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 150ms,
      border-color 150ms,
      transform 100ms;

    &:active:not(:disabled) {
      transform: scale(0.98);
    }

    &:disabled {
      opacity: 0.6;
      cursor: default;
    }
  }

  .primary {
    background: var(--colour-action);
    color: var(--colour-on-action);

    @media (hover: hover) {
      &:hover:not(:disabled) {
        background: var(--colour-action-hover);
      }
    }
  }

  .secondary {
    border-color: var(--colour-line);
    background: var(--colour-page);
    color: var(--colour-text);

    @media (hover: hover) {
      &:hover:not(:disabled) {
        border-color: var(--colour-border);
        background: var(--colour-surface);
      }
    }
  }
</style>
