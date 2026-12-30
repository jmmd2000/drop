<script lang="ts">
  import { themeChoice } from "../theme.svelte";
  import Icon from "./Icon.svelte";

  const isDark = $derived(themeChoice.current === "dark");
</script>

<button type="button" aria-label={isDark ? "Light theme" : "Dark theme"} onclick={() => themeChoice.switch()}>
  <Icon name={isDark ? "sun" : "moon"} />
</button>

<style>
  button {
    display: grid;
    place-content: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    margin-inline: -0.75rem;
    padding: 0;
    border: 0;
    border-radius: var(--radius);
    background: none;
    color: var(--colour-text-quiet);
    cursor: pointer;
    transition: color 150ms;

    &:hover {
      color: var(--colour-text);
    }
  }
</style>
