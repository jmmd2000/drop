<script lang="ts">
  import PanelMark from "./PanelMark.svelte";

  interface Props {
    sections: { address: string; name: string }[];
    /** What the server runs. */
    build: string;
  }

  const { sections, build }: Props = $props();
</script>

<div class="on-panel">
  <h1>Settings</h1>
  <nav aria-label="Settings">
    {#each sections as { address, name } (address)}
      <a href={address} aria-current={address === location.pathname ? "page" : undefined}>{name}</a>
    {/each}
  </nav>
  <span class="mark"><PanelMark filled={0} isTicked={false} /></span>
  <p class="build">{build}</p>
</div>

<style>
  div {
    --mark-empty: var(--colour-panel-mark);
    --mark-filled: var(--colour-panel-mark-filled);

    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--space-medium);
    align-items: start;
    padding: var(--space-panel);
    border-radius: var(--radius-panel);
    background: var(--colour-panel);

    @media (width >= 56rem) {
      display: flex;
      flex-direction: column;
      overflow-y: auto;
    }
  }

  .mark {
    grid-row: 1;
    grid-column: 2;
    block-size: 4rem;
    aspect-ratio: 16 / 18;

    @media (width >= 56rem) {
      flex: none;
      block-size: 11.5rem;
      margin-block: auto 0.875rem;
    }

    @media (width >= 56rem) and (height < 42rem) {
      display: none;
    }
  }

  nav {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem;
    margin: var(--space-medium) -0.5rem -0.5rem;

    @media (width >= 56rem) {
      flex-direction: column;
      align-self: stretch;
      margin: 1.75rem -0.875rem var(--space-large);
    }
  }

  a {
    display: flex;
    align-items: center;
    min-block-size: var(--control-height);
    padding-inline: 0.875rem;
    border-radius: var(--radius);
    color: var(--colour-text-quiet);
    font-weight: 500;
    text-decoration: none;
    transition: background-color 150ms;

    @media (hover: hover) {
      &:hover {
        background: var(--colour-surface);
      }
    }

    &[aria-current] {
      background: var(--colour-action);
      color: var(--colour-on-action);
      font-weight: 600;
    }

    @media (width >= 56rem) {
      font-size: var(--text-large);
    }
  }

  .build {
    display: none;
    color: var(--colour-text-quiet);
    font-size: 0.9375rem;

    @media (width >= 56rem) {
      display: block;
    }

    @media (width >= 56rem) and (height < 42rem) {
      margin-block-start: auto;
    }
  }
</style>
