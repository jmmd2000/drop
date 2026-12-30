<script lang="ts">
  import type { Snippet } from "svelte";
  import type { FileSaver } from "../transfer/fileSaver.svelte";
  import type { FileRow } from "../transfer/receivedFiles.svelte";
  import Card from "./Card.svelte";
  import FileList from "./FileList.svelte";
  import MainPanel from "./MainPanel.svelte";
  import TwoPanels from "./TwoPanels.svelte";

  interface Props {
    /** The stage's heading. A new title is a new stage. */
    title: string;
    detail?: string;
    isDone?: boolean;
    isStopped?: boolean;
    /** How much has moved, from 0 to 1. Null when nothing is moving. */
    share?: number | null;
    /** The code takes the place of the title and the mark. */
    showsCode?: boolean;
    /** The code has no QR code with it. */
    isCodeForTyping?: boolean;
    rows: FileRow[];
    saver?: FileSaver;
    /** What the panel holds is a form, and the mark stays above it. */
    hasForm?: boolean;
    /** Splits the mark, to show which files arrived. */
    showsMissing?: boolean;
    children?: Snippet;
    actions: Snippet;
  }

  const {
    title,
    detail,
    isDone = false,
    isStopped = false,
    share = null,
    showsCode = false,
    isCodeForTyping = false,
    rows,
    saver,
    hasForm = false,
    showsMissing = false,
    children,
    actions,
  }: Props = $props();

  let element: HTMLElement;
  let actionsElement: HTMLElement;

  const slices = $derived(showsMissing ? rows.map(row => !row.isMissing) : undefined);
  const isMoving = $derived(share !== null);
  const markPlace = $derived.by(() => {
    if (showsCode) return isCodeForTyping ? "wideOnly" : "none";
    if (hasForm) return "aboveForm";
    return isMoving || showsMissing ? "top" : "bottom";
  });

  /** Progress gives the title again many times, and only a different one is a new stage. */
  const stageTitle = $derived(title);

  /** Fades a new stage in. */
  $effect(() => {
    if (!stageTitle || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    element.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 250, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  });

  /** A stage takes the last one's buttons away. If the focus was on one, Tab goes on from the new ones. */
  $effect(() => {
    if (stageTitle && document.activeElement === document.body) actionsElement.focus({ preventScroll: true });
  });
</script>

<div class={["stage", { showsQRCode: showsCode && !isCodeForTyping }]} bind:this={element}>
  {#if rows.length > 0}
    <TwoPanels main={panel}>
      {#snippet side()}
        <Card><FileList {rows} {saver} /></Card>
      {/snippet}
    </TwoPanels>
  {:else}
    {@render panel()}
  {/if}
  <div class={["actions", { isStopped }]} tabindex="-1" bind:this={actionsElement}>{@render actions()}</div>
</div>

{#snippet panel()}
  <MainPanel headingLevel={2} {title} isTitleHidden={showsCode} {detail} {isStopped} {markPlace} markFilled={isDone ? 1 : (share ?? 0)} isTicked={isDone} markSlices={slices}>
    <div class={["content", { hasForm }]}>{@render children?.()}</div>
  </MainPanel>
{/snippet}

<style>
  .stage {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
  }

  .content {
    display: flex;
    flex: 1;
    flex-direction: column;

    &.hasForm {
      padding-block-start: var(--space-medium);
    }
  }

  .actions {
    display: flex;
    gap: var(--space-small);
  }

  /* A long list scrolls behind the actions, so they stay in reach. */
  @media (width < 56rem) {
    .actions {
      flex-wrap: wrap;
      position: sticky;
      inset-block-end: 0;
      margin-block-end: -0.75rem;
      padding-block: 0.75rem;
      background: var(--colour-page);

      & > :global(button) {
        flex: 1;
      }

      /* Three don't fit in one row. */
      & > :global(button:first-child:nth-last-child(3)) {
        flex-basis: 100%;
      }
    }
  }

  /* The actions sit on the coloured panel. */
  @media (width >= 56rem) {
    .content {
      padding-block-end: calc(var(--control-height) + 1.75rem);
    }

    .actions {
      --colour-text: oklch(0.99 0.003 262);
      --colour-surface: oklch(0.99 0 0 / 0.12);
      --colour-border: oklch(0.99 0 0 / 0.5);
      --colour-action: oklch(0.99 0.003 262);
      --colour-action-hover: oklch(0.94 0.03 262);
      --colour-on-action: oklch(0.4 0.19 262);
      --colour-focus: oklch(0.99 0.003 262);

      position: absolute;
      inset-block-end: var(--space-panel);
      inset-inline-start: var(--space-panel);

      &.isStopped {
        --colour-on-action: oklch(0.25 0.02 262);
      }
    }

    /* Beside the QR code, under the button that copies the link. */
    .showsQRCode {
      .content {
        padding-block-end: 0;
      }

      .actions {
        inset-inline-start: calc(var(--space-panel) + 16rem);
      }
    }
  }
</style>
