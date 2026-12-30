<script lang="ts">
  import { tick } from "svelte";
  import { listSavable, type ReceivedFiles } from "../transfer/receivedFiles.svelte";
  import Button from "./Button.svelte";
  import Confirmation from "./Confirmation.svelte";
  import FileList from "./FileList.svelte";

  interface Props {
    received: ReceivedFiles;
    /** Called when the files are gone. */
    onclear: () => void;
  }

  const { received, onclear }: Props = $props();

  const savable = $derived(listSavable(received.rows));
  const unsavedCount = $derived(savable.filter(({ file }) => !received.saver.isSaved(file)).length);
  const question = $derived.by(() => {
    if (unsavedCount === 0) return "Clear these files? A download that is still running can fail.";
    return unsavedCount === 1 ? "1 file isn't saved. Clear it anyway?" : `${unsavedCount} files aren't saved. Clear them anyway?`;
  });

  let actions = $state<HTMLElement>();
  let isAsking = $state(false);

  async function clear(): Promise<void> {
    onclear();
    await received.clear();
  }

  async function cancel(): Promise<void> {
    isAsking = false;
    await tick();
    actions?.querySelector<HTMLElement>("button:last-of-type")?.focus();
  }
</script>

<FileList rows={received.rows} saver={received.saver} />
<div bind:this={actions}>
  {#if isAsking}
    <Confirmation {question} action="Clear" onconfirm={clear} oncancel={cancel} />
  {:else}
    {#if savable.length > 1 && unsavedCount > 0}
      <Button onclick={() => received.saver.saveAll(savable)}>Save all</Button>
    {/if}
    <Button variant="secondary" onclick={() => (isAsking = true)}>Clear</Button>
  {/if}
</div>

<style>
  div {
    display: flex;
    flex: none;
    gap: var(--space-small);
    margin-block-start: var(--space-medium);
  }
</style>
