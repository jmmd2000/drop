<script lang="ts">
  import Button from "./Button.svelte";
  import Icon from "./Icon.svelte";

  interface Props {
    name: string;
    isSaved: boolean;
    onsave: () => void;
  }

  const { name, isSaved, onsave }: Props = $props();
</script>

<span class={{ isSaved }}>
  <Button variant="secondary" onclick={onsave} aria-label="{isSaved ? 'Saved' : 'Save'} {name}">
    {#if isSaved}<Icon name="check" />Saved{:else}Save{/if}
  </Button>
</span>

<style>
  span > :global(button) {
    min-inline-size: 6rem;
    padding-inline: 0.75rem;
  }

  .isSaved > :global(button:is(*, :hover):not(:disabled)) {
    border-color: transparent;
    background: none;
    color: var(--colour-link);
  }
</style>
