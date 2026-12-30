<script lang="ts">
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { formatBytes, totalSize } from "@drop/protocol/client";
  import { takeSecretFromAddress } from "../addressSecret";
  import { canStoreFiles, hasSpaceFor } from "../storage/privateStorage";
  import { prepareTabStorage } from "../storage/tabStorage";
  import { describeCodeProblem } from "../transfer/codeProblems";
  import { describeArrived } from "../transfer/countFiles";
  import { messageForFailure, PEER_QUIET } from "../transfer/failureMessages";
  import { progressShare } from "../transfer/progressShare";
  import { listSavable, markMissing, ReceivedFiles } from "../transfer/receivedFiles.svelte";
  import { ReceiveTransfer, type ReceiveStage } from "../transfer/receiveTransfer.svelte";
  import { StandingRequest } from "../transfer/standingRequest.svelte";
  import Button from "./Button.svelte";
  import Card from "./Card.svelte";
  import CodeToShare from "./CodeToShare.svelte";
  import KeptFiles from "./KeptFiles.svelte";
  import MainPanel from "./MainPanel.svelte";
  import QRCode from "./QRCode.svelte";
  import StageAnnouncement from "./StageAnnouncement.svelte";
  import TextField from "./TextField.svelte";
  import TransferProgress from "./TransferProgress.svelte";
  import TransferStage from "./TransferStage.svelte";
  import TwoPanels from "./TwoPanels.svelte";

  interface Props {
    /** The receive that is on the page. */
    transfer: ReceiveTransfer | null;
    /** Receiving is all that this person can do, so it gets the large panel. */
    isMain?: boolean;
    /** Whether files from earlier transfers are on the start page. */
    showsKeptFiles?: boolean;
    /** A link then only fills in its code. */
    isSending?: boolean;
    /** Whether this person can ask for files. */
    canAsk?: boolean;
    /** Called when a link opens during a send. Returns whether the send takes its code. */
    onlinkduringsend?: (code: string) => boolean;
    /** Called when a link starts a receive. */
    onlink?: () => void;
    /** Called when a code turns out to be from someone who asked for files. */
    onrequestcode: (code: string) => void;
  }

  let { transfer = $bindable(), isMain = false, showsKeptFiles = $bindable(false), isSending = false, canAsk = false, onlinkduringsend, onlink, onrequestcode }: Props = $props();

  let code = $state("");
  let problem = $state<string | null>(null);
  const stage = $derived(transfer?.stage ?? null);
  const files = $derived(transfer?.files ?? []);
  const received = new ReceivedFiles();
  const { saver } = received;
  $effect(() => {
    showsKeptFiles = !transfer && received.rows.length > 0;
  });

  /** Null until the offer has been checked. */
  let hasSpace = $state<boolean | null>(null);

  let section: HTMLElement;

  const storageReady = prepareTabStorage();
  const canStore = canStoreFiles();

  /** Opening a second link in the same tab changes only the part after the #, so the page doesn't load again. */
  async function openLink(): Promise<void> {
    const linkedCode = takeSecretFromAddress();
    if (!linkedCode || (transfer && !transfer.isOver)) return;
    if (isSending && onlinkduringsend?.(linkedCode)) return;
    code = linkedCode;
    problem = null;
    // Joining uses up the code, so it waits until it's known that the files can be kept.
    if (isSending || !(await canStore)) return;
    onlink?.();
    await start();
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

  /** Only the offered files, while the person decides about them. */
  const rows = $derived.by(() => {
    const current = transfer?.rows ?? [];
    if (stage?.name === "offered") return current;
    return [...(stage?.name === "failed" ? markMissing(current) : current), ...received.rows];
  });
  /** How many files of this transfer a break left behind, when others arrived. */
  const missingCount = $derived(stage?.name === "failed" && transfer && transfer.receivedFiles.length > 0 ? files.length - transfer.receivedFiles.length : 0);
  const savableFiles = $derived(listSavable([...(transfer?.rows ?? []), ...received.rows]));
  const canSaveAll = $derived(savableFiles.length > 1 && savableFiles.some(({ file }) => !saver.isSaved(file)));

  const isPeerQuiet = $derived(stage?.name === "receiving" && stage.isPeerQuiet);
  const isTooBig = $derived(stage?.name === "offered" && hasSpace === false);

  /** This side made the code that broke, so it makes the next one too. */
  const canAskAgain = $derived(stage?.name === "failed" && canAsk && transfer?.isAsked === true);

  const codeLabel = $derived.by(() => {
    if (missingCount === 0) return "Code";
    return missingCount === 1 ? "Code for the missing file" : `Code for the missing ${missingCount}`;
  });

  function describeStage(current: ReceiveStage): string | undefined {
    switch (current.name) {
      case "waitingForServer":
        return "The server is busy. Your code still works, and this page keeps trying.";
      case "asking":
        return isAskingForMissing ? "Type this on the page with the missing files" : "Scan this or type it on the device that has the files";
      case "offered":
        return isTooBig ? describeNeededSpace() : undefined;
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

  const canClearSaved = $derived(isTooBig && received.rows.some(({ receivedFile }) => receivedFile && saver.isSaved(receivedFile)));

  function describeNeededSpace(): string {
    const need = `These files need ${formatBytes(totalSize(files))} on this device.`;
    return canClearSaved ? `${need} Clear the saved files once their downloads have finished.` : need;
  }

  async function clearSaved(): Promise<void> {
    await received.clearSaved();
    hasSpace = await hasSpaceFor(totalSize(files));
  }

  const title = $derived.by(() => {
    if (!stage) return undefined;
    if (isPeerQuiet) return PEER_QUIET.title;
    if (missingCount > 0) return describeArrived(files.length - missingCount, files.length);
    return isTooBig ? "Not enough space" : STATUS[stage.name];
  });
  const detail = $derived(stage ? describeStage(stage) : undefined);

  $effect(() => {
    if (stage?.name === "offered") void hasSpaceFor(totalSize(files)).then(answer => (hasSpace = answer));
  });

  /** The server keeps a code that is used in the wrong direction, so it can still be used in the right one. */
  $effect(() => {
    if (stage?.name !== "failed") return;
    // Typing a new code must not run this again.
    const failedCode = untrack(() => code);
    if (stage.failure.code === "sameRole") {
      transfer = null;
      code = "";
      onrequestcode(failedCode);
    } else if (transfer?.wasAccepted || stage.failure.code === "wrongCode") {
      code = "";
    }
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

  /** Takes a transfer that is over off the page. Its files stay. */
  function leaveTransfer(): void {
    if (transfer?.wasAccepted) received.keep(transfer.rows);
    transfer = null;
  }

  function accept(): void {
    received.dropMissing();
    transfer?.answer(true);
  }

  function warnAboutUnsaved(event: BeforeUnloadEvent): void {
    if (savableFiles.some(({ file }) => !saver.isSaved(file))) event.preventDefault();
  }

  /** The device that has the missing files keeps them on its page, so the new code is for typing there. */
  let isAskingForMissing = $state(false);

  async function ask(): Promise<void> {
    await storageReady;
    hasSpace = null;
    isAskingForMissing = rows.some(row => row.isMissing);
    leaveTransfer();
    transfer = ReceiveTransfer.ask({ keepsScreenOn: true });
  }

  async function start(): Promise<void> {
    problem = describeCodeProblem(code);
    if (problem) return;
    await storageReady;
    hasSpace = null;
    leaveTransfer();
    transfer = ReceiveTransfer.join(code);
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    void start();
  }

  function startAgain(): void {
    section.focus();
    leaveTransfer();
    code = "";
  }

  void openLink();
</script>

<svelte:window onhashchange={openLink} onbeforeunload={warnAboutUnsaved} />

<section class={{ isLarge: isMain || transfer || (isWide.current && (canAsk || received.rows.length > 0)) }} aria-label="Receive" tabindex="-1" bind:this={section}>
  <StageAnnouncement {title} {detail} />
  {#if transfer && stage && title}
    <TransferStage
      {title}
      {detail}
      isDone={stage.name === "finished"}
      isStopped={stage.name === "failed" || stage.name === "declined" || isTooBig || isPeerQuiet}
      share={stage.name === "receiving" ? progressShare(stage.progress) : null}
      showsCode={stage.name === "asking"}
      {rows}
      hasForm={stage.name === "failed" && !canAskAgain}
      isCodeForTyping={isAskingForMissing}
      showsMissing={missingCount > 0}
      {saver}
    >
      {#if stage.name === "asking"}
        <CodeToShare code={stage.code} expiresAt={stage.expiresAt} isForTyping={isAskingForMissing} />
      {:else if stage.name === "receiving"}
        <TransferProgress label="Receiving" progress={stage.progress} isMoving={!isPeerQuiet} />
      {:else if stage.name === "failed" && !canAskAgain}
        {@render codeForm()}
      {/if}

      {#snippet actions()}
        {#if stage.name === "offered"}
          {#if hasSpace}
            <Button onclick={accept}>Accept</Button>
          {/if}
          {#if canClearSaved}
            <Button onclick={clearSaved}>Clear saved files</Button>
          {/if}
          {#if hasSpace !== null}
            <Button variant="secondary" onclick={() => transfer?.answer(false)}>Decline</Button>
          {/if}
        {:else if stage.name === "finished" || stage.name === "declined" || stage.name === "failed"}
          {#if canAskAgain}
            <Button onclick={ask}>Show a new code</Button>
          {/if}
          {#if canSaveAll}
            <Button variant={canAskAgain ? "secondary" : "primary"} onclick={() => saver.saveAll(savableFiles)}>Save all</Button>
          {/if}
          <Button variant="secondary" onclick={startAgain}>Receive more</Button>
        {:else}
          <Button variant="secondary" onclick={() => transfer?.cancel()}>Cancel</Button>
        {/if}
      {/snippet}
    </TransferStage>
  {:else if isMain && received.rows.length > 0}
    <TwoPanels main={mainPanel}>
      {#snippet side()}
        <Card>{@render keptFiles()}</Card>
      {/snippet}
    </TwoPanels>
  {:else if isMain}
    {@render mainPanel()}
  {:else}
    <Card isStrip={!isWide.current || (!canAsk && received.rows.length === 0)}>
      <div class="heading">
        <h2>Receive</h2>
        {#if canAskNow && !isWide.current}
          <Button variant="secondary" onclick={ask}>Show a code</Button>
        {/if}
      </div>
      {#if standing?.code}
        <div class={["standing", { isCompact: received.rows.length > 0 }]}>
          <QRCode text="{location.origin}/#{standing.code}" label="QR code for sending files here" />
          <p>Scan this or type <strong>{standing.code}</strong> on your phone to send files here</p>
        </div>
      {/if}
      {@render codeForm()}
      {#if received.rows.length > 0}
        <div class="kept">{@render keptFiles()}</div>
      {/if}
    </Card>
  {/if}
</section>

{#snippet mainPanel()}
  <MainPanel headingLevel={2} title="Receive" markPlace={received.rows.length > 0 ? "aboveForm" : "top"}>{@render codeForm()}</MainPanel>
{/snippet}

{#snippet keptFiles()}
  <KeptFiles {received} onclear={() => section.focus()} />
{/snippet}

{#snippet codeForm()}
  {#await canStore then isPossible}
    {#if isPossible}
      <form onsubmit={submit}>
        <TextField label={codeLabel} bind:value={code} error={problem} placeholder="75-rib-security" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go">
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

  .heading:has(~ .kept) + form {
    margin-block-start: var(--space-medium);
  }

  /* The files need the room. */
  .standing.isCompact {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;

    :global(svg) {
      inline-size: 8rem;
    }

    & ~ form {
      margin-block-start: 0;
    }
  }

  .kept {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
    margin-block-start: var(--space-large);
  }

  form {
    inline-size: 100%;
    max-inline-size: 30rem;

    .isLarge & {
      margin-block-start: auto;
    }
  }
</style>
