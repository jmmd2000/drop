<script lang="ts">
  import { totalSize } from "@drop/protocol/client";
  import { takeSecretFromAddress } from "../addressSecret";
  import { canStoreFiles, hasSpaceFor } from "../storage/privateStorage";
  import { clearTabStorage, prepareTabStorage } from "../storage/tabStorage";
  import { describeCodeProblem } from "../transfer/codeProblems";
  import { messageForFailure } from "../transfer/failureMessages";
  import { ReceiveTransfer, type ReceiveStage } from "../transfer/receiveTransfer.svelte";
  import Button from "./Button.svelte";
  import FileList from "./FileList.svelte";
  import ProgressBar from "./ProgressBar.svelte";
  import SaveButton from "./SaveButton.svelte";
  import TextField from "./TextField.svelte";

  let code = $state(takeSecretFromAddress() ?? "");
  let problem = $state<string | null>(null);
  let transfer = $state.raw<ReceiveTransfer | null>(null);
  const stage = $derived(transfer?.stage ?? null);

  const storageReady = prepareTabStorage();
  const canStore = canStoreFiles();

  /** Opening a second link in the same tab changes only the part after the #, so the page doesn't load again. */
  function fillCodeFromLink(): void {
    const linkedCode = takeSecretFromAddress();
    if (linkedCode && !transfer) {
      code = linkedCode;
      problem = null;
    }
  }

  const STATUS: Record<ReceiveStage["name"], string> = {
    connecting: "Connecting",
    waitingForServer: "Waiting for the server",
    offered: "Accept these files?",
    receiving: "Receiving",
    finished: "Received",
    declined: "Declined",
    failed: "Not received",
  };

  async function start(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    problem = describeCodeProblem(code);
    if (problem) return;
    await storageReady;
    transfer = new ReceiveTransfer(code);
  }

  async function startAgain(): Promise<void> {
    transfer = null;
    code = "";
    await clearTabStorage();
  }
</script>

<svelte:window onhashchange={fillCodeFromLink} />

<section aria-label="Receive">
  {#if transfer && stage}
    <h2 role="status">{STATUS[stage.name]}</h2>

    {#if stage.name === "waitingForServer"}
      <p>The server is busy. Your code still works, and this page keeps trying.</p>
    {:else if stage.name === "receiving"}
      <ProgressBar label="Receiving" progress={stage.progress} />
    {:else if stage.name === "failed"}
      <p>{messageForFailure(stage.failure)}</p>
    {/if}

    <FileList files={transfer.files} hashes={transfer.hashes}>
      {#snippet action(index)}
        {@render saveButton(transfer?.receivedFiles[index], transfer?.files[index]?.name)}
      {/snippet}
    </FileList>

    <div class="actions">
      {#if stage.name === "offered"}
        {#await hasSpaceFor(totalSize(transfer.files)) then hasSpace}
          {#if hasSpace}
            <Button onclick={() => transfer?.answer(true)}>Accept</Button>
          {:else}
            <p>There isn't enough space on this device for these files.</p>
          {/if}
        {/await}
        <Button onclick={() => transfer?.answer(false)}>Decline</Button>
      {:else if stage.name === "finished" || stage.name === "declined" || stage.name === "failed"}
        <Button onclick={startAgain}>Receive another</Button>
      {:else}
        <Button onclick={() => transfer?.cancel()}>Cancel</Button>
      {/if}
    </div>
  {:else}
    <h2>Receive</h2>
    {#await canStore then isPossible}
      {#if isPossible}
        <form onsubmit={start}>
          <TextField label="Code" bind:value={code} error={problem} autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" />
          <Button type="submit">Receive</Button>
        </form>
      {:else}
        <p>This private window can't save files. Open the page in a normal window to receive.</p>
      {/if}
    {/await}
  {/if}
</section>

{#snippet saveButton(file: File | undefined, name: string | undefined)}
  {#if file && name}
    <SaveButton {file} {name} />
  {/if}
{/snippet}

<style>
  section,
  form {
    display: grid;
    gap: var(--space-medium);
    justify-items: start;
  }

  form {
    inline-size: 100%;
    max-inline-size: 20rem;

    & > :global(*) {
      inline-size: 100%;
    }
  }

  .actions {
    display: flex;
    gap: var(--space-small);
  }
</style>
