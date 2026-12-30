<script lang="ts">
  import { messageForFailure, PEER_QUIET } from "../transfer/failureMessages";
  import type { PickedItem } from "../transfer/pickedFiles";
  import type { FileRow } from "../transfer/receivedFiles.svelte";
  import { progressShare } from "../transfer/progressShare";
  import { SendTransfer, type SendStage } from "../transfer/sendTransfer.svelte";
  import Button from "./Button.svelte";
  import CodeToShare from "./CodeToShare.svelte";
  import FilePicker from "./FilePicker.svelte";
  import MainPanel from "./MainPanel.svelte";
  import StageAnnouncement from "./StageAnnouncement.svelte";
  import TransferProgress from "./TransferProgress.svelte";
  import TransferStage from "./TransferStage.svelte";

  interface Props {
    /** Files that are already picked. They go once the person says so. */
    readyItems?: PickedItem[] | null;
    /** Called when they are sent or cancelled. */
    onreadyend?: () => void;
    /** The send that is on the page. */
    transfer: SendTransfer | null;
    /** The code of someone who asked for files. They get the files, and no new code is made. */
    requestCode?: string;
    /** Called when nothing more can be sent to them. */
    onrequestend?: () => void;
    /** Shown under the heading before a send. */
    detail?: string;
    /** The most that one send can hold. */
    maxBytes?: number;
    /** Why nothing new can be sent, if it can't. A send that is running still shows. */
    blockedReason?: string;
    /** Files that are dropped on the page do nothing. */
    ignoresDrops?: boolean;
    /** Called when a send is over, whichever way it went. */
    onend?: () => void;
  }

  let { readyItems = null, onreadyend, transfer = $bindable(), requestCode, onrequestend, detail, maxBytes, blockedReason, ignoresDrops, onend }: Props = $props();

  const stage = $derived(transfer?.stage ?? null);
  const items = $derived(transfer?.items ?? []);
  const isPeerQuiet = $derived(stage?.name === "sending" && stage.isPeerQuiet);
  const isOver = $derived(stage?.name === "finished" || stage?.name === "failed");

  function describeRow(item: PickedItem, index: number): FileRow {
    return { id: String(index), name: item.name, size: item.size, sentFile: item instanceof File ? item : undefined, isConfirmed: index < (transfer?.confirmedCount ?? 0) };
  }

  let section: HTMLElement;

  $effect(() => {
    if (isOver) onend?.();
  });

  const STATUS: Record<SendStage["name"], string> = {
    connecting: "Connecting",
    waiting: "Waiting for the other device",
    offered: "Waiting for an answer",
    sending: "Sending",
    finished: "Sent",
    failed: "Not sent",
  };

  function describeStage(current: SendStage): string | undefined {
    if (current.name === "waiting") return "Scan this or type it on the other device";
    if (current.name === "failed") return messageForFailure(current.failure);
    return isPeerQuiet ? PEER_QUIET.detail : undefined;
  }

  const title = $derived.by(() => {
    if (!stage) return undefined;
    return isPeerQuiet ? PEER_QUIET.title : STATUS[stage.name];
  });
  const stageDetail = $derived(stage ? describeStage(stage) : undefined);

  function sendReady(): void {
    if (!readyItems) return;
    transfer = new SendTransfer(readyItems);
    onreadyend?.();
  }

  function startAgain(): void {
    section.focus();
    transfer = null;
    if (requestCode) onrequestend?.();
  }
</script>

<section aria-label="Send" tabindex="-1" bind:this={section}>
  <StageAnnouncement {title} detail={stageDetail} />
  {#if transfer && stage && title}
    <TransferStage
      {title}
      detail={stageDetail}
      isDone={stage.name === "finished"}
      isStopped={stage.name === "failed" || isPeerQuiet}
      share={stage.name === "sending" ? progressShare(stage.progress) : null}
      showsCode={stage.name === "waiting"}
      rows={items.map(describeRow)}
    >
      {#if stage.name === "waiting"}
        <CodeToShare code={stage.code} expiresAt={stage.expiresAt} />
      {:else if stage.name === "sending"}
        <TransferProgress label="Sending" progress={stage.progress} isMoving={!isPeerQuiet} />
      {/if}

      {#snippet actions()}
        {#if stage.name === "failed" && !blockedReason && !requestCode}
          <Button onclick={() => (transfer = new SendTransfer(items, requestCode))}>Send again</Button>
        {/if}
        {#if stage.name === "finished"}
          <Button onclick={startAgain}>{requestCode ? "Close" : "Send more"}</Button>
        {:else if stage.name === "failed"}
          <Button variant="secondary" onclick={startAgain}>{requestCode ? "Close" : "Send others"}</Button>
        {:else}
          <Button variant="secondary" onclick={() => transfer?.cancel()}>Cancel</Button>
        {/if}
      {/snippet}
    </TransferStage>
  {:else if readyItems}
    <TransferStage title="Send these files?" rows={readyItems.map(describeRow)}>
      {#snippet actions()}
        <Button onclick={sendReady}>Send</Button>
        <Button variant="secondary" onclick={onreadyend}>Cancel</Button>
      {/snippet}
    </TransferStage>
  {:else if blockedReason}
    <MainPanel headingLevel={2} title="Send" detail={blockedReason} />
  {:else}
    <FilePicker
      title={requestCode ? "Send to the other device" : "Send"}
      {detail}
      {maxBytes}
      {ignoresDrops}
      onpick={picked => (transfer = new SendTransfer(picked, requestCode))}
      oncancel={requestCode ? onrequestend : undefined}
    />
  {/if}
</section>

<style>
  section {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
  }
</style>
