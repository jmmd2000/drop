<script lang="ts">
  import { messageForFailure, PEER_QUIET } from "../transfer/failureMessages";
  import { progressShare } from "../transfer/progressShare";
  import { SendTransfer, type SendStage } from "../transfer/sendTransfer.svelte";
  import Button from "./Button.svelte";
  import CopyButton from "./CopyButton.svelte";
  import Countdown from "./Countdown.svelte";
  import FilePicker from "./FilePicker.svelte";
  import MainPanel from "./MainPanel.svelte";
  import QRCode from "./QRCode.svelte";
  import StageAnnouncement from "./StageAnnouncement.svelte";
  import TransferProgress from "./TransferProgress.svelte";
  import TransferStage from "./TransferStage.svelte";

  interface Props {
    /** The send that is on the page. */
    transfer: SendTransfer | null;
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

  let { transfer = $bindable(), detail, maxBytes, blockedReason, ignoresDrops, onend }: Props = $props();

  const stage = $derived(transfer?.stage ?? null);
  const items = $derived(transfer?.items ?? []);
  const link = $derived(stage?.name === "waiting" ? `${location.origin}/#${stage.code}` : "");
  const isPeerQuiet = $derived(stage?.name === "sending" && stage.isPeerQuiet);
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
    if (current.name === "waiting") return "Scan this or type it on the other device";
    if (current.name === "failed") return messageForFailure(current.failure);
    return isPeerQuiet ? PEER_QUIET.detail : undefined;
  }

  const title = $derived.by(() => {
    if (!stage) return undefined;
    return isPeerQuiet ? PEER_QUIET.title : STATUS[stage.name];
  });
  const stageDetail = $derived(stage ? describeStage(stage) : undefined);

  function startAgain(): void {
    section.focus();
    transfer = null;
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
      files={items}
      sentFiles={items.map(item => (item instanceof File ? item : undefined))}
      confirmedCount={transfer.confirmedCount}
    >
      {#if stage.name === "waiting"}
        <p class="code">{stage.code}</p>
        <div class="share">
          <QRCode text={link} label="QR code that opens the link" />
          <div>
            <p>Expires in <Countdown endsAt={stage.expiresAt} /></p>
            <CopyButton text={link} label="Copy link" />
          </div>
        </div>
      {:else if stage.name === "sending"}
        <TransferProgress label="Sending" progress={stage.progress} isMoving={!isPeerQuiet} />
      {/if}

      {#snippet actions()}
        {#if stage.name === "failed" && !blockedReason}
          <Button onclick={() => (transfer = new SendTransfer(items))}>Send again</Button>
        {/if}
        {#if stage.name === "finished"}
          <Button onclick={startAgain}>Send more</Button>
        {:else if stage.name === "failed"}
          <Button variant="secondary" onclick={startAgain}>Send others</Button>
        {:else}
          <Button variant="secondary" onclick={() => transfer?.cancel()}>Cancel</Button>
        {/if}
      {/snippet}
    </TransferStage>
  {:else if blockedReason}
    <MainPanel headingLevel={2} title="Send" detail={blockedReason} />
  {:else}
    <FilePicker {detail} {maxBytes} {ignoresDrops} onpick={picked => (transfer = new SendTransfer(picked))} />
  {/if}
</section>

<style>
  section {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
  }

  .code {
    margin-block-start: var(--space-small);
    font-size: var(--text-code);
    font-weight: 600;
    line-height: 1.05;
    letter-spacing: -0.04em;
    overflow-wrap: anywhere;
  }

  .share {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-medium);
    margin-block-start: var(--space-large);

    & > div {
      display: grid;
      justify-items: start;
      gap: 0.875rem;
    }

    @media (width >= 56rem) {
      gap: var(--space-large);
      margin-block-start: auto;

      /* Leaves room for Cancel. */
      & > div {
        padding-block-end: calc(var(--control-height) + 0.625rem);
      }
    }
  }
</style>
