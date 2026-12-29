<script lang="ts">
  import Button from "./Button.svelte";
  import Icon from "./Icon.svelte";

  interface Props {
    file: File;
    /** The name that the sender gave it. The browser makes it safe before it uses it. */
    name: string;
  }

  const { file, name }: Props = $props();

  let url = "";
  let isSaved = $state(false);

  function save(): void {
    url ||= URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    isSaved = true;
  }

  // The browser reads from the address for as long as it's saving, so it's kept until this leaves the page.
  $effect(() => () => URL.revokeObjectURL(url));
</script>

<span class={{ isSaved }}>
  <Button variant="secondary" onclick={save} aria-label="{isSaved ? 'Saved' : 'Save'} {name}">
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
    color: var(--colour-action);
  }
</style>
