<script lang="ts">
  import { describeArrived } from "../transfer/countFiles";
  import { messageForFailure, PEER_QUIET } from "../transfer/failureMessages";
  import type { Failure } from "../transfer/messages";
  import type { PickedItem } from "../transfer/pickedFiles";
  import { progressShare } from "../transfer/progressShare";
  import { SendJob } from "../transfer/sendJob.svelte";
  import type { SendStage } from "../transfer/sendTransfer.svelte";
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
    job: SendJob | null;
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

  let { readyItems = null, onreadyend, job = $bindable(), requestCode, onrequestend, detail, maxBytes, blockedReason, ignoresDrops, onend }: Props = $props();

  const stage = $derived(job?.stage ?? null);
  const isPeerQuiet = $derived(stage?.name === "sending" && stage.isPeerQuiet);
  const arrivedCount = $derived(job?.arrived.length ?? 0);
  const hasPartlyArrived = $derived(stage?.name === "failed" && arrivedCount > 0);
  const canSend = $derived(job !== null && !blockedReason && !requestCode);

  let section: HTMLElement;

  $effect(() => {
    if (job?.isOver) onend?.();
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
    if (current.name === "waiting") return job?.isResumed ? describeOtherPage(job.arrivedEarlierCount) : "Scan this or type it on the other device";
    if (current.name === "failed") return describeFailure(current.failure);
    if (current.name === "finished") return describeEnd();
    return isPeerQuiet ? PEER_QUIET.detail : undefined;
  }

  function describeOtherPage(count: number): string {
    return `Type this on the page with the ${count === 1 ? "file" : `${count} files`} that arrived`;
  }

  function describeFailure(failure: Failure): string {
    if (blockedReason) return blockedReason;
    if (!job?.badFile) return messageForFailure(failure);
    return failure.code === "fileChanged" ? `${job.badFile.name} changed after you picked it.` : `${job.badFile.name} can't be read.`;
  }

  /** Only a send that took more than one try has something to add. */
  function describeEnd(): string | undefined {
    if (!job?.isResumed) return undefined;
    const sentNow = `${arrivedCount - job.arrivedEarlierCount} sent now, ${job.arrivedEarlierCount} arrived earlier`;
    const leftOut = job.items.length - arrivedCount;
    return leftOut > 0 ? `${sentNow}, ${leftOut} left out` : sentNow;
  }

  /** The buttons for another try. Null leaves one out. */
  const missingLabel = $derived.by(() => {
    const count = job?.missing.length ?? 0;
    if (!canSend || !job?.canTryAgain || count === 0) return null;
    if (job.badFile) return count === 1 ? "Send the other file" : `Send the other ${count}`;
    if (arrivedCount === 0) return "Send again";
    return count === 1 ? "Send the missing file" : `Send the missing ${count}`;
  });
  const allLabel = $derived.by(() => {
    if (!canSend || !job) return null;
    const isUseful = job.stage.name === "finished" ? job.isResumed : job.canTryAgain && !job.badFile && arrivedCount > 0;
    if (!isUseful) return null;
    return job.readable.length === 1 ? "Send it again" : `Send all ${job.readable.length}`;
  });

  const title = $derived.by(() => {
    if (!stage) return undefined;
    if (hasPartlyArrived) return describeArrived(arrivedCount, job?.items.length ?? 0);
    return isPeerQuiet ? PEER_QUIET.title : STATUS[stage.name];
  });
  const stageDetail = $derived(stage ? describeStage(stage) : undefined);

  function sendReady(): void {
    if (!readyItems) return;
    job = new SendJob(readyItems);
    onreadyend?.();
  }

  function startAgain(): void {
    section.focus();
    job = null;
    if (requestCode) onrequestend?.();
  }
</script>

<section aria-label="Send" tabindex="-1" bind:this={section}>
  <StageAnnouncement {title} detail={stageDetail} />
  {#if job && stage && title}
    <TransferStage
      {title}
      detail={stageDetail}
      isDone={stage.name === "finished"}
      isStopped={stage.name === "failed" || isPeerQuiet}
      share={stage.name === "sending" ? progressShare(stage.progress) : null}
      showsCode={stage.name === "waiting"}
      isCodeForTyping={job.isResumed}
      rows={job.rows}
      showsMissing={hasPartlyArrived}
    >
      {#if stage.name === "waiting"}
        <CodeToShare code={stage.code} expiresAt={stage.expiresAt} isForTyping={job.isResumed} />
      {:else if stage.name === "sending"}
        <TransferProgress label="Sending" progress={stage.progress} isMoving={!isPeerQuiet} />
      {/if}

      {#snippet actions()}
        {#if missingLabel}
          <Button onclick={() => job?.sendMissing()}>{missingLabel}</Button>
        {/if}
        {#if stage.name === "finished"}
          <Button onclick={startAgain}>{requestCode ? "Close" : "Send more"}</Button>
        {/if}
        {#if allLabel}
          <Button variant={missingLabel || stage.name === "finished" ? "secondary" : "primary"} onclick={() => job?.sendAll()}>{allLabel}</Button>
        {/if}
        {#if stage.name === "failed"}
          <Button variant="secondary" onclick={startAgain}>{requestCode ? "Close" : "Send others"}</Button>
        {:else if stage.name !== "finished"}
          <Button variant="secondary" onclick={() => job?.cancel()}>Cancel</Button>
        {/if}
      {/snippet}
    </TransferStage>
  {:else if readyItems}
    <TransferStage title="Send these files?" rows={readyItems.map((item, index) => ({ id: String(index), name: item.name, size: item.size, sentFile: item instanceof File ? item : undefined }))}>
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
      onpick={picked => (job = new SendJob(picked, requestCode))}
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
