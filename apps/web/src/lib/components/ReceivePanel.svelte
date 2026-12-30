<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { formatBytes, totalSize } from "@drop/protocol/client";
  import { takeSecretFromAddress } from "../addressSecret";
  import { canStoreFiles, hasSpaceFor } from "../storage/privateStorage";
  import { clearTabStorage, prepareTabStorage } from "../storage/tabStorage";
  import { describeCodeProblem } from "../transfer/codeProblems";
  import { FileSaver } from "../transfer/fileSaver.svelte";
  import { messageForFailure, PEER_QUIET } from "../transfer/failureMessages";
  import { progressShare } from "../transfer/progressShare";
  import { ReceiveTransfer, type ReceiveStage } from "../transfer/receiveTransfer.svelte";
  import { StandingRequest } from "../transfer/standingRequest.svelte";
  import Button from "./Button.svelte";
  import Card from "./Card.svelte";
  import CodeToShare from "./CodeToShare.svelte";
  import MainPanel from "./MainPanel.svelte";
  import QRCode from "./QRCode.svelte";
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
    /** Whether this person can ask for files. */
    canAsk?: boolean;
    /** Called when a code turns out to be from someone who asked for files. */
    onrequestcode: (code: string) => void;
  }

  let { transfer = $bindable(), isMain = false, isSending = false, canAsk = false, onrequestcode }: Props = $props();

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
    asking: "Waiting for the other device",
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
      case "asking":
        return "Scan this or type it on the device that has the files";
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

  /** The server keeps a code that is used in the wrong direction, so it can still be used in the right one. */
  $effect(() => {
    if (stage?.name !== "failed" || stage.failure.code !== "sameRole") return;
    const requestCode = code;
    transfer = null;
    code = "";
    onrequestcode(requestCode);
  });

  /** A wide page always shows a code. A phone shows one when it's asked to. */
  const isWide = new MediaQuery("width >= 56rem");
  let isStorable = $state(false);
  void canStore.then(answer => (isStorable = answer));
  const canAskNow = $derived(canAsk && isStorable && !transfer && !isSending);
  let standing = $state.raw<StandingRequest | null>(null);

  $effect(() => {
    if (!canAskNow || !isWide.current) return;
    const request = new StandingRequest(offered => {
      hasSpace = null;
      transfer = offered;
    });
    standing = request;
    return () => {
      standing = null;
      request.stop();
    };
  });

  async function ask(): Promise<void> {
    await storageReady;
    hasSpace = null;
    transfer = ReceiveTransfer.ask({ keepsScreenOn: true });
  }

  async function start(): Promise<void> {
    problem = describeCodeProblem(code);
    if (problem) return;
    await storageReady;
    hasSpace = null;
    transfer = ReceiveTransfer.join(code);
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

<section class={{ isLarge: isMain || transfer || (canAsk && isWide.current) }} aria-label="Receive" tabindex="-1" bind:this={section}>
  <StageAnnouncement {title} {detail} />
  {#if transfer && stage && title}
    <TransferStage
      {title}
      {detail}
      isDone={stage.name === "finished"}
      isStopped={stage.name === "failed" || stage.name === "declined" || isTooBig || isPeerQuiet}
      share={stage.name === "receiving" ? progressShare(stage.progress) : null}
      showsCode={stage.name === "asking"}
      {files}
      receivedFiles={transfer.receivedFiles}
      {saver}
    >
      {#if stage.name === "asking"}
        <CodeToShare code={stage.code} expiresAt={stage.expiresAt} />
      {:else if stage.name === "receiving"}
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
    <Card isStrip={!canAsk || !isWide.current}>
      <div class="heading">
        <h2>Receive</h2>
        {#if canAskNow && !isWide.current}
          <Button variant="secondary" onclick={ask}>Show a code</Button>
        {/if}
      </div>
      {#if standing?.code}
        <div class="standing">
          <QRCode text="{location.origin}/#{standing.code}" label="QR code for sending files here" />
          <p>Scan this or type <strong>{standing.code}</strong> on your phone to send files here</p>
        </div>
      {/if}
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

  .isLarge > :global(div) {
    flex: 1;
  }

  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-medium);
  }

  .standing {
    display: grid;
    justify-items: start;
    gap: var(--space-medium);
    margin-block: 1.25rem var(--space-large);

    p {
      max-inline-size: 17em;
    }

    /* A low window has less room above the code field. */
    @media (height < 44rem) {
      margin-block: 0.75rem;

      :global(svg) {
        inline-size: 10.5rem;
      }
    }

    strong {
      font-weight: 600;
      white-space: nowrap;
    }
  }

  form {
    inline-size: 100%;
    max-inline-size: 30rem;

    .isLarge & {
      margin-block-start: auto;
    }
  }
</style>
