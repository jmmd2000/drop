<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    /** The page's heading, which is also in the browser's tab. */
    title: string;
    children: Snippet;
  }

  const { title, children }: Props = $props();
</script>

<svelte:head>
  <title>{title} | Drop</title>
</svelte:head>

<div class="layout">
  <header>
    <a class="home" href="/">Drop</a>
    <nav>
      <a href="/about">About</a>
    </nav>
  </header>
  <main>
    <h1>{title}</h1>
    {@render children()}
  </main>
</div>

<style>
  .layout {
    max-inline-size: var(--content-width);
    margin-inline: auto;
    padding: var(--space-medium);
  }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-block-end: var(--space-large);
  }

  .home {
    font-size: var(--text-large);
    font-weight: 700;
    text-decoration: none;
  }

  main {
    display: grid;
    gap: var(--space-medium);
  }
</style>
