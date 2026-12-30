<script lang="ts">
  import { formatBytes, totalSize } from "@drop/protocol/client";
  import { takeSecretFromAddress } from "../addressSecret";
  import { canStoreFiles, hasSpaceFor } from "../storage/privateStorage";
  import { clearTabStorage, prepareTabStorage } from "../storage/tabStorage";
  import { describeCodeProblem } from "../transfer/codeProblems";
  import { FileSaver } from "../transfer/fileSaver.svelte";
  import { messageForFailure, PEER_QUIET } from "../transfer/failureMessages";
  import { progressShare } from "../transfer/progressShare";
  import { ReceiveTransfer, type ReceiveStage } from "../transfer/receiveTransfer.svelte";
  import Button from "./Button.svelte";
  import Card from "./Card.svelte";
  import MainPanel from "./MainPanel.svelte";
  import StageAnnouncement from "./StageAnnouncement.svelte";
  import TextField from "./TextField.svelte";
  import TransferProgress from "./TransferProgress.svelte";
  import TransferStage from "./TransferStage.svelte";

  interface Props {
    /** The receive that is on the page. */
    transfer: ReceiveTransfer | null;
    /** Receiving is all that this person can do, so it gets the large panel. */
    isMain?: boolean;
    /** A link then only fills in its code. */
    isSending?: boolean;
  }

  let { transfer = $bindable(), isMain = false, isSending = false }: Props = $props();

  let code = $state("");
  let problem = $state<string | null>(null);
  const stage = $derived(transfer?.stage ?? null);
  const files = $derived(transfer?.files ?? []);
  /** Null until the offer has been checked. */
  let hasSpace = $state<boolean | null>(null);

  let section: HTMLElement;

  const storageReady = prepareTabStorage();
  const canStore = canStoreFiles();

  /** Opening a second link in the same tab changes only the part after the #, so the page doesn't load again. */
  async function openLink(): Promise<void> {
    const linkedCode = takeSecretFromAddress();
    if (!linkedCode || transfer) return;
    code = linkedCode;
    problem = null;
    // Joining uses up the code, so it waits until it's known that the files can be kept.
    if (!isSending && (await canStore)) await start();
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

  let saver = $state.raw(new FileSaver());
  const savableFiles = $derived((transfer?.receivedFiles ?? []).map((file, index) => ({ file, name: files[index]?.name ?? file.name })));
  const canSaveAll = $derived(savableFiles.length > 1 && savableFiles.some(({ file }) => !saver.isSaved(file)));

  const isPeerQuiet = $derived(stage?.name === "receiving" && stage.isPeerQuiet);
  const isTooBig = $derived(stage?.name === "offered" && hasSpace === false);

  function describeStage(current: ReceiveStage): string | undefined {
    switch (current.name) {
      case "waitingForServer":
        return "The server is busy. Your code still works, and this page keeps trying.";
      case "offered":
        return isTooBig ? `These files need ${formatBytes(totalSize(files))} on this device.` : undefined;
      case "failed":
        return messageForFailure(current.failure);
      case "receiving":
        return isPeerQuiet ? PEER_QUIET.detail : undefined;
      case "connecting":
      case "finished":
      case "declined":
        return undefined;
    }
  }

  const title = $derived.by(() => {
    if (!stage) return undefined;
    if (isPeerQuiet) return PEER_QUIET.title;
    return isTooBig ? "Not enough space" : STATUS[stage.name];
  });
  const detail = $derived(stage ? describeStage(stage) : undefined);

  $effect(() => {
    if (stage?.name === "offered") void hasSpaceFor(totalSize(files)).then(answer => (hasSpace = answer));
  });

  async function start(): Promise<void> {
    problem = describeCodeProblem(code);
    if (problem) return;
    await storageReady;
    hasSpace = null;
    transfer = new ReceiveTransfer(code);
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    void start();
  }

  async function startAgain(): Promise<void> {
    section.focus();
    transfer = null;
    saver.release();
    saver = new FileSaver();
    code = "";
    await clearTabStorage();
  }

  void openLink();
</script>

<svelte:window onhashchange={openLink} />

<section class={{ isLarge: isMain || transfer }} aria-label="Receive" tabindex="-1" bind:this={section}>
  <StageAnnouncement {title} {detail} />
  {#if transfer && stage && title}
    <TransferStage
      {title}
      {detail}
      isDone={stage.name === "finished"}
      isStopped={stage.name === "failed" || stage.name === "declined" || isTooBig || isPeerQuiet}
      share={stage.name === "receiving" ? progressShare(stage.progress) : null}
      {files}
      receivedFiles={transfer.receivedFiles}
      {saver}
    >
      {#if stage.name === "receiving"}
        <TransferProgress label="Receiving" progress={stage.progress} isMoving={!isPeerQuiet} />
      {/if}

      {#snippet actions()}
        {#if stage.name === "offered"}
          {#if hasSpace}
            <Button onclick={() => transfer?.answer(true)}>Accept</Button>
          {/if}
          {#if hasSpace !== null}
            <Button variant="secondary" onclick={() => transfer?.answer(false)}>Decline</Button>
          {/if}
        {:else if stage.name === "finished" || stage.name === "declined" || stage.name === "failed"}
          {#if canSaveAll}
            <Button onclick={() => saver.saveAll(savableFiles)}>Save all</Button>
          {/if}
          <Button variant="secondary" onclick={startAgain}>Receive more</Button>
        {:else}
          <Button variant="secondary" onclick={() => transfer?.cancel()}>Cancel</Button>
        {/if}
      {/snippet}
    </TransferStage>
  {:else if isMain}
    <MainPanel headingLevel={2} title="Receive" markPlace="top">{@render codeForm()}</MainPanel>
  {:else}
    <Card isStrip>
      <h2>Receive</h2>
      {@render codeForm()}
    </Card>
  {/if}
</section>

{#snippet codeForm()}
  {#await canStore then isPossible}
    {#if isPossible}
      <form onsubmit={submit}>
        <TextField label="Code" bind:value={code} error={problem} placeholder="75-rib-security" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go">
          <Button type="submit">Receive</Button>
        </TextField>
      </form>
    {:else}
      <p>This private window can't save files. Open the page in a normal window to receive.</p>
    {/if}
  {/await}
{/snippet}

<style>
  .isLarge {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
  }

  form {
    inline-size: 100%;
    max-inline-size: 30rem;

    .isLarge & {
      margin-block-start: auto;
    }
  }
</style>
