<script lang="ts">
  import { formatBytes, totalSize } from "@drop/protocol/client";
  import { takeSecretFromAddress } from "../addressSecret";
  import { canStoreFiles, hasSpaceFor } from "../storage/privateStorage";
  import { clearTabStorage, prepareTabStorage } from "../storage/tabStorage";
  import { describeCodeProblem } from "../transfer/codeProblems";
  import { countFiles } from "../transfer/countFiles";
  import { messageForFailure } from "../transfer/failureMessages";
  import { ReceiveTransfer, type ReceiveStage } from "../transfer/receiveTransfer.svelte";
  import Button from "./Button.svelte";
  import FileList from "./FileList.svelte";
  import ProgressBar from "./ProgressBar.svelte";
  import StageAnnouncement from "./StageAnnouncement.svelte";
  import TextField from "./TextField.svelte";
  import TransferStage from "./TransferStage.svelte";

  interface Props {
    /** The receive that is on the page. */
    transfer: ReceiveTransfer | null;
    /** Called when a second link is opened in this tab. */
    onlink: () => void;
  }

  let { transfer = $bindable(), onlink }: Props = $props();

  let code = $state(takeSecretFromAddress() ?? "");
  let problem = $state<string | null>(null);
  const stage = $derived(transfer?.stage ?? null);
  const files = $derived(transfer?.files ?? []);

  let section: HTMLElement;

  const storageReady = prepareTabStorage();
  const canStore = canStoreFiles();

  /** Opening a second link in the same tab changes only the part after the #, so the page doesn't load again. */
  function fillCodeFromLink(): void {
    const linkedCode = takeSecretFromAddress();
    if (linkedCode && !transfer) {
      code = linkedCode;
      problem = null;
      onlink();
    }
  }

  const STATUS: Record<Exclude<ReceiveStage["name"], "offered">, string> = {
    connecting: "Connecting",
    waitingForServer: "Waiting for the server",
    receiving: "Receiving",
    finished: "Received",
    declined: "Declined",
    failed: "Not received",
  };

  function titleOf(current: ReceiveStage): string {
    return current.name === "offered" ? `Accept ${countFiles(files)}?` : STATUS[current.name];
  }

  function describeStage(current: ReceiveStage): string | undefined {
    switch (current.name) {
      case "waitingForServer":
        return "The server is busy. Your code still works, and this page keeps trying.";
      case "offered":
        return formatBytes(totalSize(files));
      case "finished":
        return `${countFiles(files)}, ${formatBytes(totalSize(files))}`;
      case "failed":
        return messageForFailure(current.failure);
      case "connecting":
      case "receiving":
      case "declined":
        return undefined;
    }
  }

  const title = $derived(stage ? titleOf(stage) : undefined);
  const detail = $derived(stage ? describeStage(stage) : undefined);

  async function start(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    problem = describeCodeProblem(code);
    if (problem) return;
    await storageReady;
    transfer = new ReceiveTransfer(code);
  }

  async function startAgain(): Promise<void> {
    section.focus();
    transfer = null;
    code = "";
    await clearTabStorage();
  }
</script>

<svelte:window onhashchange={fillCodeFromLink} />

<section aria-label="Receive" tabindex="-1" bind:this={section}>
  <StageAnnouncement {title} {detail} />
  {#if transfer && stage && title}
    <TransferStage {title} {detail} isDone={stage.name === "finished"}>
      {#if stage.name === "receiving"}
        <ProgressBar label="Receiving" progress={stage.progress} />
      {/if}

      <FileList {files} receivedFiles={transfer.receivedFiles} />

      {#snippet actions()}
        {#if stage.name === "offered"}
          {#await hasSpaceFor(totalSize(files)) then hasSpace}
            {#if hasSpace}
              <Button onclick={() => transfer?.answer(true)}>Accept</Button>
            {:else}
              <p>There isn't enough space on this device for these files.</p>
            {/if}
            <Button variant="secondary" onclick={() => transfer?.answer(false)}>Decline</Button>
          {/await}
        {:else if stage.name === "finished" || stage.name === "declined" || stage.name === "failed"}
          <Button variant="secondary" onclick={startAgain}>Receive another</Button>
        {:else}
          <Button variant="secondary" onclick={() => transfer?.cancel()}>Cancel</Button>
        {/if}
      {/snippet}
    </TransferStage>
  {:else}
    {#await canStore then isPossible}
      {#if isPossible}
        <form onsubmit={start}>
          <TextField label="Code" bind:value={code} error={problem} placeholder="75-rib-security" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go">
            <Button type="submit">Receive</Button>
          </TextField>
        </form>
      {:else}
        <p>This private window can't save files. Open the page in a normal window to receive.</p>
      {/if}
    {/await}
  {/if}
</section>

<style>
  section {
    display: flex;
    flex: 1;
    flex-direction: column;
  }
</style>
