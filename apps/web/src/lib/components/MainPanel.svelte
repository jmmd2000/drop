<script lang="ts">
  import type { Snippet } from "svelte";
  import PanelMark from "./PanelMark.svelte";

  interface Props {
    title: string;
    /** The title is still read aloud. */
    isTitleHidden?: boolean;
    detail?: string;
    headingLevel?: 1 | 2;
    /** Something ended or is in the way, so the panel loses its colour. */
    isStopped?: boolean;
    /** Where the mark goes when there is little width. None leaves it out at every width. */
    markPlace?: "bottom" | "aboveButtons" | "aboveForm" | "top" | "wideOnly" | "none";
    /** How much of the mark is filled, from 0 to 1. */
    markFilled?: number;
    isTicked?: boolean;
    /** Splits the mark into a slice for each file, with whether it has arrived. */
    markSlices?: boolean[];
    children?: Snippet;
  }

  const { title, isTitleHidden = false, detail, headingLevel = 1, isStopped = false, markPlace = "bottom", markFilled = 0, isTicked = false, markSlices, children }: Props = $props();
</script>

<div class={["panel", "on-panel", { isStopped, isTicked, isSliced: markSlices, hasDetailBelow: markSlices && markPlace !== "aboveForm" }]}>
  {#if markPlace !== "none"}
    <div class={["mark", markPlace, { isSliced: markSlices }]}><PanelMark filled={markFilled} {isTicked} slices={markSlices} /></div>
  {/if}
  <svelte:element this={`h${headingLevel}`} class={{ "visually-hidden": isTitleHidden }}>{title}</svelte:element>
  {#if detail}
    <p class="detail">{detail}</p>
  {/if}
  {@render children?.()}
</div>

<style>
  .panel {
    --mark-empty: var(--colour-panel-mark);
    --mark-filled: var(--colour-panel-mark-filled);
    --mark-slice-arrived: var(--colour-panel-mark-filled);
    --mark-slice-missing: oklch(0.42 0.03 262);
    --form-height: 7rem;

    position: relative;
    container-type: inline-size;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 12rem;
    padding: var(--space-panel);
    border-radius: var(--radius-panel);
    background: var(--colour-panel);
    transition: background-color 300ms;

    @media (width >= 56rem) {
      min-block-size: 22rem;
    }

    & > :global(*) {
      position: relative;
    }

    &.isStopped {
      --mark-empty: var(--colour-panel-stopped-mark);
      --mark-filled: var(--colour-panel-stopped-mark-filled);
      --colour-on-action: oklch(0.25 0.02 262);

      background: var(--colour-panel-stopped);
    }
  }

  h1,
  h2 {
    /* Keeps clear of the mark. */
    max-inline-size: 6.2em;
  }

  .detail {
    max-inline-size: 17em;
    margin-block-start: 0.625rem;

    .visually-hidden + & {
      margin-block-start: 0;
    }

    color: var(--colour-text-quiet);
    text-wrap: balance;
  }

  .panel > .mark {
    position: absolute;
    inset-block-end: var(--space-panel);
    inset-inline-end: var(--space-panel);
    block-size: min(25rem, 54cqi, 100% - 2 * var(--space-panel));
    aspect-ratio: 16 / 18;
  }

  /* Beside the tick, and under the slices. */
  @media (width < 56rem) {
    .isTicked > .detail {
      max-inline-size: 9em;
    }

    .hasDetailBelow > :is(h1, h2) {
      min-block-size: 8.25rem;
      max-inline-size: 4.2em;
    }
  }

  /* Leaves room for the slices that stand out. */
  .panel > .mark.isSliced {
    translate: -25% 0;
  }

  /* Leaves room for the buttons beside it. */
  @container (width < 20rem) {
    .panel > .mark {
      block-size: 44cqi;
    }
  }

  @container (width < 44rem) {
    .panel > .aboveButtons {
      --buttons-height: calc(var(--control-height) + 1.5rem);

      inset-block-end: calc(var(--space-panel) + var(--buttons-height));
      block-size: min(50cqi, 100% - 2 * var(--space-panel) - var(--buttons-height));
    }
  }

  .panel > .top {
    @media (width < 56rem) {
      inset-block: var(--space-panel) auto;
      block-size: 8.25rem;
    }
  }

  /* A form across the bottom of a panel that shares the page leaves no room for it on a phone. */
  .panel > .aboveForm,
  .panel > .wideOnly {
    @media (width < 56rem) {
      display: none;
    }
  }

  @media (56rem <= width < 70rem) {
    .panel > .mark {
      block-size: min(44cqi, 100% - 2 * var(--space-panel));
    }
  }

  @media (width >= 56rem) {
    .panel > .aboveForm,
    .isSliced > .mark {
      inset-block: var(--space-panel) auto;
      block-size: min(44cqi, 100% - 2 * var(--space-panel) - var(--form-height));
    }
  }

  @media (width >= 56rem) {
    h1,
    h2 {
      max-inline-size: 7.6em;
    }

    .isSliced > :is(h1, h2) {
      max-inline-size: 4.2em;
    }

    .detail {
      max-inline-size: 13em;
      font-size: var(--text-large);
    }
  }
</style>
