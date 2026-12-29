<script lang="ts">
  import type { Snippet } from "svelte";
  import { whoAmIAtLoad } from "../whoAmI";
  import Mark from "./Mark.svelte";

  interface Props {
    /** The page's heading, which is also in the browser's tab. */
    title: string;
    /** The title is still read aloud. */
    isTitleHidden?: boolean;
    /** How much of the mark in the header is filled, from 0 to 1. */
    markFilled?: number;
    children: Snippet;
  }

  const { title, isTitleHidden = false, markFilled = 1, children }: Props = $props();
</script>

<svelte:head>
  <title>{title} | Drop</title>
</svelte:head>

<div class="layout">
  <header>
    <a class="home" href="/"><Mark filled={markFilled} />Drop</a>
    <nav>
      {#await whoAmIAtLoad then { role }}
        {#if role === "owner"}
          <a href="/invites">Invites</a>
        {/if}
        <a href="/about">About</a>
        <a href="/sign-in">{role === "owner" ? "Sign out" : "Sign in"}</a>
      {/await}
    </nav>
  </header>
  <main>
    <h1 class={{ isTitleHidden }}>{title}</h1>
    {@render children()}
  </main>
</div>

<style>
  .layout {
    display: flex;
    flex-direction: column;
    min-block-size: 100dvh;
  }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-block-size: 4rem;
    padding-inline: var(--space-medium);

    @media (width >= 40rem) {
      padding-inline: var(--space-large);
    }
  }

  nav {
    display: flex;
    gap: var(--space-medium);

    @media (width >= 40rem) {
      gap: 1.5rem;
    }
  }

  a {
    display: flex;
    align-items: center;
    min-block-size: var(--control-height);
    text-decoration: none;
  }

  nav a {
    color: var(--colour-text-quiet);
    font-size: 0.9375rem;
    transition: color 150ms;

    &:hover {
      color: var(--colour-text);
    }
  }

  .home {
    gap: var(--space-small);
    font-size: 1.125rem;
    font-weight: 600;
  }

  main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1.5rem;
    inline-size: 100%;
    max-inline-size: calc(var(--content-width) + 2 * var(--space-medium));
    margin-inline: auto;
    padding: var(--space-medium);

    @media (width >= 40rem) {
      padding-block: 3rem;
    }
  }

  .isTitleHidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
