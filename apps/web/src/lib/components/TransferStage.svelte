<script lang="ts">
  import type { Snippet } from "svelte";
  import DoneTick from "./DoneTick.svelte";

  interface Props {
    /** The stage's heading. A new title is a new stage. */
    title: string;
    detail?: string;
    isDone?: boolean;
    children: Snippet;
    actions: Snippet;
  }

  const { title, detail, isDone = false, children, actions }: Props = $props();

  let element: HTMLElement;
  let actionsElement: HTMLElement;

  /** Progress gives the title again many times, and only a different one is a new stage. */
  const stageTitle = $derived(title);

  /** Fades a new stage in. */
  $effect(() => {
    if (!stageTitle || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    element.animate(
      [
        { opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  });

  /** A stage takes the last one's buttons away. If the focus was on one, Tab goes on from the new ones. */
  $effect(() => {
    if (stageTitle && document.activeElement === document.body) actionsElement.focus({ preventScroll: true });
  });
</script>

<div class="stage" bind:this={element}>
  <div class="summary">
    {#if isDone}
      <DoneTick />
    {/if}
    <div>
      <h2>{title}</h2>
      {#if detail}
        <p>{detail}</p>
      {/if}
    </div>
  </div>
  {@render children()}
  <div class="actions" tabindex="-1" bind:this={actionsElement}>{@render actions()}</div>
</div>

<style>
  .stage {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1.5rem;
  }

  .summary {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  p {
    color: var(--colour-text-quiet);
    font-variant-numeric: tabular-nums;
  }

  /* A long list scrolls behind the actions, so they stay in reach. */
  .actions {
    position: sticky;
    inset-block-end: 0;
    display: flex;
    gap: var(--space-small);
    padding-block: var(--space-medium);
    background: var(--colour-page);

    @media (width < 40rem) {
      margin-block: auto calc(-1 * var(--space-medium));

      & > :global(button) {
        flex: 1;
      }
    }
  }
</style>
