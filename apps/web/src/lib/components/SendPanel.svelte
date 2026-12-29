<script lang="ts">
  import { formatBytes, totalSize } from "@drop/protocol/client";
  import { countFiles } from "../transfer/countFiles";
  import { messageForFailure } from "../transfer/failureMessages";
  import { SendTransfer, type SendStage } from "../transfer/sendTransfer.svelte";
  import Button from "./Button.svelte";
  import CopyButton from "./CopyButton.svelte";
  import Countdown from "./Countdown.svelte";
  import FileList from "./FileList.svelte";
  import FilePicker from "./FilePicker.svelte";
  import ProgressBar from "./ProgressBar.svelte";
  import QRCode from "./QRCode.svelte";
  import StageAnnouncement from "./StageAnnouncement.svelte";
  import TransferStage from "./TransferStage.svelte";

  interface Props {
    /** The send that is on the page. */
    transfer: SendTransfer | null;
    /** The most that one send can hold. */
    maxBytes?: number;
    /** Why nothing new can be sent, if it can't. A send that is running still shows. */
    blockedReason?: string;
    /** Files that are dropped on the page do nothing. */
    ignoresDrops?: boolean;
    /** Called when a send is over, whichever way it went. */
    onend?: () => void;
  }

  let { transfer = $bindable(), maxBytes, blockedReason, ignoresDrops, onend }: Props = $props();

  const stage = $derived(transfer?.stage ?? null);
  const files = $derived(transfer?.files ?? []);
  const link = $derived(stage?.name === "waiting" ? `${location.origin}/#${stage.code}` : "");
  const isOver = $derived(stage?.name === "finished" || stage?.name === "failed");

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
    if (current.name === "finished") return `${countFiles(files)}, ${formatBytes(totalSize(files))}`;
    if (current.name === "failed") return messageForFailure(current.failure);
    return undefined;
  }

  const title = $derived(stage ? STATUS[stage.name] : undefined);
  const detail = $derived(stage ? describeStage(stage) : undefined);

  function startAgain(): void {
    section.focus();
    transfer = null;
  }
</script>

<section aria-label="Send" tabindex="-1" bind:this={section}>
  <StageAnnouncement {title} {detail} />
  {#if stage && title}
    <TransferStage {title} {detail} isDone={stage.name === "finished"}>
      {#if stage.name === "waiting"}
        <p class="code">{stage.code}</p>
        <div class="share">
          <QRCode text={link} label="QR code that opens the link" />
          <div>
            <p class="expiry">Expires in <Countdown endsAt={stage.expiresAt} /></p>
            <CopyButton text={link} label="Copy link" />
          </div>
        </div>
      {:else if stage.name === "sending"}
        <ProgressBar label="Sending" progress={stage.progress} />
      {/if}

      <FileList {files} />

      {#snippet actions()}
        {#if stage.name === "failed" && !blockedReason}
          <Button onclick={() => (transfer = new SendTransfer(files))}>Send again</Button>
        {/if}
        {#if isOver}
          <Button variant="secondary" onclick={startAgain}>Send another</Button>
        {:else}
          <Button variant="secondary" onclick={() => transfer?.cancel()}>Cancel</Button>
        {/if}
      {/snippet}
    </TransferStage>
  {:else if blockedReason}
    <p>{blockedReason}</p>
  {:else}
    <FilePicker {maxBytes} {ignoresDrops} onpick={picked => (transfer = new SendTransfer(picked))} />
  {/if}
</section>

<style>
  section {
    display: flex;
    flex: 1;
    flex-direction: column;
  }

  .code {
    inline-size: fit-content;
    margin-inline-start: calc(-1 * var(--space-small));
    padding: 0.125rem var(--space-small);
    border-radius: 6px;
    background: var(--colour-tint);
    font-size: var(--text-title);
    font-weight: 600;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .share {
    display: flex;
    align-items: flex-end;
    gap: 1.5rem;

    & > div {
      display: grid;
      justify-items: start;
      gap: 0.75rem;
    }
  }

  .expiry {
    color: var(--colour-text-quiet);
  }
</style>
