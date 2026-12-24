<script lang="ts">
  import type { Snippet } from "svelte";
  import { whoAmIAtLoad } from "../whoAmI";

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
      {#await whoAmIAtLoad then { role }}
        {#if role === "owner"}
          <a href="/invites">Invites</a>
        {/if}
        <a href="/sign-in">{role === "owner" ? "Sign out" : "Sign in"}</a>
      {/await}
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

  nav {
    display: flex;
    gap: var(--space-medium);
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
