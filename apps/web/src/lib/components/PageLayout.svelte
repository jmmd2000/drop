<script lang="ts">
  import type { Snippet } from "svelte";
  import { whoAmIAtLoad } from "../whoAmI";
  import Mark from "./Mark.svelte";
  import ThemeButton from "./ThemeButton.svelte";

  interface Props {
    /** What the browser's tab says before the name of the site. The home page needs nothing. */
    title?: string;
    /** The page is as high as a phone's screen, and only a list in it scrolls. */
    fitsPhone?: boolean;
    children: Snippet;
  }

  const { title, fitsPhone = false, children }: Props = $props();
</script>

<svelte:head>
  <title>{title ? `${title} | Drop` : "Drop"}</title>
</svelte:head>

<div class={["layout", { fitsPhone }]}>
  <header>
    <a class="home" href="/"><Mark /><span>Drop</span></a>
    <nav>
      {#await whoAmIAtLoad then { role }}
        {#if role === "owner"}
          <a href="/settings" aria-current={location.pathname.startsWith("/settings") ? "page" : undefined}>Settings</a>
        {:else}
          <!-- In a new tab, so a transfer in this one carries on. -->
          <a href="https://github.com/jmmd2000/drop#how-it-works" target="_blank" rel="noreferrer">How it works</a>
        {/if}
        <a href="/sign-in">{role === "owner" ? "Sign out" : "Sign in"}</a>
      {/await}
      <ThemeButton />
    </nav>
  </header>
  <main>{@render children()}</main>
</div>

<style>
  .layout {
    display: flex;
    flex-direction: column;
    min-block-size: 100dvh;

    @media (width < 56rem) and (height >= 34rem) {
      &.fitsPhone {
        block-size: 100dvh;
      }
    }

    /* A long list then scrolls in its own card. A low window scrolls the whole page. */
    @media (width >= 56rem) and (height >= 36rem) {
      block-size: 100dvh;
    }
  }

  header {
    display: flex;
    flex: none;
    justify-content: space-between;
    align-items: center;
    min-block-size: 3.25rem;
    padding-inline: 1.125rem;

    @media (width >= 56rem) {
      min-block-size: 4.25rem;
      padding-inline: 1.75rem;
    }
  }

  nav {
    display: flex;
    align-items: center;
    gap: 0.875rem;

    @media (width >= 56rem) {
      gap: 1.75rem;
    }
  }

  a {
    display: flex;
    align-items: center;
    min-block-size: 2.75rem;
    text-decoration: none;
  }

  nav a {
    color: var(--colour-text-quiet);
    font-size: 0.9375rem;
    font-weight: 500;
    transition: color 150ms;

    &:hover,
    &[aria-current] {
      color: var(--colour-text);
    }
  }

  .home {
    gap: 0.625rem;
    color: var(--colour-text);
    font-size: 1.25rem;
    letter-spacing: -0.02em;

    /* The owner's links need the room. The word is still read aloud. */
    @media (width < 22rem) {
      span {
        position: absolute;
        overflow: hidden;
        inline-size: 1px;
        block-size: 1px;
        clip-path: inset(50%);
      }
    }
  }

  main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.75rem;
    min-block-size: 0;
    padding: 0 0.75rem 0.75rem;

    @media (width >= 56rem) {
      gap: var(--space-medium);
      padding: 0 var(--space-large) var(--space-large);
    }
  }
</style>
